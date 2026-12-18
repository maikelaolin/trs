/* 御极录 · 王朝鸿业 · 目标与史评（本仓库原创）
 *
 * 立意：破解养成游戏「每月点同样按钮」的倦怠，给一朝天子一套分阶段、
 *   可追踪、有回响的长期目标。三条鸿业线并行递进，达成即自动钤记发赏、
 *   录入鸿业录；另设「敕令」与「鸿誓」两类主动行为，以短期誓约制造
 *   阶段性的小目标与张力，达成有奖、失约小惩。
 *
 * 契约：与 src/systems/ 下其他模块一致——meta / init / tick / panel / handle。
 * 状态边界：自有状态仅落在 s.sys.goals；对外只改契约允许的既有字段
 *   （treasury / minxin / huangwei / attrs.* / vitals.* / lifespan / log），
 *   其余字段一律只读以作条件判断；不增删 s 顶层键、不碰 s.officials 键集合、
 *   不改 s.countries 元素、不置 s.pending / s.over、不 import 引擎与 UI、
 *   不调用 localStorage、不自行 save（由引擎统一落档）。
 * 面板按钮统一 data-sys="goals|动作|参数"，参数一律为纯数字或短英文 id。
 */
export const meta = {
  id: 'goals',
  name: '王朝鸿业',
  desc: '昭文、定远、熙阜三线鸿业递进考成，御览鸿业录，立鸿誓、颁敕令，月末自动钤功行赏。'
};

/* ---------------- 通用小工具（自撰） ---------------- */
import { stampOf as stamp } from './_stamp.js';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const esc = t => String(t == null ? '' : t)
  .replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const absMonth = s => (num(s.year) * 12) + (num(s.month) || 1);

function note(s, msg, cls) {
  s.log.push({ t: stamp(s), msg: String(msg), cls: cls || '' });
  if (s.log.length > 240) s.log.shift();
}

/* 只读派生：官员清廉均值。仅遍取值，绝不增删 officials 的键或改其字段。 */
function avgQinglian(s) {
  const o = s.officials;
  if (!o || typeof o !== 'object') return 60;
  const keys = Object.keys(o);
  if (!keys.length) return 60;
  let sum = 0;
  keys.forEach(k => { sum += num(o[k] && o[k].qinglian); });
  return Math.round(sum / keys.length);
}

/* ---------------- 度量表：全部只读契约允许的字段 ---------------- */
/* 每项 { get(s), label, unit }，供目标判定、差距计算、誓约进度共用。 */
const METRIC = {
  year:      { get: s => num(s.year),                                  label: '在位',     unit: '载' },
  wenxue:    { get: s => num(s.attrs && s.attrs.wenxue),              label: '文学',     unit: '' },
  wuyi:      { get: s => num(s.attrs && s.attrs.wuyi),                label: '武艺',     unit: '' },
  caiyi:     { get: s => num(s.attrs && s.attrs.caiyi),               label: '才艺',     unit: '' },
  daode:     { get: s => num(s.attrs && s.attrs.daode),               label: '德行',     unit: '' },
  tineng:    { get: s => num(s.attrs && s.attrs.tineng),              label: '体能',     unit: '' },
  minxin:    { get: s => num(s.minxin),                                label: '民心',     unit: '' },
  huangwei:  { get: s => num(s.huangwei),                              label: '皇威',     unit: '' },
  treasury:  { get: s => num(s.treasury),                              label: '府库',     unit: '万两' },
  qinglian:  { get: avgQinglian,                                        label: '清廉均值', unit: '' },
  shuyuan:   { get: s => num(s.buildings && s.buildings.shuyuan),      label: '书院',     unit: '级' },
  jiaochang: { get: s => num(s.buildings && s.buildings.jiaochang),    label: '演武场',   unit: '级' },
  jishi:     { get: s => num(s.buildings && s.buildings.jishi),        label: '商市',     unit: '级' },
  simiao:    { get: s => num(s.buildings && s.buildings.simiao),       label: '寺观',     unit: '级' },
  tiejiang:  { get: s => num(s.buildings && s.buildings.tiejiang),     label: '冶坊',     unit: '级' },
  won:       { get: s => (s.countries || []).filter(c => c && c.done).length, label: '平定邦数', unit: '邦' },
  soldiers:  { get: s => num(s.army && s.army.soldiers),               label: '京营兵额', unit: '营' },
  training:  { get: s => num(s.army && s.army.training),               label: '操练',     unit: '' },
  idle:      { get: s => (s.idle || []).length,                        label: '候补',     unit: '人' },
  children:  { get: s => (s.children || []).length,                    label: '皇嗣',     unit: '人' },
  harem:     { get: s => (s.harem || []).length,                        label: '掖庭',     unit: '人' }
};

