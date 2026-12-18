/* 御极录 · 存档层（本仓库原创实现）
 *
 * 只干一件事：把一份「纯数据」安全地放进浏览器存储，再完整地取回来。
 *   - 多槽：3 个手动档 + 1 个自动档，各自独立备份，互不覆盖
 *   - 版本号 + 迁移链：旧档按 v→v+1 逐级升级，不做一次性跳版
 *   - 核心字段校验：取回来的东西不可用时明确报错，而不是静默当新局
 *   - 备份槽：主槽坏掉时退回上一次能读回来的内容
 *   - 坏档隔离：原文留在 .bad 键里，不静默覆写掉玩家最后的机会
 *   - 写失败（配额、隐私模式、循环引用）不再被吞掉，交给调用方提示玩家
 *
 * 约束：不 import 引擎与 UI，只认 globalThis.localStorage；
 * 存档里只有基本类型与普通对象，不存放任何活对象、节点或函数。
 */

export const SAVE_VERSION = 2;

export const SLOT_COUNT = 3;      // 手动存档 1..3
export const AUTO_SLOT = 0;       // 自动存档：月初落在安全边界上，动作不会写它

/* 首版只有一个键，收编成「存档一」，老玩家打开就是接着上次的进度 */
export const KEY_LEGACY = 'yujilu.save.v1';
export const KEY_META = 'yujilu.save.meta';
export const KEY_BAD = 'yujilu.save.bad';

export function slotKey(id) { return 'yujilu.save.s' + id; }
const bakKey = id => slotKey(id) + '.bak';

const MAX_BYTES = 3 * 1024 * 1024;   // localStorage 通例 5MB，留出余量给别的键
const BAK_INTERVAL = 15000;          // 备份槽刷新节流；每次动作都抄一份太贵

const SLOT_NAMES = { 0: '自动存档', 1: '存档一', 2: '存档二', 3: '存档三' };
export function slotName(id) { return SLOT_NAMES[id] || ('存档' + id); }
export function allSlotIds() {
  const ids = [AUTO_SLOT];
  for (let i = 1; i <= SLOT_COUNT; i++) ids.push(i);
  return ids;
}

/* ---------- 存储适配 ---------- */
function store() {
  try {
    const ls = globalThis.localStorage;
    return ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function' ? ls : null;
  } catch (e) {
    return null;                     // Safari 隐私模式：读到 localStorage 本身就抛
  }
}
function readKey(ls, key) {
  try { return ls.getItem(key); } catch (e) { return null; }
}
function writeKey(ls, key, text) {
  try { ls.setItem(key, text); return null; } catch (e) { return e; }
}
function removeKey(ls, key) {
  try { ls.removeItem(key); return true; } catch (e) { return false; }
}
function isQuota(e) {
  if (!e) return false;
  const n = String(e.name || '') + ' ' + String(e.message || '');
  return e.code === 22 || e.code === 1014 || /quota|exceed/i.test(n);
}
function errText(e) {
  if (!e) return '未知错误';
  return e.message || e.name || String(e);
}

