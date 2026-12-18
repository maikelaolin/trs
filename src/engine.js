/* 御极录 · 王朝模拟引擎（本仓库原创实现）
 *
 * 设计原则：状态结构与对外方法名保持稳定，内部数值、结算顺序、
 * 随机事件与文本均为本仓库自行设计，不复用任何第三方游戏逻辑。
 */
import { DATA } from './data.js';
import { SYSTEMS, findSystem } from './systems/index.js';
import { SAVE_VERSION, saveState, loadState, listSlots, latestSlot, deleteSlot,
  setActiveSlot, activeSlot, AUTO_SLOT, quarantine } from './save.js';

const IDLE_MAX = DATA.idleMax;
const rnd = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const pick = a => a[rnd(0, a.length - 1)];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const chance = p => Math.random() < p;

let nextId = 1;
const uid = () => nextId++;
const fullName = () => pick(DATA.surnames) + pick(DATA.givenNames);

function ok(s, msg, cls) { if (msg) note(s, msg, cls); save(s); return { ok: true }; }
function fail(msg) { return { ok: false, msg }; }

function note(s, msg, cls) {
  s.log.push({
    t: s.era + s.year + '年 ' + DATA.months[s.month - 1] + ' ' + DATA.periods[s.period],
    msg, cls: cls || ''
  });
  if (s.log.length > 240) s.log.shift();
}

/* ---------- 存档 ---------- */
/* 落档细节（槽位、版本、迁移、备份、配额）全在 save.js；
 * 这里只保留「当前这一局写哪一档」的语义：动作写当前档，月初另抄一份进自动档。 */
let lastSave = { ok: true, status: 'idle', msg: '', bytes: 0, slot: 1 };
let lastLoad = { status: 'empty', msg: '', from: null };

function save(s) {
  lastSave = saveState(s);
  return lastSave.ok;
}
/* 自动档只落在安全边界上（跨月），不跟着每个动作走：
 * 它是「本月初」这一版，玩家这个月点坏了还能退回来。 */
function saveAuto(s) {
  const r = saveState(s, { slot: AUTO_SLOT, force: true });
  if (r.ok === false) lastSave = r;     // 自动档写失败也要能被 UI 报出来
  return r;
}
function saveStatus() { return lastSave; }
function loadStatus() { return lastLoad; }

/* 读档后必须把 uid 推到所有已存在 id 之上，否则新造的人会和旧人撞号。
 * 贡举自造的候补用负数 id（另一套命名空间），不参与推算。 */
function maxEntityId(s) {
  let max = 0;
  const bump = x => {
    const n = Number(x && x.id);
    if (Number.isFinite(n) && n > max) max = n;
  };
  Object.keys(s.officials || {}).forEach(k => bump(s.officials[k]));
  [].concat(s.idle || [], s.harem || [], s.children || [], s.pregnant || [])
    .forEach(bump);
  return max;
}

/* slot 省略 = 读最近一次手动落档（启动页「继续游戏」）；
 * 指定槽位 = 玩家在存档面板里点的那一档。 */
function loadSave(slot) {
  const r = slot === undefined ? loadStateFromLatest() : loadState(slot);
  lastLoad = r;
  if (!r.state) {
    /* 坏档原文先收进隔离区，免得随后 newGame() 的落档把它彻底盖掉 */
    if (r.status === 'corrupt' && r.raw) quarantine(r.raw);
    return null;
  }
  if (r.slot !== undefined) setActiveSlot(r.slot);
  nextId = Math.max(nextId, maxEntityId(r.state) + 1);
  if (r.status === 'recovered') {
    if (r.badRaw) quarantine(r.badRaw);
    saveState(r.state, { slot: r.slot });   // 把恢复出来的档写回原槽，下次不必再退备份
  }
  return r.state;
}
function loadStateFromLatest() {
  const best = latestSlot(true);        // 只剩自动档时也能接着上次的进度
  return loadState(best ? best.id : 1);
}