/* ---------------- 奖励字段映射与结算 ---------------- */
/* 仅允许写到契约许可的字段；国库永不为负，余项各自 clamp。 */
const RK = {
  treasury: { label: '府库', unit: '万两' }, minxin: { label: '民心', unit: '' },
  huangwei: { label: '皇威', unit: '' }, wenxue: { label: '文学', unit: '' },
  wuyi: { label: '武艺', unit: '' }, caiyi: { label: '才艺', unit: '' },
  daode: { label: '德行', unit: '' }, tineng: { label: '体能', unit: '' },
  tili: { label: '精力', unit: '' }, jiankang: { label: '康健', unit: '' },
  kuaile: { label: '欢豫', unit: '' }, lifespan: { label: '寿纪', unit: '载' }
};
function fmtReward(d) {
  if (!d) return '无';
  const parts = Object.keys(d).filter(k => has(RK, k)).map(k => {
    const v = num(d[k]);
    return RK[k].label + (v >= 0 ? ' +' : ' ') + v + RK[k].unit;
  });
  return parts.length ? parts.join(' · ') : '无';
}
function applyDelta(s, d) {
  if (!d) return;
  Object.keys(d).forEach(k => {
    const v = num(d[k]);
    if (!has(RK, k) || !v) return;
    if (k === 'treasury') { s.treasury = Math.max(0, num(s.treasury) + v); return; }
    if (k === 'minxin') { s.minxin = clamp(num(s.minxin) + v, 0, 100); return; }
    if (k === 'huangwei') { s.huangwei = clamp(num(s.huangwei) + v, 0, 999); return; }
    if (k === 'lifespan') { s.lifespan = clamp(num(s.lifespan) + v, 1, 200); return; }
    if (k === 'tili' || k === 'jiankang' || k === 'kuaile') {
      if (!s.vitals) return;
      s.vitals[k] = clamp(num(s.vitals[k]) + v, 0, k === 'tili' ? 999 : 100);
      return;
    }
    /* wenxue / wuyi / caiyi / daode / tineng */
    if (s.attrs && typeof s.attrs === 'object') {
      s.attrs[k] = clamp(num(s.attrs[k]) + v, 0, 1000);
    }
  });
}

/* ---------------- 三条鸿业线（名号、铭言、目标、赏格皆本作自撰） ---------------- */
/* 目标 req 为若干 { k: 度量键, need: 阈值 }，全部满足方为达成；
 * 每条线严格按顺序递进：只考成当前第一个未竟之目标，避免跳阶刷赏。 */