/* ---------- 基础取值 ---------- */
function num(v, d) {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : d;
}
function int(v, d, lo, hi) {
  const n = Math.trunc(num(v, d));
  return Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : d));
}
function obj(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

/* ---------- 元信息（当前槽位、是否已收编旧键） ---------- */
function readMeta(ls) {
  let m = null;
  try { m = JSON.parse(readKey(ls, KEY_META) || 'null'); } catch (e) { m = null; }
  m = obj(m);
  return {
    adopted: m.adopted === true,
    active: int(m.active, 1, 0, SLOT_COUNT)
  };
}
function writeMeta(ls, m) {
  writeKey(ls, KEY_META, JSON.stringify({ adopted: m.adopted === true, active: int(m.active, 1, 0, SLOT_COUNT) }));
}

/* 首版的单槽存档收编成「存档一」：只在第一次运行做一次，旧键留着不删（留退路） */
export function adoptLegacy() {
  const ls = store();
  if (!ls) return null;
  const m = readMeta(ls);
  if (m.adopted) return null;
  let result = 'none';
  const raw = readKey(ls, KEY_LEGACY);
  if (raw && readKey(ls, slotKey(1)) === null) {
    const good = interpret(raw);
    if (good.state) {
      writeKey(ls, slotKey(1), raw);
      const oldBak = readKey(ls, KEY_LEGACY + '.bak');
      if (oldBak && interpret(oldBak).state) writeKey(ls, bakKey(1), oldBak);
      result = 'adopted';
    } else {
      /* 主键坏了但旧备份还能用：收编备份，坏档留证 */
      const oldBak = readKey(ls, KEY_LEGACY + '.bak');
      if (oldBak && interpret(oldBak).state) {
        writeKey(ls, slotKey(1), oldBak);
        quarantine(raw);
        result = 'adopted-from-backup';
      } else {
        quarantine(raw);
        result = 'quarantined';
      }
    }
  }
  m.adopted = true;
  writeMeta(ls, m);
  return result;
}

export function activeSlot() {
  const ls = store();
  if (!ls) return 1;
  return readMeta(ls).active;
}
export function setActiveSlot(id) {
  const ls = store();
  if (!ls) return false;
  const m = readMeta(ls);
  m.active = int(id, 1, 0, SLOT_COUNT);
  writeMeta(ls, m);
  return true;
}

/* ---------- 版本与迁移 ---------- */
export function versionOf(d) {
  const v = int(d && d.ver, 1, 1, 9999);   // 没有 ver 的首版档按 v1 处理
  return v;
}

/* v1（首版）没有扩展系统的 s.sys，也没有逐年快照 s.annals。
 * v2 只把容器补成空壳，内部字段交给各系统自己的 ensure() 逐项补，
 * 这样引擎不必知道每个系统的细节。 */
function migrate1to2(d) {
  if (!Array.isArray(d.annals)) d.annals = [];
  if (!Array.isArray(d.idle)) d.idle = [];
  if (!Array.isArray(d.harem)) d.harem = [];
  if (!Array.isArray(d.children)) d.children = [];
  if (!Array.isArray(d.pregnant)) d.pregnant = [];
  if (!Array.isArray(d.log)) d.log = [];
  d.sys = obj(d.sys);
  d.flags = obj(d.flags);
  if (typeof d.flags.sacrificed !== 'boolean') d.flags.sacrificed = false;
  d.decreed = obj(d.decreed);
  d.buildings = obj(d.buildings);
  ['jishi', 'simiao', 'shuyuan', 'jiaochang', 'tiejiang', 'lingqin']
    .forEach(k => { d.buildings[k] = int(d.buildings[k], 0, 0, 9); });
  if (!d.army || typeof d.army !== 'object') d.army = { soldiers: 5, training: 0 };
  return d;
}

/* 每加一版就往这里加一支；删掉任何一支都会让该版本的老档永远读不回来 */
export const MIGRATIONS = { 1: migrate1to2 };

export function migrate(d, target, table) {
  const to = target || SAVE_VERSION;
  const tbl = table || MIGRATIONS;
  let v = versionOf(d);
  if (v > to) throw new Error('存档版本 v' + v + ' 高于当前 build 的 v' + to);
  let cur = d;
  while (v < to) {
    const fn = tbl[v];
    if (typeof fn !== 'function') throw new Error('缺少 v' + v + '→v' + (v + 1) + ' 的迁移');
    const next = fn(cur);
    if (next && typeof next === 'object') cur = next;
    v += 1;
    cur.ver = v;
  }
  return cur;
}

/* ---------- 校验与规范化 ---------- */
/* 只查「少了就绝对不是真存档」的核心字段；范围问题交给 normalize 夹回来，
 * 不因为一个越界数字就判定整档不可读。 */
export function validateCore(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return ['存档不是对象'];
  const bad = [];
  if (!Number.isFinite(num(d.year, NaN))) bad.push('缺年份');
  if (!Number.isFinite(num(d.month, NaN))) bad.push('缺月份');
  const off = d.officials;
  if (!off || typeof off !== 'object' || Array.isArray(off)) bad.push('百官表缺失');
  if (!d.attrs || typeof d.attrs !== 'object' || !Number.isFinite(num(d.attrs.wenxue, NaN))) bad.push('属性缺失');
  if (!d.vitals || typeof d.vitals !== 'object' || !Number.isFinite(num(d.vitals.tili, NaN))) bad.push('体力缺失');
  return bad;
}

/* 上限必须与引擎/各系统写入时的 clamp 一致：夹小了会在读档时悄悄削掉玩家的数值 */
const ATTR_DEF = { wenxue: 30, wuyi: 30, caiyi: 30, daode: 30, tineng: 40 };
const VITAL_DEF = { tili: 90, jiankang: 85, kuaile: 70 };
const VITAL_MAX = { tili: 999, jiankang: 100, kuaile: 100 };

/* 幂等：已经在 v2 的完整档过一次也不会变。缺的容器补空壳，越界的数字夹回范围。 */
export function normalize(s) {
  ['idle', 'harem', 'children', 'pregnant', 'log', 'annals', 'countries']
    .forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
  ['attrs', 'vitals', 'army', 'buildings', 'officials', 'decreed', 'flags', 'sys']
    .forEach(k => { s[k] = obj(s[k]); });
  s.era = (typeof s.era === 'string' && s.era) ? s.era : '元熙';
  s.year = int(s.year, 1, 1, 9999);
  s.month = int(s.month, 1, 1, 12);
  s.period = int(s.period, 0, 0, 3);
  s.age = int(s.age, 18, 0, 999);
  s.lifespan = int(s.lifespan, 60, 1, 999);
  s.huangwei = int(s.huangwei, 50, 0, 999);
  s.minxin = int(s.minxin, 60, 0, 100);
  s.treasury = num(s.treasury, 800);
  s.taxRate = num(s.taxRate, 0.15);
  s.inCourt = !!s.inCourt;
  Object.keys(ATTR_DEF).forEach(k => { s.attrs[k] = int(s.attrs[k], ATTR_DEF[k], 0, 1000); });
  Object.keys(VITAL_DEF).forEach(k => { s.vitals[k] = int(s.vitals[k], VITAL_DEF[k], 0, VITAL_MAX[k]); });
  s.army.soldiers = Math.max(0, num(s.army.soldiers, 5));
  s.army.training = Math.max(0, Math.min(100, num(s.army.training, 0)));
  /* 缺 id 的旧人补一个负数 id：负数段专给「不是引擎 uid 发的」实体，不会撞号 */
  let n = 0;
  Object.keys(s.officials).forEach(k => {
    const o = s.officials[k];
    if (!o || typeof o !== 'object') { delete s.officials[k]; return; }
    if (!Number.isFinite(num(o.id, NaN))) o.id = -(900000 + (n++));
  });
  return s;
}

/* ---------- 读 ---------- */
function interpret(raw) {
  if (raw === null || raw === undefined || raw === '') {
    return { status: 'empty', msg: '空档' };
  }
  let d;
  try {
    d = JSON.parse(raw);
  } catch (e) {
    /* 引擎的解析错误（position 19 column 20…）对玩家没意义，只留作 detail */
    return { status: 'corrupt', msg: '存档内容已损坏，无法解析', detail: errText(e), raw };
  }
  const v = versionOf(d);
  if (v > SAVE_VERSION) {
    return {
      status: 'newer', raw,
      msg: '存档来自更新的版本（v' + v + '），当前版本只到 v' + SAVE_VERSION
    };
  }
  const core = validateCore(d);
  if (core.length) return { status: 'corrupt', msg: '存档缺少关键数据（' + core.join('、') + '）', raw };
  let s;
  try {
    s = migrate(d);
  } catch (e) {
    return { status: 'corrupt', msg: '存档格式无法升级：' + errText(e), detail: errText(e), raw };
  }
  normalize(s);
  return { status: 'ok', state: s, raw, bytes: raw.length, savedAt: num(s.savedAt, 0) };
}

/* 返回 { status, state, msg, raw, slot, savedAt, badRaw }
 * status: empty | ok | recovered | corrupt | newer | unavailable */
export function loadState(slot) {
  const ls = store();
  if (!ls) return { status: 'unavailable', msg: '此设备禁止访问浏览器存储' };
  adoptLegacy();
  const id = int(slot === undefined ? readMeta(ls).active : slot, 1, 0, SLOT_COUNT);
  const main = interpret(readKey(ls, slotKey(id)));
  if (main.state) return Object.assign({ slot: id, from: 'main' }, main);
  /* 比当前 build 新的档不能拿旧备份顶替：那会悄悄回退掉玩家的进度 */
  if (main.status === 'newer') return Object.assign({ slot: id, from: 'main' }, main);
  const bak = interpret(readKey(ls, bakKey(id)));
  if (bak.state) {
    return Object.assign({}, bak, {
      slot: id, status: 'recovered', from: 'backup',
      msg: slotName(id) + '损坏（' + main.msg + '），已从该档的上一次备份恢复',
      badRaw: main.raw || null
    });
  }
  return Object.assign({ slot: id, from: 'main' }, main);
}

/* 供 UI 列档：每档的摘要与状态。空档也占一行，玩家才知道有位置可存 */
export function listSlots() {
  const ls = store();
  if (!ls) return [];
  adoptLegacy();
  const active = readMeta(ls).active;
  return allSlotIds().map(id => {
    const r = loadState(id);
    const s = r.state;
    return {
      id,
      name: slotName(id),
      auto: id === AUTO_SLOT,
      active: id === active,
      empty: !s,
      status: r.status,
      msg: r.msg || '',
      savedAt: s ? num(s.savedAt, 0) : 0,
      era: s ? s.era : '',
      year: s ? s.year : 0,
      month: s ? s.month : 0,
      age: s ? s.age : 0,
      difficulty: s && s.startup ? s.startup.difficulty : '',
      score: s && s.over ? s.over.score : null,
      over: !!(s && s.over)
    };
  });
}

/* 最近一次落档的手动档。includeAuto 用于「只剩自动档」的兜底——
 * 没有兜底的话，玩家把三个手动档都删了就再也进不去那局了。 */
export function latestSlot(includeAuto) {
  const list = listSlots();
  let best = null;
  list.forEach(x => {
    if (x.empty) return;
    if (x.auto && !includeAuto) return;
    /* 同一毫秒落两档时手动档优先：自动档只是保险，不该抢「继续游戏」 */
    if (!best || x.savedAt > best.savedAt || (x.savedAt === best.savedAt && best.auto && !x.auto)) best = x;
  });
  return best;
}

/* 启动页只需要「有没有能读的档」与一句提示 */
export function peek() {
  const list = listSlots();
  const best = latestSlot(true);
  const broken = list.find(x => x.status === 'corrupt' || x.status === 'newer');
  return {
    has: !!best,
    slot: best ? best.id : 1,
    status: best ? (broken ? broken.status : 'ok') : (broken ? broken.status : 'empty'),
    msg: broken ? (broken.name + '：' + broken.msg) : ''
  };
}

/* ---------- 写 ---------- */
let lastBackupAt = 0;

/* 备份槽放的是「上一次能读回来的内容」。
 * 读不回来的内容不抄进备份——那等于把坏档洗白成好档。 */
function backupPrevious(ls, id, force) {
  const now = Date.now();
  if (!force && readKey(ls, bakKey(id)) !== null && now - lastBackupAt < BAK_INTERVAL) return;
  const prev = readKey(ls, slotKey(id));
  if (!prev) return;
  if (interpret(prev).status !== 'ok') return;
  if (!writeKey(ls, bakKey(id), prev)) lastBackupAt = now;
}

/* 返回 { ok, status, msg, bytes, slot }
 * status: ok | unavailable | serialize | oversize | quota | write */
export function saveState(s, opts) {
  const o = opts || {};
  const ls = store();
  if (!ls) return { ok: false, status: 'unavailable', msg: '此设备不支持浏览器存储，进度不会保存' };
  const id = int(o.slot === undefined ? readMeta(ls).active : o.slot, 1, 0, SLOT_COUNT);
  let text;
  try {
    /* 落档时间同一份数据里带一份：列档时不必再猜哪一档更新 */
    text = JSON.stringify(Object.assign({}, s, { savedAt: Date.now() }));
  } catch (e) {                      // 循环引用 / BigInt 在这里抛，不能让它漏到 UI
    return { ok: false, slot: id, status: 'serialize', msg: '存档序列化失败：' + errText(e) };
  }
  if (!text || text.length < 2) return { ok: false, slot: id, status: 'serialize', msg: '存档内容为空' };
  if (text.length > MAX_BYTES) {
    return {
      ok: false, slot: id, status: 'oversize', bytes: text.length,
      msg: '存档体积 ' + Math.round(text.length / 1024) + 'KB，超出上限 ' + (MAX_BYTES / 1024) + 'KB'
    };
  }
  backupPrevious(ls, id, !!o.force);
  const err = writeKey(ls, slotKey(id), text);
  if (err) {
    if (isQuota(err)) {
      return {
        ok: false, slot: id, status: 'quota', bytes: text.length,
        msg: '浏览器存储已满，进度未保存（清理本站数据后重试）'
      };
    }
    return { ok: false, slot: id, status: 'write', msg: '写入存档失败：' + errText(err) };
  }
  return { ok: true, slot: id, status: 'ok', bytes: text.length };
}

/* 删档：主档 + 该档备份一起删。删的是玩家自己点的那一档，不留半份 */
export function deleteSlot(slot) {
  const ls = store();
  if (!ls) return false;
  const n = Number(slot);
  if (!Number.isFinite(n) || n < 0 || n > SLOT_COUNT) return false;
  const id = Math.trunc(n);
  removeKey(ls, slotKey(id));
  removeKey(ls, bakKey(id));
  const m = readMeta(ls);
  if (m.active === id && id !== AUTO_SLOT) writeMeta(ls, Object.assign({}, m, { active: 1 }));
  return true;
}

/* 坏档原文留证：新局不会把它悄悄盖掉，玩家或开发者还能捞回来 */
export function quarantine(raw) {
  const ls = store();
  if (!ls || !raw) return false;
  return writeKey(ls, KEY_BAD, raw) === null;
}

export function clearAll() {
  const ls = store();
  if (!ls) return false;
  const keys = [KEY_META, KEY_BAD, KEY_LEGACY, KEY_LEGACY + '.bak'];
  allSlotIds().forEach(id => { keys.push(slotKey(id), bakKey(id)); });
  keys.forEach(k => removeKey(ls, k));
  return true;
}