/* 存档面板用的两个动作：整局写进指定槽 / 清空指定槽 */
function saveToSlot(s, slot) {
  setActiveSlot(slot);
  lastSave = saveState(s, { slot, force: true });
  return lastSave;
}
function removeSlot(slot) {
  return deleteSlot(slot);
}

function hasSave() {
  return !!latestSlot(true);
}
function slots() {
  return listSlots();
}
function activeSaveSlot() { return activeSlot(); }

/* ---------- 新局 ---------- */
/* quiet=true 只造状态不落档：启动页还没选定难度/秉性，不该先替玩家写一份「继续游戏」 */
function newGame(quiet) {
  const s = {
    ver: SAVE_VERSION,
    era: '元熙', year: 1, month: 1, period: 0,
    age: 18, lifespan: rnd(46, 62),
    attrs: {
      wenxue: rnd(24, 42), wuyi: rnd(20, 38), caiyi: rnd(20, 38),
      daode: rnd(24, 42), tineng: rnd(34, 52)
    },
    vitals: { tili: 90, jiankang: 85, kuaile: 70 },
    huangwei: 50, minxin: 60, treasury: 800, taxRate: 0.15,
    officials: {}, idle: [], harem: [], children: [], pregnant: [],
    army: { soldiers: 5, training: 0 },
    buildings: { jishi: 0, simiao: 0, shuyuan: 0, jiaochang: 0, tiejiang: 0, lingqin: 0 },
    construction: null,
    countries: DATA.countries.map(c => ({ name: c.name, power: c.power, desc: c.desc, done: false })),
    trade: null, decreed: {},
    flags: { sacrificed: false },
    annals: [],   // 逐年国情快照，仅供结局页绘生涯曲线；旧档缺失时自动降级
    log: [], pending: null, over: null, inCourt: false
  };
  s.harem.push({ id: uid(), name: pick(DATA.consortNames), title: '皇后', meili: rnd(62, 86), chongai: 50 });
  /* 先朝已有班底，仍留刑部、工部与中央将军空缺供玩家任命 */
  s.officials['丞相'] = makeCandidate(10);
  s.officials['吏部尚书'] = makeCandidate(6);
  s.officials['户部尚书'] = makeCandidate(5);
  s.officials['礼部尚书'] = makeCandidate(5);
  s.officials['兵部尚书'] = makeCandidate(7);
  for (let i = 0; i < 8; i++) s.idle.push(makeCandidate());
  note(s, '新君践阼，改元' + s.era + '。百官朝贺，四方观望。', 'important');
  recordAnnal(s);
  SYSTEMS.forEach(m => { if (typeof m.init === 'function') m.init(s); });
  if (!quiet) { save(s); saveAuto(s); }   // 新局也把自动档换成自己的，别留着上一局的
  return s;
}

function makeCandidate(quality) {
  const q = quality || 0;
  return {
    id: uid(), name: fullName(),
    zhongcheng: clamp(rnd(35, 78) + q, 1, 100),
    yexin: clamp(rnd(12, 62) - Math.floor(q / 2), 1, 100),
    qinglian: clamp(rnd(32, 80) + q, 1, 100),
    zhihui: clamp(rnd(28, 76) + q, 1, 100),
    wuli: clamp(rnd(22, 72) + q, 1, 100)
  };
}

function makeConsort() {
  return {
    id: uid(), name: pick(DATA.consortNames),
    title: pick(['才人', '婕妤', '昭仪', '充容']),
    meili: rnd(48, 92), chongai: rnd(10, 40)
  };
}

/* ---------- 时段与月结 ---------- */
function canCourt(s) {
  return s.period === 0 && !s.inCourt && s.vitals.tili >= 40 && s.vitals.jiankang >= 50;
}
function holdCourt(s) {
  if (!canCourt(s)) return fail('精力不济，今日难以上朝。');
  s.inCourt = true;
  return ok(s, '御门理政，六部列班。');
}
function endCourt(s) {
  if (!s.inCourt) return fail('尚未上朝。');
  s.inCourt = false;
  s.period = 1;
  return ok(s, '下朝。日已过午，可往各处行走。');
}
function skipCourt(s) {
  if (s.period !== 0) return fail('此刻非上朝之时。');
  s.period = 1;
  return ok(s, '今日罢朝，百官各归本衙。', 'important');
}
function tick(s) {
  if (s.period < 3) s.period++;
  save(s);
}