const LINES = [
  {
    id: 'wen', name: '昭文鸿业', motto: '敷文德以润鸿业，彬彬乎郁郁哉。',
    goals: [
      { n: 0,  id: 'w1', name: '肇开经幄', desc: '君上稍通文墨，诏开经筵，日与讲官论议。',
        req: [{ k: 'wenxue', need: 60 }], reward: { wenxue: 6, treasury: 40, huangwei: 2 } },
      { n: 1,  id: 'w2', name: '书院初立', desc: '创书院以养士，兼修才艺，文风始萌。',
        req: [{ k: 'shuyuan', need: 1 }, { k: 'caiyi', need: 80 }], reward: { caiyi: 8, wenxue: 6, minxin: 2 } },
      { n: 2,  id: 'w3', name: '澄清吏治', desc: '考核百官，弊绝风清，德行闻于朝野。',
        req: [{ k: 'qinglian', need: 72 }, { k: 'daode', need: 120 }], reward: { huangwei: 8, treasury: 80, minxin: 2 } },
      { n: 3,  id: 'w4', name: '文风蔚然', desc: '书院宏启，储材盈廷，篇章之盛甲于一时。',
        req: [{ k: 'wenxue', need: 240 }, { k: 'shuyuan', need: 3 }, { k: 'idle', need: 12 }],
        reward: { wenxue: 20, caiyi: 14, huangwei: 10 } },
      { n: 4,  id: 'w5', name: '典籍大备', desc: '裒辑群书、藏之秘阁，历岁而后成。',
        req: [{ k: 'wenxue', need: 420 }, { k: 'caiyi', need: 300 }, { k: 'year', need: 8 }],
        reward: { lifespan: 1, huangwei: 18, daode: 20 } },
      { n: 5,  id: 'w6', name: '昭文极轨', desc: '文治臻于极轨，朝无秕政，野有弦歌。',
        req: [{ k: 'wenxue', need: 650 }, { k: 'qinglian', need: 85 }, { k: 'huangwei', need: 320 }],
        reward: { lifespan: 2, huangwei: 30, minxin: 6, treasury: 300 } }
    ]
  },
  {
    id: 'wu', name: '定远鸿业', motto: '櫜弓戢戈而四夷宾，赫赫乎武功也。',
    goals: [
      { n: 6,  id: 'u1', name: '简阅京营', desc: '亲校卒伍、习劳强身，京营始有生气。',
        req: [{ k: 'tineng', need: 70 }, { k: 'training', need: 15 }], reward: { tineng: 8, treasury: 40, wuyi: 6 } },
      { n: 7,  id: 'u2', name: '首定一邦', desc: '王师初出，平定一邦，边尘为之稍息。',
        req: [{ k: 'won', need: 1 }, { k: 'wuyi', need: 90 }], reward: { huangwei: 8, treasury: 120, wuyi: 8 } },
      { n: 8,  id: 'u3', name: '演武铸兵', desc: '演武场与冶坊并兴，甲仗精利，兵额日增。',
        req: [{ k: 'jiaochang', need: 2 }, { k: 'tiejiang', need: 1 }, { k: 'soldiers', need: 30 }],
        reward: { wuyi: 12, tineng: 10, treasury: 100 } },
      { n: 9,  id: 'u4', name: '三边告靖', desc: '连却数邦，武略远播，朝廷之威震于绝域。',
        req: [{ k: 'won', need: 3 }, { k: 'wuyi', need: 220 }, { k: 'huangwei', need: 160 }],
        reward: { huangwei: 16, wuyi: 18, lifespan: 1 } },
      { n: 10, id: 'u5', name: '塞北勒石', desc: '大军深入，勒石纪功，府库因之殷实。',
        req: [{ k: 'won', need: 4 }, { k: 'soldiers', need: 80 }, { k: 'tineng', need: 320 }],
        reward: { treasury: 260, huangwei: 22, tineng: 24 } },
      { n: 11, id: 'u6', name: '混一寰宇', desc: '诸邦悉平，四海为一，武功之盛旷古罕俦。',
        req: [{ k: 'won', need: 5 }, { k: 'wuyi', need: 500 }, { k: 'huangwei', need: 340 }],
        reward: { lifespan: 2, huangwei: 40, minxin: 8, treasury: 400 } }
    ]
  },
  {
    id: 'min', name: '熙阜鸿业', motto: '与民休息、仓廪皆实，熙熙乎阜成之世。',
    goals: [
      { n: 12, id: 'm1', name: '轻徭薄赋', desc: '省繇薄敛，闾阎稍苏，府库亦有余蓄。',
        req: [{ k: 'minxin', need: 66 }, { k: 'treasury', need: 1000 }], reward: { minxin: 3, treasury: 60, kuaile: 4 } },
      { n: 13, id: 'm2', name: '商市初兴', desc: '商市既辟，百货流通，民皆乐业。',
        req: [{ k: 'jishi', need: 1 }, { k: 'minxin', need: 72 }], reward: { treasury: 120, minxin: 3, jiankang: 4 } },
      { n: 14, id: 'm3', name: '仓廪渐实', desc: '寺观安神、宗嗣有继，积贮足以备荒。',
        req: [{ k: 'treasury', need: 2200 }, { k: 'simiao', need: 2 }, { k: 'children', need: 2 }],
        reward: { minxin: 5, treasury: 180, lifespan: 1 } },
      { n: 15, id: 'm4', name: '户口滋蕃', desc: '皇嗣绕膝、掖庭充盈、贤路大开，生齿日繁。',
        req: [{ k: 'children', need: 4 }, { k: 'harem', need: 3 }, { k: 'idle', need: 16 }, { k: 'minxin', need: 80 }],
        reward: { minxin: 6, kuaile: 10, treasury: 200 } },
      { n: 16, id: 'm5', name: '海内小康', desc: '历岁经营，商市栉比，民心大安，比户可封。',
        req: [{ k: 'minxin', need: 88 }, { k: 'treasury', need: 5000 }, { k: 'jishi', need: 4 }, { k: 'year', need: 9 }],
        reward: { lifespan: 2, minxin: 8, huangwei: 20, treasury: 300 } },
      { n: 17, id: 'm6', name: '熙皞极世', desc: '民无愁叹、吏皆廉平，熙皞之治书不胜书。',
        req: [{ k: 'minxin', need: 96 }, { k: 'huangwei', need: 300 }, { k: 'qinglian', need: 82 }, { k: 'treasury', need: 9000 }],
        reward: { lifespan: 3, minxin: 10, huangwei: 36, treasury: 500 } }
    ]
  }
];
const GOALS = LINES.reduce((a, l) => a.concat(l.goals), []);
const lineById = id => LINES.find(l => l.id === id) || LINES[0];

/* ---------------- 誓格与敕令（主动行为，状态自有） ---------------- */
const VOW_TYPES = [
  { id: 'quanmin', name: '三月劝课', k: 'minxin', delta: 4, months: 3,
    reward: { minxin: 3, treasury: 80, huangwei: 4 }, penalty: { treasury: -30, minxin: -2 } },
  { id: 'lixue', name: '三月力学', k: 'wenxue', delta: 24, months: 3,
    reward: { wenxue: 12, huangwei: 4, caiyi: 6 }, penalty: { treasury: -30, kuaile: -3 } },
  { id: 'qiangbing', name: '三月强兵', k: 'wuyi', delta: 24, months: 3,
    reward: { wuyi: 12, tineng: 8, treasury: 60 }, penalty: { treasury: -30, huangwei: -3 } },
  { id: 'fucai', name: '三月阜财', k: 'treasury', delta: 500, months: 3,
    reward: { treasury: 160, huangwei: 4 }, penalty: { minxin: -2, treasury: -20 } },
  { id: 'dingbang', name: '一岁定邦', k: 'won', delta: 1, months: 6,
    reward: { huangwei: 12, treasury: 200, wuyi: 10 }, penalty: { huangwei: -4, treasury: -40 } }
];
const EDICTS = {
  nong: { name: '劝农桑', desc: '遣使督耕，赈贷贫户。', cost: 20, gain: { minxin: 2, kuaile: 2 } },
  xue:  { name: '崇儒术', desc: '幸学释奠，赐诸生帛。', cost: 20, gain: { wenxue: 4, caiyi: 2 } },
  wu:   { name: '阅武备', desc: '亲校京营，赏赉勇士。', cost: 20, gain: { wuyi: 4, tineng: 3 } },
  li:   { name: '饬纲纪', desc: '申明法禁，朝仪肃然。', cost: 20, gain: { huangwei: 3, daode: 2 } }
};

