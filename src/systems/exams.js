/* 御极录 · 贡举与名臣谱（本仓库原创扩展系统）
 * 契约与 src/systems/ 下其他模块一致：meta / init(s) / tick(s) / panel(s) / handle(s, action, payload)
 * 玩法：三级选拔人才（乡试→会试→殿试）、考官委派、科场案按验、放榜取士入候补、
 *       名臣谱（历任职官功绩、表彰、赐谥、入祀、荫庇补官）、书院加成与月结推演。
 * 状态边界：自有状态仅落在 s.sys.exams；对外只触及契约允许的既有字段，
 *   不增删 s 的顶层键、不改 s.officials 键集合、不置 s.pending / s.over、不存档、不依赖引擎与 UI。
 * 面板按钮统一 data-sys="exams|动作|参数"，参数一律为纯数字（id / 序号 / 页码 / 0）。
 */
import { stampOf as stamp } from './_stamp.js';
import { DATA } from '../data.js';

/* ---------- 通用小工具（自撰） ---------- */
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rnd = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const pick = a => a[rnd(0, a.length - 1)];
const chance = p => Math.random() < p;
const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
const esc = t => String(t == null ? '' : t)
  .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function note(s, msg, cls) {
  s.log.push({ t: stamp(s), msg: String(msg), cls: cls || '' });
  if (s.log.length > 240) s.log.shift();
}
function jot(E, msg) {
  E.journal.unshift(String(msg));
  if (E.journal.length > 8) E.journal.pop();
}

/* ---------- 静态设定：名目、案由、谥法皆本作自撰 ---------- */
const STAGES = [
  { id: 'xiang', name: '乡试', cost: 30, tili: 6, base: 46 },
  { id: 'hui',   name: '会试', cost: 48, tili: 8, base: 38 },
  { id: 'dian',  name: '殿试', cost: 66, tili: 10, base: 30 }
];
const STAGE_ORDER = ['xiang', 'hui', 'dian'];
const CASE_TYPES = [
  { name: '怀挟密卷', desc: '于衣带搜出密写经义的薄纸' },
  { name: '冒籍倩考', desc: '伪称他郡籍贯，倩人顶名入场' },
  { name: '暗通关节', desc: '卷中预置隐语，与主考默相识别' },
  { name: '枪替代作', desc: '雇积学之士入场代成篇翰' },
  { name: '漏泄场题', desc: '场前题目外泄，坊间已有刊本' }
];
/* 自撰谥格：按功绩自高而低择取，释义亦自撰 */
const SHI = [
  { name: '熙文', min: 78, note: '文治昭明，润色鸿业' },
  { name: '景定', min: 64, note: '克定邦纪，民赖以安' },
  { name: '昭恪', min: 50, note: '恪恭匪懈，清慎自持' },
  { name: '宁简', min: 36, note: '简易近民，不事苛察' },
  { name: '清毅', min: 22, note: '守正不阿，疾恶若仇' },
  { name: '端穆', min: 0,  note: '端谨寡过，终始无疵' }
];
const DING = ['鼎元', '亚魁', '季元'];   /* 一甲三名自撰称谓 */
const CASE_ST = { open: '在审', convicted: '论定', pardoned: '寝议', reexamined: '覆试', lapsed: '悬案' };
const IDLE_MAX = 24;

const fullName = () => pick(DATA.surnames) + pick(DATA.givenNames);
/* 取士 / 荫庇补官入候补者用独立负 id 区间：不与引擎 uid、他模块 id 相撞，且载入时不抬高 id 游标 */
const newIdleId = E => -(810000 + (E.seq++));
const shuyuan = s => clamp(num(s.buildings && s.buildings.shuyuan), 0, 5);

function refreshPool(E) {
  E.pool = [];
  for (let i = 0; i < 3; i++) {
    E.pool.push({
      id: E.seq++, name: fullName(),
      zheng: rnd(40, 88),  /* 清正：抑制科场弊窦 */
      jian: rnd(42, 90),   /* 衡鉴：提升得士品第 */
      fee: rnd(8, 18)      /* 聘仪（万两） */
    });
  }
}

/* ---------- 生命周期 ---------- */
export const meta = {
  id: 'exams',
  name: '贡举与名臣谱',
  desc: '三级选拔人才、委派考官、按验科场案、放榜取士，并为历任职官立谱记功、赐谥入祀、荫庇补官子弟。'
};