function incomeOf(s) {
  /* 基础岁入给保底，民心/皇威/商市作加成；避免长局数值见底后陷入「零收入」死循环 */
  const base = 40 + s.minxin * 0.30 + Math.min(s.huangwei, 300) * 0.05 + s.buildings.jishi * 8;
  return Math.round(base * (0.6 + s.taxRate * 2.2));
}
function outlayOf(s) {
  return Math.round(18 + s.army.soldiers * 0.24 + Object.keys(s.officials).length * 2.2);
}

/* 一生功过评分：结局判定与右侧栏「史官评定」共用同一公式，避免两处口径不一致 */
function scoreOf(s) {
  const won = conqueredCount(s);
  return Math.round(
    won * 16 + s.minxin * 0.4 + s.huangwei * 0.3 +
    Math.min(s.treasury, 3000) * 0.02 +
    (s.attrs.wenxue + s.attrs.wuyi + s.attrs.caiyi + s.attrs.daode) * 0.15 -
    Math.max(0, 60 - s.vitals.jiankang)
  );
}
function judge(s) {
  const won = conqueredCount(s);
  const score = scoreOf(s);
  const t = DATA.titles;
  const title = score >= 150 ? t.high : score >= 100 ? t.mid : score >= 55 ? t.low : score >= 20 ? t.bad : t.end;
  return {
    reason: s.vitals.jiankang <= 0 ? '积劳成疾，药石无灵。' : '春秋已尽，龙驭上宾。',
    title, score,
    desc: '在位 ' + s.year + ' 载，平定 ' + won + ' 邦，府库余 ' + Math.round(s.treasury) +
          ' 万，民心 ' + Math.round(s.minxin) + '。史官据其一生功过，预测谥号如上。'
  };
}
function checkEnd(s) {
  if (s.over) return;
  if (s.age >= s.lifespan + s.buildings.lingqin || s.vitals.jiankang <= 0) {
    s.over = judge(s);
    s.pending = null;
    if (!(s.annals || []).some(a => a.year === s.year)) recordAnnal(s);
    note(s, '大行皇帝宾天。史官预测谥号：' + s.over.title + '。', 'important');
  }
}

function randomEvent(s) {
  if (s.over || s.pending || !chance(0.30)) return;
  /* 需御前裁决的事件集中在季末，其余月份只留纪事，避免日常被打断 */
  const decisive = [3, 6, 9, 12].indexOf(s.month) >= 0;
  const roll = rnd(1, 100);
  if (decisive && roll <= 16) {
    const cost = rnd(40, 110);
    s.pending = { type: 'disaster', cost };
    note(s, '郡国急报：水旱相继，请拨帑赈恤。', 'bad');
  } else if (decisive && roll <= 26) {
    s.pending = { type: 'captive', girl: makeConsort() };
    note(s, '边将献俘，请旨处置。', 'important');
  } else {
    note(s, pick(DATA.events));
  }
}

/* 逐年国情快照：只在岁首记录，不影响任何结算数值 */
function recordAnnal(s) {
  s.annals = s.annals || [];
  s.annals.push({
    year: s.year, treasury: Math.max(0, Math.round(s.treasury)),
    minxin: Math.round(s.minxin), huangwei: Math.round(s.huangwei),
    won: conqueredCount(s),
    wen: Math.round((s.attrs.wenxue + s.attrs.wuyi + s.attrs.caiyi + s.attrs.daode) / 4)
  });
  if (s.annals.length > 80) s.annals.shift();
}