/* ---------------- 考语（本朝考绩评级，自撰） ---------------- */
const GRADES = [
  { min: 200, name: '巍巍帝业', note: '三鸿业并竟，史册罕俦。' },
  { min: 150, name: '海内殷阜', note: '仓廪实而文教兴，武功亦振。' },
  { min: 105, name: '文恬武熙', note: '纲纪粲然，边尘不惊。' },
  { min: 65,  name: '纲纪粗张', note: '规模已具，犹待润色。' },
  { min: 30,  name: '肇基有绪', note: '鸿业初开，来日方长。' },
  { min: 0,   name: '草创未遑', note: '在位日浅，诸务方兴。' }
];
const gradeOf = sc => GRADES.find(g => sc >= g.min) || GRADES[GRADES.length - 1];

const PAGE_SIZE = 6;
const MAX_PER_MONTH = 3;   /* 每月最多钤记的新达成目标，防止异常状态刷赏 */
const MAX_RECORD = 60;

/* ---------------- 目标判定与进度 ---------------- */
function goalDone(s, goal) {
  return goal.req.every(r => METRIC[r.k].get(s) >= r.need);
}
function goalProgress(s, goal) {
  if (!goal.req.length) return 1;
  let sum = 0;
  goal.req.forEach(r => {
    const need = r.need > 0 ? r.need : 1;
    sum += clamp(METRIC[r.k].get(s) / need, 0, 1);
  });
  return sum / goal.req.length;
}
function currentGoal(g, line) {
  return line.goals.find(gl => !g.claimed[gl.n]) || null;
}
function doneOfLine(g, line) {
  return line.goals.filter(gl => g.claimed[gl.n]).length;
}
function doneTotal(g) {
  return GOALS.filter(gl => g.claimed[gl.n]).length;
}
function gapText(s, goal) {
  const parts = [];
  goal.req.forEach(r => {
    const m = METRIC[r.k];
    const diff = Math.max(0, Math.ceil(r.need - m.get(s)));
    if (diff > 0) parts.push(m.label + '还差 ' + diff + m.unit);
  });
  return parts.length ? parts.join('、') : '诸务已备，静候月结钤记';
}
/* 三线中完成度最高的「当前目标」= 最近可达目标 */
function nearestGoal(s, g) {
  let best = null;
  LINES.forEach(line => {
    const gl = currentGoal(g, line);
    if (!gl) return;
    const p = goalProgress(s, gl);
    if (!best || p > best.p) best = { line, goal: gl, p };
  });
  return best;
}
function scoreOf(s, g) {
  let partial = 0;
  LINES.forEach(line => {
    const gl = currentGoal(g, line);
    if (gl) partial += goalProgress(s, gl);
  });
  return clamp(Math.round(doneTotal(g) * 10 + partial * 6 + Math.min(g.oath.kept, 6) * 4), 0, 260);
}

/* ---------------- 生命周期 ---------------- */
export function init(s) {
  s.sys = s.sys || {};
  s.sys.goals = {
    lastMonth: -1,        /* 月结去重守卫 */
    claimed: {},          /* 目标全局序号 -> true，已钤记者 */
    record: [],           /* 鸿业录：{ t, kind, text, cls } */
    tab: 'wen',           /* 当前鸿业线页签 */
    page: 0,              /* 鸿业录页码 */
    focus: -1,            /* 聚焦查看的目标全局序号，-1 为无 */
    showReview: false,    /* 是否展阅史评细则 */
    markMonth: -1,        /* 御览 / 钤印的月度冷却 */
    edictMonth: -1,       /* 敕令的月度冷却（每月一道） */
    oath: { active: null, kept: 0, broken: 0, taken: 0 },
    archived: false,      /* 驾崩后史评是否已归档 */
    finalReview: null     /* 最终定评快照 */
  };
}