export function init(s) {
  s.sys = s.sys || {};
  s.sys.exams = {
    lastMonth: -1,     /* 月结去重守卫 */
    seq: 1,            /* 模块内自增号：考官、案、档案、中式者共用 */
    round: 0,          /* 已开科届数 */
    stage: 'closed',   /* closed | xiang | hui | dian | done */
    exam: null,        /* 进行中的本届贡举 */
    pool: [],          /* 本级主考候选 */
    assigned: null,    /* 本级已委派主考 */
    fund: 0,           /* 科场专帑（拨帑累积，提升防范与品第） */
    openMonth: -1,     /* 开科时绝对月，用于稽延推演 */
    cases: [],         /* 科场案 */
    rolls: [],         /* 登科录（长期榜单） */
    archives: [],      /* 名臣谱（长期档案） */
    seen: {},          /* 职位 -> 在任者姓名，用于探测更替 */
    hall: [],          /* 太庙入祀名录 */
    journal: ['贡举衙门初设：三级选拔人才，委派主考，按验科场，登科入谱，身后议谥入祀。'],
    rollPage: 0,
    archPage: 0
  };
}

/* 兼容旧存档：缺则 init，并对可能缺失的新字段逐项补齐 */
function ensure(s) {
  s.sys = s.sys || {};
  if (!s.sys.exams) init(s);
  const E = s.sys.exams;
  if (!Array.isArray(E.pool)) E.pool = [];
  if (!Array.isArray(E.cases)) E.cases = [];
  if (!Array.isArray(E.rolls)) E.rolls = [];
  if (!Array.isArray(E.archives)) E.archives = [];
  if (!Array.isArray(E.hall)) E.hall = [];
  if (!Array.isArray(E.journal)) E.journal = [];
  if (!E.seen || typeof E.seen !== 'object') E.seen = {};
  if (typeof E.seq !== 'number') E.seq = 1;
  if (typeof E.round !== 'number') E.round = 0;
  if (typeof E.fund !== 'number') E.fund = 0;
  if (typeof E.lastMonth !== 'number') E.lastMonth = -1;
  if (typeof E.openMonth !== 'number') E.openMonth = -1;
  if (typeof E.rollPage !== 'number') E.rollPage = 0;
  if (typeof E.archPage !== 'number') E.archPage = 0;
  if (!E.stage) E.stage = 'closed';
  if (!('assigned' in E)) E.assigned = null;
  if (!('exam' in E)) E.exam = null;
  return E;
}

/* 名臣谱：探职官更替、登在任者、逐月积功绩 */
function scanOfficials(s, E) {
  const offs = (s.officials && typeof s.officials === 'object') ? s.officials : {};
  Object.keys(E.seen).forEach(post => {
    const curName = offs[post] && offs[post].name;
    if (curName !== E.seen[post]) {
      E.archives.forEach(a => {
        if (a.post === post && !a.left) { a.left = true; a.leftMonth = s.year * 12 + s.month; }
      });
      jot(E, post + ' 更替（' + E.seen[post] + ' → ' + (curName || '员缺') + '），旧臣治绩归档入谱。');
      delete E.seen[post];
    }
  });
  Object.keys(offs).forEach(post => {
    const o = offs[post];
    if (!o || !o.name) return;
    if (E.seen[post] === undefined) {
      E.archives.push({
        id: E.seq++, name: o.name, post: post,
        months: 0, merit: rnd(6, 16),
        left: false, leftMonth: 0, shi: null, peixiang: false, yin: 0, honor: 0
      });
      E.seen[post] = o.name;
    }
    const a = E.archives.find(x => x.post === post && !x.left);
    if (a) {
      a.months = num(a.months) + 1;
      const q = clamp(num(o.qinglian), 1, 100);
      const z = clamp(num(o.zhongcheng), 1, 100);
      const h = clamp(num(o.zhihui), 1, 100);
      a.merit = clamp(num(a.merit) + Math.round((q + z + h) / 30) + (num(o.yexin) > 72 ? -2 : 0), 0, 999);
    }
  });
  if (E.archives.length > 40) E.archives = E.archives.slice(-40);
}

function monthsLeft(s, c) { return Math.max(0, num(c.deadline) - (s.year * 12 + s.month)); }
function openCase(E, payload) {
  return E.cases.find(c => c.id === num(payload) && c.status === 'open') || null;
}