function nextMonth(s) {
  s.month++;
  if (s.month > 12) {
    s.month = 1; s.year++; s.age++;
    s.flags.sacrificed = false;
    recordAnnal(s);
    note(s, '岁改元熙' + s.year + '年，君上春秋 ' + s.age + '。', 'important');
  }
  s.period = 0;
  s.inCourt = false;

  const gain = incomeOf(s);
  const cost = outlayOf(s);
  s.treasury = Math.round(s.treasury + gain - cost);
  /* 「无事则安」：民心、皇威、快乐向基准缓慢回归，长局不至于单向枯竭。
   * 税率/政务/事件造成的偏移仍然有效，只是不再永久累积成死局。
   * 低处回弹快于高处滑落（民生自愈 vs 安逸渐失），避免「一跌到底」后再也拉不回来。 */
  const taxPull = s.taxRate <= 0.08 ? 2 : s.taxRate >= 0.22 ? -2 : 0;
  const minxinPull = s.minxin < 25 ? 3 : s.minxin < 40 ? 2 : s.minxin < 50 ? 1 : s.minxin > 65 ? -1 : 0;
  s.minxin = clamp(s.minxin + taxPull + minxinPull, 0, 100);
  const weiPull = s.huangwei < 25 ? 2 : s.huangwei < 50 ? 1 : s.huangwei > 90 ? -1 : 0;
  s.huangwei = clamp(s.huangwei + weiPull, 0, 999);
  s.vitals.tili = clamp(s.vitals.tili + 6, 0, 999);
  s.vitals.jiankang = clamp(s.vitals.jiankang - (s.vitals.kuaile < 25 ? 3 : 0), 0, 100);
  s.vitals.kuaile = clamp(s.vitals.kuaile - 1 + (s.vitals.kuaile < 45 ? 1 : 0), 0, 100);

  if (s.construction) {
    s.construction.left--;
    if (s.construction.left <= 0) {
      const k = s.construction.key;
      s.buildings[k] = clamp((s.buildings[k] || 0) + 1, 0, DATA.buildings[k].max);
      note(s, DATA.buildings[k].name + '营建告竣。', 'good');
      s.construction = null;
    }
  }
  if (s.trade) {
    s.trade.left--;
    if (s.trade.left <= 0) {
      s.treasury += rnd(60, 180);
      note(s, s.trade.name + '率商队归国，获利入库。', 'good');
      s.trade = null;
    }
  }
  if (s.pregnant.length) {
    s.pregnant.forEach(() => {
      s.children.push({
        id: uid(), gender: chance(0.52) ? '皇子' : '公主',
        name: pick(DATA.childNames), heir: false
      });
      note(s, '宫中添嗣，宗人府具籍。', 'good');
    });
    s.pregnant = [];
  }
  if (s.vitals.jiankang < 12) {
    s.vitals.jiankang = clamp(s.vitals.jiankang + 12, 0, 100);
    note(s, '身体违和，本月停止上朝调摄。', 'bad');
  }
  note(s, '财政奏：本月入 ' + gain + ' 万，出 ' + cost + ' 万。');
  SYSTEMS.forEach(m => { if (typeof m.tick === 'function') m.tick(s); });
  checkEnd(s);
  if (!s.over) randomEvent(s);
  save(s);
  saveAuto(s);          // 月初这一版单独留一份：这个月点坏了还能退回来
}
function sleep(s) {
  if (s.period !== 3) return fail('尚未至安寝时分。');
  nextMonth(s);
  return { ok: true };
}