/* 兼容旧存档：缺则 init，并对可能缺失的新字段逐项补齐 */
function ensure(s) {
  s.sys = s.sys || {};
  if (!s.sys.goals) init(s);
  const g = s.sys.goals;
  if (!g.claimed || typeof g.claimed !== 'object') g.claimed = {};
  if (!Array.isArray(g.record)) g.record = [];
  if (typeof g.lastMonth !== 'number') g.lastMonth = -1;
  if (typeof g.tab !== 'string') g.tab = 'wen';
  if (typeof g.page !== 'number') g.page = 0;
  if (typeof g.focus !== 'number') g.focus = -1;
  if (typeof g.showReview !== 'boolean') g.showReview = false;
  if (typeof g.markMonth !== 'number') g.markMonth = -1;
  if (typeof g.edictMonth !== 'number') g.edictMonth = -1;
  if (typeof g.archived !== 'boolean') g.archived = false;
  if (g.finalReview === undefined) g.finalReview = null;
  if (!g.oath || typeof g.oath !== 'object') g.oath = { active: null, kept: 0, broken: 0, taken: 0 };
  if (g.oath.active === undefined) g.oath.active = null;
  if (typeof g.oath.kept !== 'number') g.oath.kept = 0;
  if (typeof g.oath.broken !== 'number') g.oath.broken = 0;
  if (typeof g.oath.taken !== 'number') g.oath.taken = 0;
  return g;
}

function recordUnshift(g, entry) {
  g.record.unshift(entry);
  if (g.record.length > MAX_RECORD) g.record.pop();
}

/* 目标考成：每月只考成各线当前第一个未竟目标，且至多 MAX_PER_MONTH 个 */
function checkGoals(s, g) {
  let budget = MAX_PER_MONTH;
  for (let i = 0; i < LINES.length && budget > 0; i++) {
    const line = LINES[i];
    const gl = currentGoal(g, line);
    if (!gl || !goalDone(s, gl)) continue;
    g.claimed[gl.n] = true;
    applyDelta(s, gl.reward);
    const text = '鸿业钤记 · 『' + line.name + '』' + gl.name + ' 告成，' + fmtReward(gl.reward) + '。';
    recordUnshift(g, { t: stamp(s), kind: 'goal', text, cls: 'good' });
    note(s, '【鸿业】' + line.name + '·' + gl.name + ' 告成，' + fmtReward(gl.reward) + '。', 'good');
    budget--;
  }
}

/* 誓约结算：达标即克成（不必待到期），否则到期失约施小惩 */
function settleOath(s, g, cur) {
  const o = g.oath;
  const v = o.active;
  if (!v) return;
  if (!has(METRIC, v.k)) { o.active = null; return; }
  const gained = METRIC[v.k].get(s) - num(v.base);
  if (gained >= num(v.delta)) {
    applyDelta(s, v.reward);
    o.kept++;
    const text = '鸿誓克成 · 『' + v.name + '』践期，' + fmtReward(v.reward) + '。';
    recordUnshift(g, { t: stamp(s), kind: 'oath', text, cls: 'good' });
    note(s, '【鸿誓】' + v.name + ' 克成，' + fmtReward(v.reward) + '。', 'good');
    o.active = null;
  } else if (cur >= num(v.due)) {
    applyDelta(s, v.penalty);
    o.broken++;
    const text = '鸿誓失期 · 『' + v.name + '』未竟，' + fmtReward(v.penalty) + '。';
    recordUnshift(g, { t: stamp(s), kind: 'oath', text, cls: 'bad' });
    note(s, '【鸿誓】' + v.name + ' 失期，' + fmtReward(v.penalty) + '。', 'bad');
    o.active = null;
  }
}

/* 史评归档：仅在 s.over 时调用，一次为准；不做任何随机、发赏或失约惩罚 */
function archive(s, g) {
  if (g.archived) return;
  g.archived = true;
  const sc = scoreOf(s, g);
  const grade = gradeOf(sc);
  const over = s.over || {};
  const text = '本朝鸿业定评：' + grade.name + '（考绩 ' + sc + ' 分），鸿业竟 ' + doneTotal(g) +
    '/' + GOALS.length + '，史谥「' + (over.title || '未拟') + '」。';
  recordUnshift(g, { t: stamp(s), kind: 'archive', text, cls: 'good' });
  note(s, '【鸿业·定评】' + text, 'important');
  g.finalReview = {
    score: sc, grade: grade.name, note: grade.note, done: doneTotal(g), total: GOALS.length,
    kept: g.oath.kept, broken: g.oath.broken,
    title: over.title || '', desc: over.desc || ''
  };
  if (g.oath.active) {
    const v = g.oath.active;
    recordUnshift(g, {
      t: stamp(s), kind: 'oath',
      text: '龙驭上宾，在誓之约『' + (v.name || '鸿誓') + '』中辍，不入考成。', cls: ''
    });
    g.oath.active = null;
  }
}

export function tick(s) {
  const g = ensure(s);
  const cur = s.year * 12 + s.month;
  /* 驾崩：只做史评归档，不检测目标、不结算誓约、不发赏、不施罚 */
  if (s.over) { archive(s, g); return; }
  if (g.lastMonth === cur) return;
  g.lastMonth = cur;
  settleOath(s, g, cur);
  checkGoals(s, g);
}