/* ---------- 月结推演 ---------- */
export function tick(s) {
  const E = ensure(s);
  const cur = s.year * 12 + s.month;
  if (E.lastMonth === cur) return;   /* 每月只推演一次 */
  E.lastMonth = cur;
  if (s.over) return;                /* 驾崩之后不作任何推演，以免扰动结局 */

  scanOfficials(s, E);              /* 名臣谱：更替与功绩累积 */

  const shu = shuyuan(s);
  if (shu > 0 && chance(0.30)) s.attrs.wenxue = clamp(num(s.attrs.wenxue) + 1, 0, 1000); /* 书院讲学 */

  if (E.hall.length) s.huangwei = clamp(num(s.huangwei) + Math.min(3, E.hall.length), 0, 999); /* 入祀香火 */

  E.cases.forEach(c => {           /* 科场案时限 */
    if (c.status !== 'open') return;
    if (num(c.deadline) <= cur) {
      c.status = 'lapsed';
      s.minxin = clamp(num(s.minxin) - rnd(2, 4), 0, 100);
      s.huangwei = clamp(num(s.huangwei) - 2, 0, 999);
      jot(E, '科场案「' + c.type + '」逾限未白，物议沸腾，遂成悬案。');
      note(s, '科场案「' + c.type + '」逾限未结，士林哗然。', 'bad');
    }
  });
  if (E.cases.length > 24) E.cases = E.cases.slice(-24);

  if (E.stage !== 'closed' && E.openMonth >= 0) {   /* 推进考试日程：久拖则罢科 */
    const elapsed = cur - num(E.openMonth);
    if (elapsed >= 2 && elapsed % 2 === 0) {
      s.minxin = clamp(num(s.minxin) - 1, 0, 100);
      if (elapsed === 2) jot(E, '开科已两月，试期渐迫，举子候于京邸，宜速举行。');
    }
    if (elapsed >= 12) {
      E.stage = 'closed'; E.exam = null; E.assigned = null; E.fund = 0; E.openMonth = -1;
      s.minxin = clamp(num(s.minxin) - 3, 0, 100);
      jot(E, '本届贡举稽延过久，试期已误，诏罢是科，士论失望。');
      note(s, '贡举稽延过久，罢本届之科。', 'bad');
    }
  }
}

/* ---------- 动作实现 ---------- */
function doOpen(s, E) {
  if (E.stage !== 'closed') return { ok: false, msg: '本届贡举未毕，不可再开。' };
  if (s.treasury < 20) return { ok: false, msg: '府库不足，开科需 20 万两。' };
  s.treasury = Math.max(0, s.treasury - 20);
  E.round = num(E.round) + 1;
  E.exam = {
    round: E.round,
    candidates: rnd(64, 128) + shuyuan(s) * 10,
    quality: 0,
    tainted: false,
    examiners: {}
  };
  E.stage = 'xiang';
  E.assigned = null;
  E.fund = 0;
  E.openMonth = s.year * 12 + s.month;
  refreshPool(E);
  s.minxin = clamp(num(s.minxin) + 1, 0, 100);
  jot(E, '诏开第 ' + E.round + ' 科贡举，州郡举子 ' + E.exam.candidates + ' 人赴试，先行乡场。');
  note(s, '诏开第 ' + E.round + ' 科贡举，士子云集。', 'good');
  return { ok: true };
}

function doAssign(s, E, payload) {
  if (STAGE_ORDER.indexOf(E.stage) < 0) return { ok: false, msg: '本级不在委派之时。' };
  if (E.assigned) return { ok: false, msg: '本级主考已委派，静候入场；欲改派须俟下场。' };
  const i = Math.trunc(num(payload));
  const ex = E.pool[i];
  if (!ex) return { ok: false, msg: '候选主考中无此员。' };
  const fee = num(ex.fee);
  if (s.treasury < fee) return { ok: false, msg: '府库不足，主考聘仪需 ' + fee + ' 万两。' };
  s.treasury = Math.max(0, s.treasury - fee);
  E.assigned = { id: ex.id, name: ex.name, zheng: ex.zheng, jian: ex.jian, stage: E.stage };
  E.pool.splice(i, 1);
  jot(E, '委派 ' + ex.name + ' 典本级试事，清正 ' + ex.zheng + '、衡鉴 ' + ex.jian + '，给聘仪 ' + fee + ' 万两。');
  note(s, '委派 ' + ex.name + ' 为本级主考。');
  return { ok: true };
}

function doFund(s, E) {
  if (s.treasury < 25) return { ok: false, msg: '府库不足，拨帑需 25 万两。' };
  s.treasury = Math.max(0, s.treasury - 25);
  E.fund = clamp(num(E.fund) + 25, 0, 120);
  jot(E, '拨帑 25 万两充科场，增糊名誊录、严搜检之备（专帑积 ' + E.fund + ' 万）。');
  note(s, '拨帑以充科场之费。');
  return { ok: true };
}