/* ---------- 六部 ---------- */
function dismiss(s, post) {
  const o = s.officials[post];
  if (!o) return fail('此职本无人任。');
  delete s.officials[post];
  s.idle.push(o);
  return ok(s, '罢' + o.name + ' ' + post + '之职。', 'important');
}
function appoint(s, post, id) {
  const i = s.idle.findIndex(x => x.id === Number(id));
  if (i < 0) return fail('此人已不在候补之列。');
  const o = s.idle.splice(i, 1)[0];
  if (s.officials[post]) s.idle.push(s.officials[post]);
  s.officials[post] = o;
  return ok(s, '授' + o.name + '为' + post + '。', 'good');
}
/* 张榜招贤：花国库银两增补候补人物，让玩家能看到更多可选之人 */
function recruitCandidates(s) {
  if (s.idle.length >= IDLE_MAX) return fail('候补已满 ' + IDLE_MAX + ' 人，请先授职。');
  if (s.treasury < 30) return fail('府库不足，需 30 万。');
  s.treasury -= 30;
  const n = Math.min(2, IDLE_MAX - s.idle.length);
  for (let i = 0; i < n; i++) s.idle.push(makeCandidate(Math.floor(s.attrs.daode / 12)));
  return ok(s, '张榜招贤，得士 ' + n + ' 人，候补共 ' + s.idle.length + ' 位。', 'good');
}