/* ---------------- 面板 ---------------- */
function btn(action, arg, label, ghost) {
  return '<button class="btn small' + (ghost ? ' ghost' : '') + '" data-sys="goals|' +
    action + '|' + arg + '">' + esc(label) + '</button>';
}
function progressBar(p) {
  const filled = clamp(Math.round(p * 10), 0, 10);
  return '▰'.repeat(filled) + '▱'.repeat(10 - filled);
}

export function panel(s) {
  const g = ensure(s);
  const sc = scoreOf(s, g);
  const grade = gradeOf(sc);
  const near = nearestGoal(s, g);
  let h = '';

  /* —— 顶部：本朝考绩总览卡（打开面板第一眼所见） —— */
  h += '<div class="sys-block"><div class="sys-title">本朝考绩</div>';
  h += '<p class="sys-desc">评绩 <b>' + sc + '</b> 分 · 考语「<b>' + esc(grade.name) + '</b>」——' +
    esc(grade.note) + '　鸿业共竟 <b>' + doneTotal(g) + ' / ' + GOALS.length + '</b>。' +
    '每月自动钤功行赏，无须亲领。</p>';
  h += '<div class="sys-scroll">';
  LINES.forEach(line => {
    const d = doneOfLine(g, line);
    const gl = currentGoal(g, line);
    const p = gl ? goalProgress(s, gl) : 1;
    const nextTxt = gl ? ('现攻「' + esc(gl.name) + '」 ' + Math.round(p * 100) + '%') : '一线的目标已竟全功';
    h += '<div class="sys-row"><span class="sys-row-t">' + esc(line.name) + '</span><span>' +
      progressBar(d / line.goals.length) + ' 已竟 ' + d + '/' + line.goals.length + ' · ' + nextTxt + '</span></div>';
  });
  if (near) {
    h += '<div class="sys-row good"><span class="sys-row-t">最近可达</span><span>『' +
      esc(near.line.name) + '』' + esc(near.goal.name) + '：' + esc(gapText(s, near.goal)) + '</span></div>';
  } else {
    h += '<div class="sys-row good"><span class="sys-row-t">最近可达</span><span>三鸿业并竟，史册当书。</span></div>';
  }
  const nextLines = LINES.map(line => {
    const gl = currentGoal(g, line);
    return esc(line.name) + (gl ? '→' + esc(gl.name) : '→已竟');
  }).join('　');
  h += '<div class="sys-row"><span class="sys-row-t">下阶段</span><span>' + nextLines + '</span></div>';
  h += '</div>';
  h += '<div class="sys-actions">' +
    btn('review', 0, g.showReview ? '收起史评' : '展阅史评', true) +
    btn('seal', 0, '钤印考绩') +
    btn('reset', 0, '复位总览', true) + '</div>';
  if (g.showReview) {
    h += '<p class="sys-desc">史评细则：评绩由「已竟目标 × 10 + 三线现攻进度 + 履约鸿誓」合成；' +
      '每线须依次递进，前一目标未钤记，后一目标暂不考成。' +
      (g.finalReview
        ? '　本朝已定评：' + esc(g.finalReview.grade) + '，' + sc + ' 分，谥「' + esc(g.finalReview.title) + '」。'
        : '　龙驭上宾之后，另录定评于此。') + '</p>';
    h += '<div class="sys-tags">' + GRADES.map(x =>
      '<span class="sys-tag"><b>' + esc(x.name) + '</b> ' + esc(x.note) + '</span>').join('') + '</div>';
  }
  h += '</div>';

  /* —— 鸿业线页签与目标列表 —— */
  const line = lineById(g.tab);
  h += '<div class="sys-block"><div class="sys-title">王朝鸿业 · 三途并进</div>';
  h += '<div class="sys-actions">' + LINES.map(l =>
    btn('tab', l.id, l.name, l.id !== g.tab)).join('') + '</div>';
  h += '<p class="sys-desc">『' + esc(line.name) + '』' + esc(line.motto) + '（已竟 ' +
    doneOfLine(g, line) + ' / ' + line.goals.length + '）</p>';
  h += '<div class="sys-scroll">';
  line.goals.forEach(gl => {
    const claimed = !!g.claimed[gl.n];
    const p = claimed ? 1 : goalProgress(s, gl);
    const state = claimed ? '已钤记' : (gl === currentGoal(g, line) ? '考成中' : '待前阶');
    h += '<div class="sys-row ' + (claimed ? 'good' : '') + '">' +
      '<span class="sys-row-t">' + esc(gl.id.toUpperCase()) + ' · ' + state + '</span>' +
      '<span><b>' + esc(gl.name) + '</b>　' + esc(gl.desc) + '<br>' +
      '<span class="sys-row-t">' + progressBar(p) + '　' +
      esc(claimed ? '赏已领：' + fmtReward(gl.reward) : gapText(s, gl)) + '</span>　' +
      btn('focus', gl.n, '御览详情', true) + '</span></div>';
  });
  h += '</div></div>';

  /* 目标详情卡 */
  const fg = g.focus >= 0 ? GOALS.find(x => x.n === g.focus) : null;
  if (fg) {
    h += '<div class="sys-block"><div class="sys-title">目标详览 · ' + esc(fg.name) + '</div>';
    h += '<p class="sys-desc">' + esc(fg.desc) + '</p><div class="sys-scroll">';
    fg.req.forEach(r => {
      const m = METRIC[r.k];
      h += '<div class="sys-row"><span class="sys-row-t">' + esc(m.label) + '</span><span>现 ' +
        Math.round(m.get(s)) + m.unit + ' / 需 ' + r.need + m.unit + '</span></div>';
    });
    h += '<div class="sys-row good"><span class="sys-row-t">赏格</span><span>' +
      esc(fmtReward(fg.reward)) + '</span></div></div>';
    h += '<div class="sys-actions">' + btn('unfocus', 0, '收起详情', true) + '</div></div>';
  }

  /* —— 敕令与鸿誓 —— */
  h += '<div class="sys-block"><div class="sys-title">敕令 · 鸿誓</div>';
  const v = g.oath.active;
  if (v) {
    const m = METRIC[v.k] || { label: '进度', unit: '', get: () => 0 };
    const nowGain = Math.max(0, Math.round(m.get(s) - num(v.base)));
    h += '<p class="sys-desc">在誓之约『<b>' + esc(v.name) + '</b>』：' + esc(m.label) +
      '须进 ' + num(v.delta) + m.unit + '，今已进 <b>' + nowGain + m.unit + '</b>，' +
      '期至第 ' + num(v.due) + ' 月（宽期 ' + num(v.ext) + '/2 次）。' +
      '克成赏 ' + esc(fmtReward(v.reward)) + '；失期惩 ' + esc(fmtReward(v.penalty)) + '。</p>';
    h += '<div class="sys-actions">' +
      btn('extend', 0, '乞宽期一月·30万') +
      btn('renounce', 0, '自请解誓', true) + '</div>';
  } else {
    h += '<p class="sys-desc">朝中无在誓之约。立一短期鸿誓，践期有赏、失约小惩；' +
      '累计立誓 ' + g.oath.taken + '、克成 ' + g.oath.kept + '、失期 ' + g.oath.broken + '。</p>';
    h += '<div class="sys-actions">' + VOW_TYPES.map((t, i) =>
      btn('vow', i, '立誓·' + t.name)).join('') + '</div>';
  }
  h += '<p class="sys-desc">常设敕令（每自然月可颁一道，各耗帑 ' + EDICTS.nong.cost + ' 万两）：</p>';
  h += '<div class="sys-actions">' + Object.keys(EDICTS).map(k =>
    btn('edict', k, EDICTS[k].name + '·' + EDICTS[k].cost + '万')).join('') + '</div>';
  h += '<p class="sys-desc">' + Object.keys(EDICTS).map(k =>
    '<b>' + esc(EDICTS[k].name) + '</b>：' + esc(EDICTS[k].desc) + '（' + esc(fmtReward(EDICTS[k].gain)) + '）').join('　') + '</p>';
  h += '</div>';

  /* —— 鸿业录（可翻页、可御览追录） —— */
  const totalPages = Math.max(1, Math.ceil(g.record.length / PAGE_SIZE));
  const page = clamp(g.page, 0, totalPages - 1);
  const rows = g.record.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);
  h += '<div class="sys-block"><div class="sys-title">鸿业录</div>';
  h += '<p class="sys-desc">凡钤记、鸿誓、定评、御览皆录于此，共 ' + g.record.length +
    ' 条 · 第 ' + (page + 1) + ' / ' + totalPages + ' 页。</p>';
  h += '<div class="sys-scroll">';
  if (!rows.length) h += '<p class="sys-empty">鸿业录尚虚，待首功告成。</p>';
  else rows.forEach(r => {
    h += '<div class="sys-row ' + (r.cls || '') + '"><span class="sys-row-t">' +
      esc(r.t) + '</span><span>' + esc(r.text) + '</span></div>';
  });
  h += '</div><div class="sys-actions">' +
    btn('first', 0, '卷首') + btn('prev', 0, '上一页') +
    btn('next', 0, '下一页') + btn('last', 0, '卷末') +
    btn('browse', 0, '御览鸿业·追录', true) + '</div></div>';

  return h;
}