function doHold(s, E) {
  const def = STAGES.find(d => d.id === E.stage);
  if (!def) return { ok: false, msg: '本级试事已毕，宜先放榜。' };
  if (!E.exam) return { ok: false, msg: '本届贡举未开。' };
  if (!E.assigned || E.assigned.stage !== E.stage) return { ok: false, msg: '须先为本级委派主考，方可开考。' };
  if (s.treasury < def.cost) return { ok: false, msg: '府库不足，' + def.name + '需 ' + def.cost + ' 万两。' };
  s.treasury = Math.max(0, s.treasury - def.cost);
  s.vitals.tili = clamp(num(s.vitals.tili) - def.tili, 0, 999);

  const shu = shuyuan(s);
  const ex = E.assigned;
  const q = clamp(
    def.base + Math.floor(num(s.attrs.wenxue) / 10) + shu * 5 +
    Math.floor(num(ex.jian) / 6) + Math.floor(num(E.fund) / 12) + rnd(-9, 9), 5, 100
  );
  E.exam.quality = clamp(num(E.exam.quality) + q, 0, 300);
  E.exam.examiners[E.stage] = { name: ex.name, zheng: ex.zheng, jian: ex.jian };

  /* 逐级筛减应试之数，殿试不汰 */
  if (E.stage === 'xiang') E.exam.candidates = Math.max(8, Math.round(E.exam.candidates * (0.42 + q / 400)));
  else if (E.stage === 'hui') E.exam.candidates = Math.max(4, Math.round(E.exam.candidates * (0.38 + q / 420)));

  /* 科场弊窦随机判定：清正、书院、专帑皆抑之 */
  const risk = clamp(0.34 - num(ex.zheng) * 0.0026 - shu * 0.03 - num(E.fund) * 0.0022 +
    (E.exam.tainted ? 0.05 : 0), 0.02, 0.62);
  let made = null;
  if (chance(risk)) {
    const t = pick(CASE_TYPES);
    made = {
      id: E.seq++, round: E.exam.round, stage: def.name,
      type: t.name, desc: t.desc, culprit: fullName(),
      severity: rnd(1, 3), evidence: 0,
      deadline: (s.year * 12 + s.month) + rnd(3, 6), status: 'open'
    };
    E.cases.push(made);
    E.exam.tainted = true;
  }

  /* 推进至下一级；尚有余场则另拟主考候选 */
  const idx = STAGE_ORDER.indexOf(E.stage);
  const next = idx < STAGE_ORDER.length - 1 ? STAGE_ORDER[idx + 1] : 'done';
  E.stage = next;
  E.assigned = null;
  if (next !== 'done') refreshPool(E);

  const msg = def.name + '告竣，本场品第 ' + q + '，' +
    (made ? '场中搜出弊窦，已立案按验。' : '场规肃然，未闻物议。');
  jot(E, msg);
  note(s, msg, made ? 'bad' : '');
  return { ok: true };
}

function doPublish(s, E) {
  if (E.stage !== 'done' || !E.exam) return { ok: false, msg: '三级未毕，不可放榜。' };
  if (!Array.isArray(s.idle)) return { ok: false, msg: '候补名籍阙如，无从取士。' };
  const shu = shuyuan(s);
  let avgQ = num(E.exam.quality) / 3;
  if (E.exam.tainted) avgQ *= 0.78;
  avgQ = clamp(avgQ, 5, 100);
  const count = clamp(Math.round(2 + num(E.exam.candidates) / 3 + shu), 2, 9);
  const ding = [];
  for (let i = 0; i < count; i++) {
    const p = {
      id: newIdleId(E), name: fullName(),
      zhongcheng: clamp(rnd(34, 58) + avgQ / 5, 1, 100),
      yexin: clamp(rnd(8, 38) + (100 - avgQ) / 12, 1, 100),
      qinglian: clamp(rnd(28, 52) + shu * 3 + avgQ / 6, 1, 100),
      zhihui: clamp(rnd(26, 48) + avgQ / 2.6, 1, 100),
      wuli: clamp(rnd(14, 46), 1, 100)
    };
    while (s.idle.length >= IDLE_MAX) s.idle.shift();
    s.idle.push(p);
    if (i < 3) ding.push(DING[i] + ' ' + p.name);
  }
  E.rolls.push({
    round: E.exam.round, era: s.era, year: s.year, month: s.month,
    ding: ding.join('、'), count: count, quality: Math.round(avgQ),
    tainted: !!E.exam.tainted, shu: shu,
    examiners: Object.keys(E.exam.examiners || {}).map(k => E.exam.examiners[k].name).join('、')
  });
  if (E.rolls.length > 24) E.rolls.shift();
  s.huangwei = clamp(num(s.huangwei) + (E.exam.tainted ? 2 : 5) + shu, 0, 999);
  s.minxin = clamp(num(s.minxin) + (E.exam.tainted ? 1 : 3), 0, 100);
  s.attrs.wenxue = clamp(num(s.attrs.wenxue) + 2, 0, 1000);
  const msg = '第 ' + E.exam.round + ' 科放榜，取士 ' + count + ' 人，一甲 ' + (ding[0] || '阙') +
    '；品第 ' + Math.round(avgQ) + (E.exam.tainted ? '（本届曾蒙弊案之疑，品第稍抑）' : '') + '。';
  jot(E, msg);
  note(s, msg, 'good');
  E.stage = 'closed'; E.exam = null; E.fund = 0; E.assigned = null; E.openMonth = -1;
  return { ok: true };
}

function doInvestigate(s, E, payload) {
  const c = openCase(E, payload);
  if (!c) return { ok: false, msg: '无此未结之案。' };
  if (s.treasury < 12) return { ok: false, msg: '府库不足，按验需 12 万两。' };
  s.treasury = Math.max(0, s.treasury - 12);
  const gain = rnd(1, 2) + (num(s.huangwei) >= 70 ? 1 : 0);
  c.evidence = clamp(num(c.evidence) + gain, 0, 4);
  jot(E, '遣官按验「' + c.type + '」，得实据 ' + gain + ' 端（共 ' + c.evidence + ' 端）。');
  note(s, '按验科场案「' + c.type + '」，渐得端绪。');
  return { ok: true };
}