function keju(s) {
  if (s.month === 1) return fail('岁首停举，二月起开科。');
  if (s.pending) return fail('尚有奏对未决。');
  const q = Math.floor(s.attrs.wenxue / 12) + s.buildings.shuyuan * 3;
  const list = [];
  for (let i = 0; i < 4; i++) list.push(makeCandidate(q));
  s.pending = { type: 'keju', list };
  note(s, '贡举放榜，得士四人候钦点。', 'important');
  save(s);
  return { ok: true };
}
function kejuPick(s, id) {
  if (!s.pending || s.pending.type !== 'keju') return fail('无放榜可点。');
  const list = s.pending.list;
  const chosen = id == null ? null : list.find(x => x.id === Number(id));
  s.pending = null;
  if (chosen) {
    if (s.idle.length >= IDLE_MAX) s.idle.shift();
    s.idle.push(chosen);
    note(s, '钦点' + chosen.name + '入候补。', 'good');
  } else note(s, '本榜尽数落第。');
  save(s);
  return { ok: true };
}
function sacrifice(s) {
  if (s.month !== 1 || s.flags.sacrificed) return fail('非岁首或已行祭天。');
  if (s.treasury < 50) return fail('府库不足，无法备礼。');
  s.treasury -= 50;
  s.flags.sacrificed = true;
  s.minxin = clamp(s.minxin + 5, 0, 100);
  s.huangwei = clamp(s.huangwei + 5, 0, 999);
  return ok(s, '祭天礼成，民心稍安。', 'good');
}
function startTrade(s, id) {
  const t = s.idle.find(x => x.id === Number(id) && x.zhihui >= 55);
  if (!t) return fail('须择智慧逾五十五者出使。');
  if (s.trade) return fail('商队已在外。');
  s.trade = { name: t.name, left: 12 };
  return ok(s, '遣' + t.name + '通市远邦，岁余可归。');
}
function setTax(s, rate) {
  if ([1, 4, 7, 10].indexOf(s.month) < 0) return fail('非季首之月，赋制不可更。');
  s.taxRate = clamp(Number(rate), 0, 0.4);
  return ok(s, '更定赋制，命有司颁行。', 'important');
}
function census(s) {
  if (s.treasury < 30) return fail('府库不足。');
  s.treasury -= 30;
  s.minxin = clamp(s.minxin + 2, 0, 100);
  return ok(s, '清查户口既毕，版籍更新。', 'good');
}
function recruitSoldiers(s, n) {
  const count = Number(n) || 0;
  const cost = count * 2;
  if (s.treasury < cost) return fail('府库不足以募兵。');
  s.treasury -= cost;
  s.army.soldiers += count;
  return ok(s, '募得新卒 ' + count + ' 万，编入京营。');
}
function trainArmy(s) {
  s.army.training = clamp(s.army.training + 4, 0, 100);
  return ok(s, '京营操练，整备渐精。', 'good');
}
function armyPower(s) {
  return Math.round(s.army.soldiers * (1 + s.army.training / 100) * (1 + s.buildings.tiejiang * 0.08));
}
function campaign(s, i) {
  const idx = Number(i);
  const c = s.countries[idx];
  if (!c || c.done) return fail('此邦已平或不存在。');
  if (idx > 0 && !s.countries[idx - 1].done) return fail('须先定前邦，方可进图。');
  const power = armyPower(s);
  if (power < c.power * 0.6) return fail('军备未充，不宜轻启战端。');
  const win = power >= c.power || chance(0.55);
  s.army.soldiers = Math.max(1, Math.round(s.army.soldiers * (win ? 0.92 : 0.75)));
  if (win) {
    c.done = true;
    s.treasury += Math.round(c.power * 2.4);
    s.huangwei = clamp(s.huangwei + 18, 0, 999);
    note(s, '王师克' + c.name + '，疆图益广。', 'important');
  } else {
    s.minxin = clamp(s.minxin - 4, 0, 100);
    note(s, '征' + c.name + '失利，暂敛兵锋。', 'bad');
  }
  save(s);
  return { ok: true };
}
function captiveChoice(s, yes) {
  if (!s.pending || s.pending.type !== 'captive') return fail('无献俘可议。');
  const g = s.pending.girl;
  s.pending = null;
  if (yes) {
    s.harem.push(g);
    note(s, '纳' + g.name + '入宫。', 'good');
  } else note(s, '厚赐遣还，不没其志。');
  save(s);
  return { ok: true };
}
function build(s, key) {
  const b = DATA.buildings[key];
  if (!b) return fail('无此营建项目。');
  if (s.construction) return fail('已有工程在身，不可并兴。');
  const lv = s.buildings[key] || 0;
  if (lv >= b.max) return fail('此项已至极制。');
  const cost = b.cost * (lv + 1);
  if (s.treasury < cost) return fail('府库不足，需 ' + cost + ' 万。');
  s.treasury -= cost;
  s.construction = { key, left: b.months };
  return ok(s, '兴起' + b.name + '之役，约 ' + b.months + ' 月可成。');
}
function investigate(s) {
  if (s.treasury < 10) return fail('府库不足。');
  s.treasury -= 10;
  Object.keys(s.officials).forEach(p => {
    s.officials[p].yexin = clamp(s.officials[p].yexin - rnd(4, 12), 1, 100);
  });
  return ok(s, '御史台按问百官，僚属稍戢。', 'good');
}
/* 通用政务：每月每项可行一次，效果由 DATA.decrees 声明 */
function decree(s, key) {
  let d = null;
  Object.keys(DATA.decrees).forEach(t => {
    const f = DATA.decrees[t].find(x => x.key === key);
    if (f) d = f;
  });
  if (!d) return fail('无此政务。');
  s.decreed = s.decreed || {};
  const stamp = s.year * 12 + s.month;
  if (s.decreed[key] === stamp) return fail('本月已行此政，下月再议。');
  if (s.treasury < d.cost) return fail('府库不足，需 ' + d.cost + ' 万。');
  s.treasury -= d.cost;
  s.treasury += d.treasury || 0;
  /* 边际递减：政务可一月连行多道，但民心/皇威越高，单道之效越薄。
   * 避免「连点 24 道安民」把数值顶到天花板后彻底失去意义。 */
  const soft = (cur, v, softAt) => {
    if (!v) return 0;
    if (v < 0) return v;
    const f = cur >= softAt + 15 ? 0.25 : cur >= softAt ? 0.6 : 1;
    return Math.max(1, Math.round(v * f));
  };
  s.minxin = clamp(s.minxin + soft(s.minxin, d.minxin || 0, 80), 0, 100);
  s.huangwei = clamp(s.huangwei + soft(s.huangwei, d.huangwei || 0, 100), 0, 999);
  if (d.training) s.army.training = clamp(s.army.training + d.training, 0, 100);
  if (d.jiankang) s.vitals.jiankang = clamp(s.vitals.jiankang + d.jiankang, 0, 100);
  if (d.kuaile) s.vitals.kuaile = clamp(s.vitals.kuaile + d.kuaile, 0, 100);
  if (d.tili) s.vitals.tili = clamp(s.vitals.tili + d.tili, 0, 999);
  if (d.attr) Object.keys(d.attr).forEach(k => { s.attrs[k] = clamp(s.attrs[k] + d.attr[k], 0, 1000); });
  if (d.qinglian) Object.keys(s.officials).forEach(p => {
    s.officials[p].qinglian = clamp(s.officials[p].qinglian + d.qinglian, 1, 100);
  });
  if (d.yexin) Object.keys(s.officials).forEach(p => {
    s.officials[p].yexin = clamp(s.officials[p].yexin + d.yexin, 1, 100);
  });
  if (d.idleAdd) {
    for (let i = 0; i < d.idleAdd; i++) {
      if (s.idle.length >= IDLE_MAX) s.idle.shift();
      s.idle.push(makeCandidate(Math.floor(s.attrs.wenxue / 14)));
    }
  }
  s.decreed[key] = stamp;
  return ok(s, '允行「' + d.name + '」：' + d.desc + '。', 'good');
}