/* ---------------- 指令 ---------------- */
export function handle(s, action, payload) {
  const g = ensure(s);
  const cur = absMonth(s);
  const totalPages = Math.max(1, Math.ceil(g.record.length / PAGE_SIZE));

  switch (action) {
    /* —— 浏览 / 翻页 —— */
    case 'tab': {
      const id = String(payload == null ? '' : payload);
      if (!LINES.some(l => l.id === id)) return { ok: false, msg: '并无此鸿业线。' };
      g.tab = id; g.focus = -1;
      return { ok: true };
    }
    case 'focus': {
      const n = num(payload);
      if (!GOALS.some(x => x.n === n)) return { ok: false, msg: '并无此目标。' };
      g.focus = n;
      return { ok: true };
    }
    case 'unfocus': g.focus = -1; return { ok: true };
    case 'prev': g.page = clamp(g.page - 1, 0, totalPages - 1); return { ok: true };
    case 'next': g.page = clamp(g.page + 1, 0, totalPages - 1); return { ok: true };
    case 'first': g.page = 0; return { ok: true };
    case 'last': g.page = totalPages - 1; return { ok: true };
    case 'reset':
      g.tab = 'wen'; g.page = 0; g.focus = -1; g.showReview = false;
      return { ok: true };
    case 'review': g.showReview = !g.showReview; return { ok: true };
    case 'browse': {
      if (g.markMonth === cur) return { ok: false, msg: '本月已御览，下月再录。' };
      g.markMonth = cur;
      const sc = scoreOf(s, g);
      const text = '御览鸿业：评绩 ' + sc + ' 分、考语「' + gradeOf(sc).name + '」，鸿业竟 ' +
        doneTotal(g) + '/' + GOALS.length + '，践誓 ' + g.oath.kept + '、失期 ' + g.oath.broken + '。';
      recordUnshift(g, { t: stamp(s), kind: 'browse', text, cls: '' });
      note(s, '【鸿业·御览】' + text);
      g.page = 0;
      return { ok: true };
    }
    case 'seal': {
      if (g.markMonth === cur) return { ok: false, msg: '本月已钤印，下月再录。' };
      g.markMonth = cur;
      const sc = scoreOf(s, g);
      const text = '钤印当朝考绩：' + gradeOf(sc).name + '，' + sc + ' 分，鸿业竟 ' +
        doneTotal(g) + '/' + GOALS.length + '。';
      recordUnshift(g, { t: stamp(s), kind: 'seal', text, cls: '' });
      note(s, '【鸿业·钤印】' + text);
      g.page = 0;
      return { ok: true };
    }

    /* —— 鸿誓 —— */
    case 'vow': {
      if (g.oath.active) return { ok: false, msg: '已有在誓之约，须先克成或解誓。' };
      const i = num(payload);
      const t = VOW_TYPES[i];
      if (!t || !has(METRIC, t.k)) return { ok: false, msg: '并无此誓格。' };
      g.oath.active = {
        id: t.id, name: t.name, k: t.k, delta: t.delta,
        base: METRIC[t.k].get(s), due: cur + t.months,
        reward: t.reward, penalty: t.penalty, ext: 0
      };
      g.oath.taken++;
      const text = '立鸿誓『' + t.name + '』：期 ' + t.months + ' 月，' + METRIC[t.k].label +
        '须进 ' + t.delta + METRIC[t.k].unit + '。';
      note(s, '【鸿誓】' + text, 'important');
      recordUnshift(g, { t: stamp(s), kind: 'oath', text, cls: '' });
      return { ok: true };
    }
    case 'extend': {
      const v = g.oath.active;
      if (!v) return { ok: false, msg: '当前并无在誓之约。' };
      if (num(v.ext) >= 2) return { ok: false, msg: '此誓已两度宽期，不可再请。' };
      if (num(s.treasury) < 30) return { ok: false, msg: '府库不足，宽期需 30 万两。' };
      s.treasury = Math.max(0, num(s.treasury) - 30);
      v.due = num(v.due) + 1;
      v.ext = num(v.ext) + 1;
      note(s, '【鸿誓】' + v.name + ' 乞宽期一月，展至第 ' + v.due + ' 月。');
      return { ok: true };
    }
    case 'renounce': {
      const v = g.oath.active;
      if (!v) return { ok: false, msg: '当前并无在誓之约。' };
      applyDelta(s, { treasury: -20, huangwei: -1 });
      const text = '自请解誓『' + v.name + '』，纳锾 20 万两，皇威微损，不入考成。';
      recordUnshift(g, { t: stamp(s), kind: 'oath', text, cls: 'bad' });
      note(s, '【鸿誓】' + text, 'bad');
      g.oath.active = null;
      return { ok: true };
    }

    /* —— 常设敕令 —— */
    case 'edict': {
      if (g.edictMonth === cur) return { ok: false, msg: '本月已颁敕令，下月再议。' };
      const key = String(payload == null ? '' : payload);
      if (!has(EDICTS, key)) return { ok: false, msg: '并无此敕令。' };
      const e = EDICTS[key];
      if (num(s.treasury) < e.cost) return { ok: false, msg: '府库不足，颁敕需 ' + e.cost + ' 万两。' };
      s.treasury = Math.max(0, num(s.treasury) - e.cost);
      applyDelta(s, e.gain);
      g.edictMonth = cur;
      const text = '颁《' + e.name + '》：' + e.desc + '（' + fmtReward(e.gain) + '）。';
      recordUnshift(g, { t: stamp(s), kind: 'edict', text, cls: '' });
      note(s, '【敕令】' + text);
      return { ok: true };
    }

    default: return { ok: false, msg: '鸿业衙门不承此令。' };
  }
}