function doConvict(s, E, payload) {
  const c = openCase(E, payload);
  if (!c) return { ok: false, msg: '无此未结之案。' };
  if (num(c.evidence) < 2) return { ok: false, msg: '实据未足（需 2 端以上），请先按验。' };
  if (s.treasury < 10) return { ok: false, msg: '府库不足，论定颁告需 10 万两。' };
  s.treasury = Math.max(0, s.treasury - 10);
  c.status = 'convicted';
  s.huangwei = clamp(num(s.huangwei) + rnd(5, 10), 0, 999);
  s.minxin = clamp(num(s.minxin) + 1, 0, 100);
  if (E.exam && E.exam.round === c.round) E.exam.tainted = false;
  jot(E, '据实据严办「' + c.type + '」，坐者 ' + c.culprit + ' 论如律，科场一清，本届之疑以白。');
  note(s, '科场案「' + c.type + '」论定，朝野称快。', 'good');
  return { ok: true };
}

function doPardon(s, E, payload) {
  const c = openCase(E, payload);
  if (!c) return { ok: false, msg: '无此未结之案。' };
  if (s.treasury < 6) return { ok: false, msg: '府库不足，弥缝需 6 万两。' };
  s.treasury = Math.max(0, s.treasury - 6);
  c.status = 'pardoned';
  s.minxin = clamp(num(s.minxin) - rnd(2, 4), 0, 100);
  s.huangwei = clamp(num(s.huangwei) - 1, 0, 999);
  jot(E, '「' + c.type + '」一案从宽弥缝，不复深究，士林颇有后言。');
  note(s, '科场案「' + c.type + '」从宽寝议，物议未平。', 'bad');
  return { ok: true };
}

function doReexamine(s, E, payload) {
  const c = openCase(E, payload);
  if (!c) return { ok: false, msg: '无此未结之案。' };
  if (s.treasury < 20) return { ok: false, msg: '府库不足，覆试需 20 万两。' };
  s.treasury = Math.max(0, s.treasury - 20);
  s.vitals.tili = clamp(num(s.vitals.tili) - 6, 0, 999);
  c.status = 'reexamined';
  if (E.exam && E.exam.round === c.round) {
    E.exam.quality = clamp(num(E.exam.quality) + rnd(4, 16), 0, 300);
    E.exam.tainted = false;
  }
  s.huangwei = clamp(num(s.huangwei) + 3, 0, 999);
  jot(E, '诏覆试重录「' + c.type + '」所涉之场，别委官磨勘，疑窦以白。');
  note(s, '覆试重录科场案所涉之场，以示至公。', 'good');
  return { ok: true };
}

function findArch(E, payload) { return E.archives.find(a => a.id === num(payload)) || null; }

function doHonor(s, E, payload) {
  const a = findArch(E, payload);
  if (!a) return { ok: false, msg: '名臣谱中无此录。' };
  if (a.left) return { ok: false, msg: '此公已离任，宜议谥入祀，不复表彰在任之绩。' };
  if (s.treasury < 12) return { ok: false, msg: '府库不足，表彰立传需 12 万两。' };
  s.treasury = Math.max(0, s.treasury - 12);
  a.merit = clamp(num(a.merit) + rnd(8, 14), 0, 999);
  a.honor = num(a.honor) + 1;
  s.huangwei = clamp(num(s.huangwei) + 2, 0, 999);
  s.minxin = clamp(num(s.minxin) + 1, 0, 100);
  jot(E, '为 ' + a.name + ' 立传表彰，录其治绩入谱，功绩增。');
  note(s, '表彰 ' + a.name + ' 之绩，录入名臣谱。', 'good');
  return { ok: true };
}

function doShi(s, E, payload) {
  const a = findArch(E, payload);
  if (!a) return { ok: false, msg: '名臣谱中无此录。' };
  if (a.shi) return { ok: false, msg: '此公已得谥，无庸再议。' };
  if (num(a.merit) < 24) return { ok: false, msg: '功绩未著，未足议谥（需 24 以上，可先表彰积功）。' };
  if (s.treasury < 18) return { ok: false, msg: '府库不足，议谥颁告需 18 万两。' };
  s.treasury = Math.max(0, s.treasury - 18);
  const g = SHI.find(x => num(a.merit) >= x.min) || SHI[SHI.length - 1];
  a.shi = g.name;
  s.huangwei = clamp(num(s.huangwei) + 3, 0, 999);
  s.minxin = clamp(num(s.minxin) + 1, 0, 100);
  jot(E, '追赠 ' + a.name + ' 谥「' + g.name + '」——' + g.note + '。');
  note(s, '赐 ' + a.name + ' 谥「' + g.name + '」。', 'good');
  return { ok: true };
}