function disasterChoice(s, yes) {
  if (!s.pending || s.pending.type !== 'disaster') return fail('无灾报可议。');
  const cost = s.pending.cost;
  s.pending = null;
  if (yes && s.treasury >= cost) {
    s.treasury -= cost;
    s.minxin = clamp(s.minxin + 6, 0, 100);
    note(s, '发帑赈恤，灾民得安。', 'good');
  } else {
    s.minxin = clamp(s.minxin - 9, 0, 100);
    note(s, '赈议未行，流言四起。', 'bad');
  }
  save(s);
  return { ok: true };
}

/* ---------- 宫闱 ---------- */
function haremVisit(s, id) {
  const c = s.harem.find(x => x.id === Number(id));
  if (!c) return fail('宫中无此人。');
  s.vitals.tili = clamp(s.vitals.tili + 20, 0, 999);
  s.vitals.kuaile = clamp(s.vitals.kuaile + rnd(10, 18), 0, 100);
  s.vitals.jiankang = clamp(s.vitals.jiankang - rnd(0, 2), 0, 100);
  c.chongai = clamp(c.chongai + 6, 0, 100);
  if (chance(0.22)) s.pregnant.push({ name: c.name, left: 1 });
  tick(s);
  return ok(s, '幸' + c.name + '，宫漏沉沉。', 'good');
}
function haremAccompany(s, id) {
  const c = s.harem.find(x => x.id === Number(id));
  if (!c) return fail('宫中无此人。');
  s.vitals.kuaile = clamp(s.vitals.kuaile + 8, 0, 100);
  c.chongai = clamp(c.chongai + 4, 0, 100);
  tick(s);
  return ok(s, '与' + c.name + '闲话，稍解宵旰。');
}
function selectShow(s) {
  if (s.year % 3 !== 0) return fail('采选三年一举，今岁非期。');
  if (s.treasury < 80) return fail('府库不足，无法备采选。');
  s.treasury -= 80;
  const c = makeConsort();
  c.meili = clamp(c.meili + Math.floor(s.attrs.caiyi / 20), 1, 100);
  s.harem.push(c);
  return ok(s, '采选得' + c.name + '，入居宫掖。', 'good');
}
function makeHeir(s) {
  const boys = s.children.filter(c => c.gender === '皇子');
  if (!boys.length) return fail('尚无皇子可立。');
  s.children.forEach(c => { c.heir = false; });
  boys[0].heir = true;
  return ok(s, '立皇子' + boys[0].name + '为储君。', 'important');
}