function doPeixiang(s, E, payload) {
  const a = findArch(E, payload);
  if (!a) return { ok: false, msg: '名臣谱中无此录。' };
  if (a.peixiang) return { ok: false, msg: '此公已入祀太庙。' };
  if (!a.shi) return { ok: false, msg: '须先赐谥，方议入祀。' };
  if (num(a.merit) < 55) return { ok: false, msg: '功绩未臻，难侑庙庭（需 55 以上）。' };
  if (s.treasury < 30) return { ok: false, msg: '府库不足，入祀典礼需 30 万两。' };
  s.treasury = Math.max(0, s.treasury - 30);
  a.peixiang = true;
  E.hall.push({ id: a.id, name: a.name, shi: a.shi, merit: num(a.merit), month: stamp(s) });
  if (E.hall.length > 12) E.hall.shift();
  s.huangwei = clamp(num(s.huangwei) + 6, 0, 999);
  jot(E, '以 ' + a.name + '（谥 ' + a.shi + '）入祀太庙，岁时祔祭，香火不替，每月稍益皇威。');
  note(s, '诏以 ' + a.name + ' 入祀太庙。', 'good');
  return { ok: true };
}

function doYinbu(s, E, payload) {
  const a = findArch(E, payload);
  if (!a) return { ok: false, msg: '名臣谱中无此录。' };
  if (num(a.yin) >= 2) return { ok: false, msg: '此公荫庇补官已再，不宜数邀。' };
  if (num(a.months) < 3) return { ok: false, msg: '历任未久，未足荫及子弟（需 3 月以上）。' };
  if (!Array.isArray(s.idle)) return { ok: false, msg: '候补名籍阙如，无从荫庇补官。' };
  if (s.treasury < 16) return { ok: false, msg: '府库不足，荫庇补官需 16 万两。' };
  s.treasury = Math.max(0, s.treasury - 16);
  const p = {
    id: newIdleId(E), name: fullName(),
    zhongcheng: clamp(rnd(50, 72), 1, 100),
    yexin: clamp(rnd(10, 34), 1, 100),
    qinglian: clamp(rnd(30, 58), 1, 100),
    zhihui: clamp(rnd(28, 54), 1, 100),
    wuli: clamp(rnd(18, 44), 1, 100)
  };
  while (s.idle.length >= IDLE_MAX) s.idle.shift();
  s.idle.push(p);
  a.yin = num(a.yin) + 1;
  s.minxin = clamp(num(s.minxin) + 1, 0, 100);
  jot(E, '录 ' + a.name + ' 之子弟 ' + p.name + ' 入候补，以酬旧勋。');
  note(s, '荫庇补官 ' + p.name + ' 入候补名籍。');
  return { ok: true };
}

function doPage(E, which, payload) {
  const p = Math.max(0, Math.trunc(num(payload)));
  if (which === 'roll') E.rollPage = p; else E.archPage = p;
  return { ok: true };
}

export function handle(s, action, payload) {
  const E = ensure(s);
  switch (action) {
    case 'open':        return doOpen(s, E);
    case 'assign':      return doAssign(s, E, payload);
    case 'fund':        return doFund(s, E);
    case 'hold':        return doHold(s, E);
    case 'publish':     return doPublish(s, E);
    case 'investigate': return doInvestigate(s, E, payload);
    case 'convict':     return doConvict(s, E, payload);
    case 'pardon':      return doPardon(s, E, payload);
    case 'reexamine':   return doReexamine(s, E, payload);
    case 'honor':       return doHonor(s, E, payload);
    case 'shi':         return doShi(s, E, payload);
    case 'peixiang':    return doPeixiang(s, E, payload);
    case 'yinbu':       return doYinbu(s, E, payload);
    case 'rollpage':    return doPage(E, 'roll', payload);
    case 'archpage':    return doPage(E, 'arch', payload);
    default: return { ok: false, msg: '贡举衙门不承此令。' };
  }
}

/* ---------- 面板 ---------- */
function btn(action, arg, label, ghost) {
  return '<button class="btn small' + (ghost ? ' ghost' : '') +
    '" data-sys="exams|' + action + '|' + esc(arg) + '">' + esc(label) + '</button>';
}