/* ---------- 各处修习 ---------- */
function practice(s, field, gain, cost) {
  if (s.period >= 3) return fail('夜已深，宜安寝。');
  if (s.vitals.tili < cost) return fail('精力不济，改日再来。');
  const bonus = field === 'tineng' ? 1 + s.buildings.jiaochang * 0.1 : 1;
  s.attrs[field] = clamp(s.attrs[field] + Math.round(gain * bonus), 0, 1000);
  s.vitals.tili = clamp(s.vitals.tili - cost, 0, 999);
  tick(s);
  return { ok: true };
}
const actions = {
  study: s => practice(s, 'wenxue', rnd(3, 7) + Math.floor(s.buildings.shuyuan / 2), 8),
  martial: s => practice(s, 'wuyi', rnd(3, 7), 12),
  music: s => practice(s, 'caiyi', rnd(3, 7), 8),
  temple: s => practice(s, 'daode', rnd(3, 6), 5),
  hunt: s => practice(s, 'tineng', rnd(4, 9), 15),
  doctor: s => {
    if (s.vitals.jiankang >= 100) return fail('身体康泰，无需请脉。');
    s.vitals.jiankang = clamp(s.vitals.jiankang + rnd(22, 36), 0, 100);
    s.treasury -= 12;
    tick(s);
    return ok(s, '尚药局请脉调摄，气息渐复。', 'good');
  },
  yipinlou: s => {
    if (s.treasury < 50) return fail('府库不足。');
    s.treasury -= 50;
    if (s.idle.length >= IDLE_MAX) s.idle.shift();
    const c = makeCandidate(Math.floor(s.attrs.daode / 10));
    s.idle.push(c);
    tick(s);
    return ok(s, '南市得策士' + c.name + '，收入候补。', 'good');
  },
  lihuayuan: s => {
    if (s.treasury < 20) return fail('府库不足。');
    s.treasury -= 20;
    s.vitals.kuaile = clamp(s.vitals.kuaile + 14, 0, 100);
    s.vitals.tili = clamp(s.vitals.tili + 8, 0, 999);
    s.vitals.jiankang = clamp(s.vitals.jiankang - 3, 0, 100);
    tick(s);
    return ok(s, '听曲饮酒，得半日闲。');
  },
  alchemy: s => {
    if (s.treasury < 100) return fail('府库不足，无法开炉。');
    s.treasury -= 100;
    if (chance(0.6)) {
      s.lifespan += 1;
      note(s, '丹成，服之觉神清气爽。', 'good');
    } else note(s, '炉火未纯，丹砂尽废。', 'bad');
    tick(s);
    save(s);
    return { ok: true };
  },
  rest: s => {
    s.vitals.tili = clamp(s.vitals.tili + 25, 0, 999);
    s.vitals.jiankang = clamp(s.vitals.jiankang + 2, 0, 100);
    tick(s);
    return ok(s, '小憩片刻，精力稍复。');
  }
};

/* ---------- 扩展系统统一入口 ---------- */
/* 按钮形如 data-sys="<id>|<action>|<payload>"，由各模块自行处理 */
function runSystem(s, raw) {
  const parts = String(raw || '').split('|');
  const mod = findSystem(parts[0]);
  if (!mod || typeof mod.handle !== 'function') return fail('未知系统指令。');
  const r = mod.handle(s, parts[1] || '', parts[2] || '') || { ok: true };
  if (r.ok) save(s);
  return r;
}

/* ---------- 派生数值 ---------- */
function avgQinglian(s) {
  const list = Object.keys(s.officials).map(k => s.officials[k].qinglian);
  return list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 60;
}
function conqueredCount(s) {
  return s.countries.filter(c => c.done).length;
}

export const Engine = {
  newGame, save, loadSave, hasSave, saveStatus, loadStatus, SAVE_VERSION,
  slots, saveToSlot, removeSlot, activeSaveSlot,
  holdCourt, skipCourt, endCourt,
  dismiss, appoint, recruitCandidates,
  keju, kejuPick, sacrifice, startTrade,
  setTax, census,
  recruitSoldiers, trainArmy, campaign, captiveChoice,
  build, investigate, decree,
  actions, haremVisit, haremAccompany, selectShow, makeHeir,
  sleep, nextMonth, disasterChoice,
  armyPower, avgQinglian, conqueredCount, canCourt, scoreOf,
  SYSTEMS, runSystem, findSystem,
  DATA
};