export function panel(s) {
  const E = ensure(s);
  const shu = shuyuan(s);
  const stageName = (STAGES.find(d => d.id === E.stage) || {}).name || '';
  let h = '';

  /* 总览 */
  h += '<div class="sys-block"><div class="sys-title">贡举与名臣谱 · 总览</div>' +
    '<p class="sys-desc">府库 ' + esc(Math.round(num(s.treasury))) + ' 万两 · 书院 ' + esc(shu) +
    ' 级（每级得士品第 +5、科场弊窦 -3%、月有讲学益文学）· 科场专帑 ' + esc(Math.round(num(E.fund))) +
    ' 万（上限 120）· 已历 ' + esc(E.round) + ' 科 · 名臣谱 ' + esc(E.archives.length) +
    ' 录 · 太庙入祀 ' + esc(E.hall.length) + ' 位。</p>';
  const top = [];
  if (E.stage === 'closed') top.push(btn('open', 0, '诏开本科 · 20万'));
  else top.push(btn('fund', 0, '拨帑充场 · 25万'));
  if (E.stage === 'done') top.push(btn('publish', 0, '放榜取士 · 入候补'));
  h += '<div class="sys-actions">' + top.join('') + '</div></div>';

  /* 进行中的考试与考官委派 */
  h += '<div class="sys-block"><div class="sys-title">试事 · 考官委派</div>';
  if (E.stage === 'closed' || !E.exam) {
    h += '<p class="sys-empty">本届未开科。诏开之后依次行乡试、会试、殿试，每级须先委派主考，再行开考。</p>';
  } else {
    const elapsed = E.openMonth >= 0 ? (s.year * 12 + s.month - num(E.openMonth)) : 0;
    h += '<p class="sys-desc">第 ' + esc(E.exam.round) + ' 科 · 现届 ' +
      esc(stageName || (E.stage === 'done' ? '三级试毕' : '—')) + ' · 应试举子 ' +
      esc(Math.round(num(E.exam.candidates))) + ' 人 · 累积品第 ' + esc(Math.round(num(E.exam.quality))) +
      '（三级合）· ' + esc(E.exam.tainted ? '本届蒙科场案之疑' : '场规澄清') +
      ' · 开科已历 ' + esc(elapsed) + ' 月（逾十二月罢科）。</p>';
    if (E.stage === 'done') {
      h += '<p class="sys-empty">三级试毕，可于上方放榜取士，中式者入候补名籍。</p>';
    } else {
      h += '<div class="sys-desc">候选主考（委派其一，典本级试事；清正抑弊、衡鉴益品第）：</div><div class="sys-scroll">';
      if (!E.pool.length) h += '<p class="sys-empty">候选已空，俟下场更拟。</p>';
      E.pool.forEach((p, i) => {
        h += '<div class="sys-row"><span class="sys-row-t">其' + esc(i + 1) + '</span><span>' +
          esc(p.name) + ' · 清正 ' + esc(p.zheng) + ' · 衡鉴 ' + esc(p.jian) + ' · 聘仪 ' + esc(p.fee) +
          ' 万</span>' + btn('assign', i, '委派') + '</div>';
      });
      h += '</div>';
      if (E.assigned) {
        const def = STAGES.find(d => d.id === E.stage);
        h += '<p class="sys-desc">本级主考：' + esc(E.assigned.name) + '（清正 ' + esc(E.assigned.zheng) +
          ' · 衡鉴 ' + esc(E.assigned.jian) + '）。</p><div class="sys-actions">' +
          btn('hold', 0, '举行' + stageName + ' · ' + (def ? def.cost : 0) + '万 / 体力' + (def ? def.tili : 0)) +
          '</div>';
      } else {
        h += '<p class="sys-empty">本级尚未委派主考，请先于候选内择一员。</p>';
      }
    }
  }
  h += '</div>';

  /* 科场案 */
  const openCount = E.cases.filter(c => c.status === 'open').length;
  h += '<div class="sys-block"><div class="sys-title">科场案 · 按验（在审 ' + esc(openCount) + ' 件）</div>' +
    '<p class="sys-desc">开考或有弊窦。按验积实据（2 端以上可严办），亦可覆试、宽宥；逾限不结则成悬案，损民望皇威。</p>' +
    '<div class="sys-scroll">';
  const caseRows = E.cases.slice().reverse().slice(0, 8);
  if (!caseRows.length) h += '<p class="sys-empty">科场清肃，未有案牍。</p>';
  caseRows.forEach(c => {
    const cls = (c.status === 'lapsed' || c.status === 'pardoned') ? 'bad' :
      ((c.status === 'convicted' || c.status === 'reexamined') ? 'good' : '');
    h += '<div class="sys-row ' + cls + '"><span class="sys-row-t">' + esc(CASE_ST[c.status] || c.status) +
      '</span><span>第' + esc(c.round) + '科 · ' + esc(c.stage) + ' · ' + esc(c.type) + '（' + esc(c.desc) +
      '）· 坐 ' + esc(c.culprit) + ' · 实据 ' + esc(num(c.evidence)) + ' · 限 ' + esc(monthsLeft(s, c)) + ' 月</span></div>';
    if (c.status === 'open') {
      h += '<div class="sys-actions" style="margin:2px 0 8px 0">' +
        btn('investigate', c.id, '按验·12万') + btn('convict', c.id, '严办·10万', true) +
        btn('reexamine', c.id, '覆试·20万', true) + btn('pardon', c.id, '宽宥·6万', true) + '</div>';
    }
  });
  h += '</div></div>';

  /* 登科录（长期榜单，分页） */
  const RSIZE = 5;
  const rTotal = Math.max(1, Math.ceil(E.rolls.length / RSIZE));
  const rPage = clamp(Math.trunc(num(E.rollPage)), 0, rTotal - 1);
  const rRows = E.rolls.slice().reverse().slice(rPage * RSIZE, rPage * RSIZE + RSIZE);
  h += '<div class="sys-block"><div class="sys-title">登科录 · 历科榜单</div>' +
    '<p class="sys-desc">每科放榜存档：一甲、取士数、品第、书院级数与主考；曾蒙弊案者品第见抑。</p><div class="sys-scroll">';
  if (!rRows.length) h += '<p class="sys-empty">榜上尚无登科之录。</p>';
  rRows.forEach(r => {
    h += '<div class="sys-row ' + (r.tainted ? 'bad' : 'good') + '"><span class="sys-row-t">' +
      esc(r.era) + esc(r.year) + '年' + esc(r.month) + '月</span><span>第' + esc(r.round) + '科 · 一甲 ' +
      esc(r.ding) + ' · 取士 ' + esc(r.count) + ' 人 · 品第 ' + esc(r.quality) + ' · 书院 ' + esc(r.shu) +
      ' 级 · 主考 ' + esc(r.examiners || '阙') + (r.tainted ? ' · 曾蒙弊案' : ' · 澄清') + '</span></div>';
  });
  h += '</div><div class="sys-actions">' +
    (rPage > 0 ? btn('rollpage', rPage - 1, '上一页', true) : '') +
    '<span class="sys-tag">登科录 ' + (rPage + 1) + ' / ' + rTotal + ' 页 · 共 ' + E.rolls.length + ' 科</span>' +
    (rPage < rTotal - 1 ? btn('rollpage', rPage + 1, '下一页', true) : '') + '</div></div>';

  /* 名臣谱（长期档案，分页） */
  const ASIZE = 6;
  const aTotal = Math.max(1, Math.ceil(E.archives.length / ASIZE));
  const aPage = clamp(Math.trunc(num(E.archPage)), 0, aTotal - 1);
  const aRows = E.archives.slice().reverse().slice(aPage * ASIZE, aPage * ASIZE + ASIZE);
  h += '<div class="sys-block"><div class="sys-title">名臣谱 · 历任职官</div>' +
    '<p class="sys-desc">月结自动录在任诸臣、逐月积功绩；职官更替则旧绩归档。可表彰积功、赐谥、入祀太庙、荫庇补官子弟入候补。</p>' +
    '<div class="sys-scroll">';
  if (!aRows.length) h += '<p class="sys-empty">谱上暂无名录，月结自录在任诸臣。</p>';
  aRows.forEach(a => {
    h += '<div class="sys-row"><span class="sys-row-t">' + esc(a.left ? '离任' : '在任') + '</span><span>' +
      esc(a.name) + ' · ' + esc(a.post) + ' · 历任 ' + esc(num(a.months)) + ' 月 · 功绩 ' + esc(num(a.merit)) +
      ' · 谥 ' + (a.shi ? esc(a.shi) : '未议') + (a.peixiang ? ' · 入祀' : '') +
      (num(a.yin) > 0 ? ' · 荫庇补官' + esc(num(a.yin)) : '') + '</span></div>' +
      '<div class="sys-actions" style="margin:2px 0 8px 0">' +
      btn('honor', a.id, '表彰·12万', true) + btn('shi', a.id, '赐谥·18万', true) +
      btn('peixiang', a.id, '入祀·30万', true) + btn('yinbu', a.id, '荫庇补官·16万', true) + '</div>';
  });
  h += '</div><div class="sys-actions">' +
    (aPage > 0 ? btn('archpage', aPage - 1, '上一页', true) : '') +
    '<span class="sys-tag">名臣谱 ' + (aPage + 1) + ' / ' + aTotal + ' 页 · 共 ' + E.archives.length + ' 录</span>' +
    (aPage < aTotal - 1 ? btn('archpage', aPage + 1, '下一页', true) : '') + '</div></div>';

  /* 太庙入祀与事务簿 */
  h += '<div class="sys-block"><div class="sys-title">太庙入祀 · 事务簿</div><div class="sys-tags">';
  if (!E.hall.length) h += '<span class="sys-tag">庙庭未有名臣入祀。</span>';
  else E.hall.forEach(x => {
    h += '<span class="sys-tag"><b>' + esc(x.name) + '</b> 谥' + esc(x.shi) + ' · 功绩' + esc(x.merit) +
      ' · ' + esc(x.month) + '入</span>';
  });
  h += '</div><div class="sys-scroll" style="margin-top:6px">';
  if (!E.journal.length) h += '<p class="sys-empty">衙门初设，未有事录。</p>';
  E.journal.forEach(j => { h += '<div class="sys-row"><span class="sys-row-t">·</span><span>' + esc(j) + '</span></div>'; });
  h += '</div></div>';

  return h;
}
