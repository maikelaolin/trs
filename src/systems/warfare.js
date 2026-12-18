/* 御极录 · 军府与边略（本仓库原创扩展系统）
 * 契约：meta / init(s) / tick(s) / panel(s) / handle(s, action, payload)
 * 自有状态仅存于 s.sys.warfare；对外只落库银、民心、皇威、精力、兵数、整备、
 * 候补与纪事，并为邻邦补录 garrison / intel 两项自有属性。
 * 不动 s.officials 的键，不置 pending / over，不触 harem / children / 他系统数据；
 * 不 import 引擎与 UI，不调用 localStorage，不自行 save。
 * 面板按钮统一 data-sys="warfare|动作|参数"，参数仅为数字或短英文 id。
 */
import { stampOf as stamp } from './_stamp.js';
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
const rnd = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const pick = a => a[rnd(0, a.length - 1)];
const chance = p => Math.random() < p;
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const meta = {
  id: 'warfare',
  name: '军府与边略',
  desc: '募四营之众、简将辟僚、积粟治械，校阅演武、研策遣谍，备边功而恤阵亡。'
};

/* 兵种：cost 募一营国库银两 / grain 每营月粮 / arms 披甲军需 / might 边备战力。
 * 四营成环相克：步卒克骑营、骑营克弓手、弓手克舟师、舟师克步卒。 */
const UNITS = {
  bu:   { name: '步卒', cost: 14, grain: 2, arms: 1, might: 8,  beats: '克骑营', desc: '披甲执盾，列阵而进，所费最省。' },
  gong: { name: '弓手', cost: 20, grain: 2, arms: 2, might: 11, beats: '克舟师', desc: '挽强蹈远，凭高攒射，利守隘口。' },
  qi:   { name: '骑营', cost: 34, grain: 4, arms: 3, might: 15, beats: '克弓手', desc: '驰突平野，卷甲疾趋，粮刍最重。' },
  zhou: { name: '舟师', cost: 28, grain: 3, arms: 3, might: 12, beats: '克步卒', desc: '楼橹相属，习于水战，泽国称利。' }
};
const COUNTER = { bu: 'qi', qi: 'gong', gong: 'zhou', zhou: 'bu' };
const UNIT_KEYS = Object.keys(UNITS);

/* 边工：逐月推进，告成各有长效；名称、月数、数值皆本作自定。 */
const WORKS = {
  tuntian: { name: '军屯积粟', need: 3, cost: 38, desc: '告成得粟 160 廪入仓' },
  fenghou: { name: '增置烽堠', need: 4, cost: 30, desc: '告成诸邦情报 +8、边备 +4' },
  wubao:   { name: '缮筑坞堡', need: 5, cost: 52, desc: '告成边备 +24、皇威 +4' }
};

/* 战策：幕僚越多研拟越快，研成后著为常制。 */
const PLANS = {
  tunliang: { name: '节粮策', need: 3, cost: 28, desc: '研成后每月粮耗省三成' },
  zhenxing: { name: '阵形策', need: 4, cost: 34, desc: '研成后校阅整备增益 +2' },
  fengsui:  { name: '烽燧策', need: 3, cost: 26, desc: '研成后斥候情报 +10、更易得手' },
  shubi:    { name: '戍备策', need: 5, cost: 40, desc: '研成后边备 +18' }
};

/* 五邦边情：地形与宜用之兵皆本作自撰，仅作推演与情报文案，不改邦国本体数值。 */
const FRONTIER = {
  '东夷': { terrain: '泽国港汊', advice: 'zhou', garrison: 28 },
  '北朔': { terrain: '朔野平沙', advice: 'qi',   garrison: 44 },
  '西戎': { terrain: '山谷峻隘', advice: 'gong', garrison: 60 },
  '南越': { terrain: '瘴水网罟', advice: 'zhou', garrison: 76 },
  '瀚海': { terrain: '瀚漠商道', advice: 'bu',   garrison: 92 }
};
const GARRISON_FALLBACK = [28, 44, 60, 76, 92];

const OK = () => ({ ok: true });
const fail = msg => ({ ok: false, msg });

function note(s, msg, cls) {
  if (!Array.isArray(s.log)) return;
  s.log.push({ t: stamp(s), msg, cls: cls || '' });
  if (s.log.length > 240) s.log.shift();
}

/* 只在既有顶层键上做加减，绝不新增字段，逐项 clamp，国库恒不为负 */
const silverOf = s => Number(s.treasury) || 0;
const tiliOf = s => Number(s.vitals && s.vitals.tili) || 0;
const trainingOf = s => Number(s.army && s.army.training) || 0;
const soldiersOf = s => Number(s.army && s.army.soldiers) || 0;
const tiejiangOf = s => Number(s.buildings && s.buildings.tiejiang) || 0;
const jiaochangOf = s => Number(s.buildings && s.buildings.jiaochang) || 0;
function pay(s, n) { s.treasury = Math.max(0, Math.round(silverOf(s) - n)); }
function gain(s, n) { s.treasury = Math.max(0, Math.round(silverOf(s) + n)); }
function minxin(s, n) { s.minxin = clamp((Number(s.minxin) || 0) + n, 0, 100); }
function huangwei(s, n) { s.huangwei = clamp((Number(s.huangwei) || 0) + n, 0, 999); }
function tili(s, n) { if (s.vitals) s.vitals.tili = clamp(tiliOf(s) + n, 0, 999); }
function training(s, n) { if (s.army) s.army.training = clamp(trainingOf(s) + n, 0, 100); }
function soldiers(s, n) { if (s.army) s.army.soldiers = clamp(soldiersOf(s) + n, 1, 600); }

/* ---------- 命名空间与旧档兼容 ---------- */
function fresh() {
  return {
    lastMonth: -1,          // tick 去重守卫
    grain: 240,             // 粮草（廪）
    arms: 24,               // 军需甲械（具）
    formations: { bu: 0, gong: 0, qi: 0, zhou: 0 },
    generals: [],           // {id, oid, name, zhihui, wuli, zhongcheng, snap}
    staff: [],
    drill: 0,               // 校阅积劳
    defense: 18,            // 边备
    plans: { researching: [], done: [] },
    works: [],              // {id, key, name, progress, need}
    reports: [],            // 边报档 {t, name, text, cls}
    merits: [],             // 战功簿 {t, name, text, score, cls}
    meritScore: 0,
    fallen: 0,              // 待恤阵亡
    seq: 1
  };
}

/* 幂等补齐：补 W 缺失字段，并只为邻邦新增 garrison / intel，绝不改 name/power/desc/done */
function patch(s) {
  const W = s.sys.warfare;
  const D = fresh();
  for (const k in D) if (W[k] === undefined || W[k] === null) W[k] = D[k];
  if (!W.formations || typeof W.formations !== 'object') W.formations = {};
  UNIT_KEYS.forEach(u => { if (typeof W.formations[u] !== 'number') W.formations[u] = 0; });
  ['generals', 'staff', 'works', 'reports', 'merits'].forEach(k => {
    if (!Array.isArray(W[k])) W[k] = [];
  });
  if (!W.plans || typeof W.plans !== 'object') W.plans = { researching: [], done: [] };
  if (!Array.isArray(W.plans.researching)) W.plans.researching = [];
  if (!Array.isArray(W.plans.done)) W.plans.done = [];
  (s.countries || []).forEach((c, i) => {
    if (!c || typeof c !== 'object') return;
    if (typeof c.garrison !== 'number') {
      const f = FRONTIER[c.name];
      c.garrison = f ? f.garrison : (GARRISON_FALLBACK[i] || 30);
    }
    if (typeof c.intel !== 'number') c.intel = 0;
  });
  return W;
}

function ensure(s) {
  s.sys = s.sys || {};
  if (!s.sys.warfare) s.sys.warfare = fresh();
  return patch(s);
}

export function init(s) {
  s.sys = s.sys || {};
  s.sys.warfare = fresh();
  patch(s);
  note(s, '军府初立，编四营、积粮械，边略自此有专司。');
}

/* ---------- 长期记录 ---------- */
function report(W, s, name, text, cls) {
  W.reports.push({ t: stamp(s), name, text, cls: cls || '' });
  if (W.reports.length > 60) W.reports.shift();
}
function merit(W, s, name, text, score, cls) {
  W.merits.push({ t: stamp(s), name, text, score, cls: cls || '' });
  if (W.merits.length > 80) W.merits.shift();
  W.meritScore = clamp(W.meritScore + score, 0, 99999);
}
function totalMight(W) {
  let m = 0;
  UNIT_KEYS.forEach(u => { m += (Number(W.formations[u]) || 0) * UNITS[u].might; });
  return m;
}
const frontierOf = c => FRONTIER[c.name] || null;

/* ---------- 月结：确定性推演 ---------- */
function settleGrain(W) {
  let need = 0;
  UNIT_KEYS.forEach(u => { need += (Number(W.formations[u]) || 0) * UNITS[u].grain; });
  if (W.plans.done.indexOf('tunliang') >= 0) need = Math.ceil(need * 0.7);
  const short = W.grain < need;
  W.grain = clamp(W.grain - need, 0, 9999);
  return short;
}
function settleArms(s, W) {
  W.arms = clamp(W.arms + 2 + tiejiangOf(s) * 3, 0, 999);
}
function settleTraining(s, W) {
  training(s, -1);                                  // 整备逐月自然荒疏
  let b = 0;
  W.generals.forEach(g => {
    b += Math.round(((Number(g.zhihui) || 0) + (Number(g.wuli) || 0)) / 120);
  });
  if (b > 0) training(s, clamp(b, 0, 3));          // 将帅在府则维持操练
}
function finishPlan(s, W, p) {
  W.plans.done.push(p.key);
  if (p.key === 'shubi') W.defense = clamp(W.defense + 18, 0, 300);
  if (p.key === 'fengsui') {
    (s.countries || []).forEach(c => { c.intel = clamp((Number(c.intel) || 0) + 8, 0, 100); });
  }
  merit(W, s, '战策告成', '《' + p.name + '》研拟就绪，刊布军府，著为常制。', 2, 'good');
  note(s, '战策《' + p.name + '》研拟告成，军府刊行。', 'good');
}
function settlePlans(s, W) {
  const boost = Math.min(3, W.staff.length);
  for (let i = W.plans.researching.length - 1; i >= 0; i--) {
    const p = W.plans.researching[i];
    p.progress = (Number(p.progress) || 0) + 1 + boost;
    if (p.progress >= p.need) {
      W.plans.researching.splice(i, 1);
      if (W.plans.done.indexOf(p.key) < 0) finishPlan(s, W, p);
    }
  }
}
function finishWork(s, W, w) {
  const d = WORKS[w.key] ? WORKS[w.key].desc : '边备益固';
  if (w.key === 'tuntian') W.grain = clamp(W.grain + 160, 0, 9999);
  else if (w.key === 'fenghou') {
    (s.countries || []).forEach(c => { c.intel = clamp((Number(c.intel) || 0) + 8, 0, 100); });
    W.defense = clamp(W.defense + 4, 0, 300);
  } else if (w.key === 'wubao') {
    W.defense = clamp(W.defense + 24, 0, 300);
    huangwei(s, 4);
  }
  report(W, s, w.name, '边工告竣：' + w.name + '，' + d + '。', 'good');
  note(s, '边工『' + w.name + '』告竣，' + d + '。', 'good');
}
function settleWorks(s, W) {
  for (let i = W.works.length - 1; i >= 0; i--) {
    const w = W.works[i];
    w.progress = (Number(w.progress) || 0) + 1;
    if (w.progress >= w.need) { W.works.splice(i, 1); finishWork(s, W, w); }
  }
}

/* ---------- 月结：随机推演（s.over 时不做） ---------- */
function grainFlight(s, W) {
  const flee = rnd(1, 3);
  soldiers(s, -flee);
  training(s, -3);
  minxin(s, -2);
  report(W, s, '军储', '仓廪告罄，卒伍逃散 ' + flee + ' 万，整备与舆情俱损。', 'bad');
  note(s, '军中乏粮，卒伍逃散 ' + flee + ' 万，宜速籴粟或裁营。', 'bad');
}
function frontierEvent(s, W) {
  const list = (s.countries || []).filter(c => c && !c.done);
  if (!list.length) return;
  const c = pick(list);
  const g = Number(c.garrison) || 30;
  const def = W.defense + Math.round(trainingOf(s) / 4) + Math.round(totalMight(W) * 0.3);
  if (rnd(1, 100) + def >= g + rnd(0, 30)) {
    const sc = rnd(2, 4);
    c.garrison = clamp(g - rnd(1, 4), 0, 200);
    huangwei(s, 1);
    minxin(s, 1);
    merit(W, s, '却敌 · ' + c.name, '边戍拒' + c.name + '游骑于塞外，斩获若干，边功入簿。', sc, 'good');
    report(W, s, c.name, '烽报：' + c.name + '游骑犯塞，戍卒却之，边尘暂靖。', 'good');
    note(s, '边报：却' + c.name + '游骑，边功入簿。', 'good');
  } else {
    const loss = rnd(1, 4);
    W.fallen = clamp(W.fallen + loss, 0, 999);
    minxin(s, -2);
    soldiers(s, -rnd(0, 1));
    report(W, s, c.name, '烽报：' + c.name + '乘隙扰边，损卒 ' + loss + '，宜加抚恤。', 'bad');
    note(s, '边报：' + c.name + '扰边，阵亡待恤 ' + loss + ' 人。', 'bad');
  }
}

export function tick(s) {
  const W = ensure(s);
  const cur = s.year * 12 + s.month;
  if (W.lastMonth === cur) return;
  W.lastMonth = cur;

  const short = settleGrain(W);   // 粮耗
  settleArms(s, W);               // 军需产出
  settleTraining(s, W);           // 训练衰减与将帅维持
  settlePlans(s, W);              // 战策进度
  settleWorks(s, W);              // 边工进度

  if (s.over) return;             // 国丧之后不作随机边略推演
  if (short) grainFlight(s, W);   // 粮荒逃散
  if (chance(0.35)) frontierEvent(s, W);  // 边报刷新
}

/* ---------- 动作 ---------- */
function doRecruit(s, W, key) {
  const u = UNITS[key];
  if (!u) return fail('军府无此兵种编制。');
  if ((W.formations[key] || 0) >= 30) return fail('该营已编至三十，不可再募。');
  if (silverOf(s) < u.cost) return fail('府库不足，募一营需 ' + u.cost + ' 万两。');
  if (W.arms < u.arms) return fail('军需不足，披甲需 ' + u.arms + ' 具。');
  pay(s, u.cost);
  W.arms = clamp(W.arms - u.arms, 0, 999);
  W.formations[key]++;
  soldiers(s, 1);
  note(s, '募' + u.name + '一营，给甲 ' + u.arms + ' 具，编入军府，兵增一万。', 'good');
  return OK();
}
function doDisband(s, W, key) {
  const u = UNITS[key];
  if (!u) return fail('军府无此兵种编制。');
  if ((W.formations[key] || 0) <= 0) return fail('军中无此营可裁。');
  W.formations[key]--;
  soldiers(s, -1);
  gain(s, Math.round(u.cost * 0.3));
  W.grain = clamp(W.grain + u.grain * 2, 0, 9999);
  note(s, '裁' + u.name + '一营，甲械变价入库，余粮归仓，月省粮 ' + u.grain + ' 廪。');
  return OK();
}
function doBuygrain(s, W) {
  if (silverOf(s) < 18) return fail('府库不足，籴粮需 18 万两。');
  pay(s, 18);
  const g = rnd(52, 74);
  W.grain = clamp(W.grain + g, 0, 9999);
  note(s, '遣使籴粟，得粮 ' + g + ' 廪入仓（转运丰歉不一）。', 'good');
  return OK();
}
function doBuyarms(s, W) {
  if (silverOf(s) < 22) return fail('府库不足，采买军需需 22 万两。');
  pay(s, 22);
  const a = rnd(20, 30) + tiejiangOf(s) * 2;
  W.arms = clamp(W.arms + a, 0, 999);
  note(s, '采买兼督造甲械，得 ' + a + ' 具（冶坊等级聊有助益）。', 'good');
  return OK();
}
function doStartwork(s, W, key) {
  const w = WORKS[key];
  if (!w) return fail('无此边工条目。');
  if (W.works.some(x => x.key === key)) return fail('此役已在兴作，不可并兴。');
  if (silverOf(s) < w.cost) return fail('府库不足，兴役需 ' + w.cost + ' 万两。');
  pay(s, w.cost);
  W.works.push({ id: W.seq++, key: key, name: w.name, progress: 0, need: w.need });
  note(s, '兴起边工『' + w.name + '』，约 ' + w.need + ' 月可成。');
  return OK();
}
function doStudyplan(s, W, key) {
  const p = PLANS[key];
  if (!p) return fail('无此战策条目。');
  if (W.plans.done.indexOf(key) >= 0) return fail('此策已研成，著为常制。');
  if (W.plans.researching.some(x => x.key === key)) return fail('此策正在研拟。');
  if (W.plans.researching.length >= 2) return fail('军府同时只研两策，请先待其一成。');
  if (silverOf(s) < p.cost) return fail('府库不足，研策需 ' + p.cost + ' 万两。');
  pay(s, p.cost);
  W.plans.researching.push({ id: W.seq++, key: key, name: p.name, progress: 0, need: p.need });
  note(s, '开研战策《' + p.name + '》，幕僚多则进度愈速。');
  return OK();
}
function doDrill(s, W, key) {
  const u = UNITS[key];
  if (!u) return fail('无此兵种可校。');
  if (silverOf(s) < 6) return fail('府库不足，犒军需 6 万两。');
  if (W.grain < 8) return fail('粮草不足，大阅需 8 廪。');
  if (W.arms < 4) return fail('军需不足，演武需 4 具。');
  if (tiliOf(s) < 8) return fail('身体精力不济，难御将台。');
  pay(s, 6);
  W.grain = clamp(W.grain - 8, 0, 9999);
  W.arms = clamp(W.arms - 4, 0, 999);
  tili(s, -8);
  const opp = pick(UNIT_KEYS.filter(k => k !== key));
  let bonus = 0.5 + trainingOf(s) / 300 + W.drill / 40 + jiaochangOf(s) * 0.05
    + Math.min(3, W.generals.length) * 0.04;
  if (COUNTER[key] === opp) bonus += 0.16;
  else if (COUNTER[opp] === key) bonus -= 0.12;
  if (W.plans.done.indexOf('zhenxing') >= 0) bonus += 0.1;
  if (chance(clamp(bonus, 0.2, 0.92))) {
    const up = rnd(3, 6) + (W.plans.done.indexOf('zhenxing') >= 0 ? 2 : 0);
    training(s, up);
    W.drill = clamp(W.drill + 1, 0, 99);
    huangwei(s, 1);
    merit(W, s, '校阅首等', u.name + '当' + UNITS[opp].name + '而阵，部伍精整，整备进 ' + up + '。', 2, 'good');
    note(s, '校阅演武：' + u.name + '对' + UNITS[opp].name + '，操演克捷，整备进 ' + up + '。', 'good');
    if (chance(0.12)) {
      const hurt = rnd(1, 2);
      W.fallen = clamp(W.fallen + hurt, 0, 999);
      note(s, '演武失手，伤卒 ' + hurt + ' 人，宜入抚恤之籍。', 'bad');
    }
  } else {
    training(s, 1);
    note(s, '校阅演武：' + u.name + '对' + UNITS[opp].name + '，阵势未协，整备微进。');
  }
  return OK();
}
function doScout(s, W, payload) {
  const idx = Number(payload);
  const c = (s.countries || [])[idx];
  if (!Number.isInteger(idx) || idx < 0 || !c) return fail('无此边邦可侦。');
  if (silverOf(s) < 16) return fail('府库不足，遣斥候需 16 万两。');
  if (tiliOf(s) < 6) return fail('身体精力不济，难遣远谍。');
  pay(s, 16);
  tili(s, -6);
  let p = 0.45 + Math.min(3, W.staff.length) * 0.06 + (Number(c.intel) || 0) / 500;
  if (W.plans.done.indexOf('fengsui') >= 0) p += 0.14;
  const f = frontierOf(c);
  const terrain = f ? f.terrain : '边徼';
  const advice = f ? UNITS[f.advice].name : '量宜调遣';
  if (chance(clamp(p, 0.2, 0.9))) {
    let gi = rnd(12, 20);
    if (W.plans.done.indexOf('fengsui') >= 0) gi += 10;
    if (f && (W.formations[f.advice] || 0) > 0) gi += 4;
    c.intel = clamp((Number(c.intel) || 0) + gi, 0, 100);
    report(W, s, c.name, '斥候还报：' + terrain + '，宜用' + advice + '；录其堡寨粮道，情报进 ' + gi + '。', 'good');
    note(s, '斥候自' + c.name + '还，得边情一纸（情报进 ' + gi + '）。', 'good');
    if (chance(0.22)) {
      huangwei(s, 1);
      merit(W, s, '斩获 · ' + c.name, '斥候遇' + c.name + '游骑，掩击小捷，斩获入簿。', 3, 'good');
      note(s, '斥候遇' + c.name + '游骑，掩击小捷。', 'good');
    }
  } else {
    c.garrison = clamp((Number(c.garrison) || 30) + rnd(2, 6), 0, 200);
    const hurt = rnd(0, 2);
    W.fallen = clamp(W.fallen + hurt, 0, 999);
    minxin(s, -1);
    report(W, s, c.name, '斥候为' + c.name + '哨骑所觉，敌益戒备，损卒 ' + hurt + '。', 'bad');
    note(s, '遣' + c.name + '斥候失利，敌哨戒备转严。', 'bad');
  }
  return OK();
}
function doRelief(s, W) {
  if (W.fallen <= 0) return fail('军中无待恤之籍。');
  const n = W.fallen;
  const cost = n * 3;
  if (silverOf(s) < cost) return fail('府库不足，抚恤 ' + n + ' 人需 ' + cost + ' 万两。');
  pay(s, cost);
  minxin(s, clamp(Math.ceil(n / 2), 1, 6));
  huangwei(s, 1);
  merit(W, s, '抚恤阵亡', '存问阵亡之家 ' + n + ' 户，给帛发廪，舆情稍慰。', 1, 'good');
  note(s, '抚恤阵亡 ' + n + ' 人，发帑 ' + cost + ' 万两，军眷称仁。', 'good');
  W.fallen = 0;
  return OK();
}
function takeFromIdle(s, W, payload, asGeneral) {
  const id = Number(payload);
  const list = s.idle;
  if (!Array.isArray(list)) return fail('候补名籍未备。');
  const idx = list.findIndex(x => Number(x && x.id) === id);
  if (idx < 0) return fail('候补中无此人。');
  const o = list[idx];
  const target = asGeneral ? W.generals : W.staff;
  if (target.length >= 4) return fail((asGeneral ? '将位' : '幕席') + '已满四员，请先召还。');
  if (asGeneral && (Number(o.wuli) || 0) < 40) return fail('此人武艺未逮，不堪为将，可辟为幕僚。');
  if (!asGeneral && (Number(o.zhihui) || 0) < 45) return fail('此人智略未逮，不堪幕议，可简为将。');
  const cost = asGeneral ? 12 : 10;
  if (silverOf(s) < cost) return fail('府库不足，' + (asGeneral ? '授钺' : '辟僚') + '需 ' + cost + ' 万两。');
  if (tiliOf(s) < 6) return fail('身体精力不济，难行简拔。');
  pay(s, cost);
  tili(s, -6);
  list.splice(idx, 1);
  const snap = {};
  Object.keys(o).forEach(k => { snap[k] = o[k]; });
  target.push({
    id: W.seq++, oid: o.id, name: o.name,
    zhihui: Number(o.zhihui) || 0, wuli: Number(o.wuli) || 0,
    zhongcheng: Number(o.zhongcheng) || 0, snap: snap
  });
  huangwei(s, 1);
  note(s, (asGeneral ? '简拔' : '辟为幕僚') + o.name +
    (asGeneral ? '授以将钺，入军府。' : '参赞边略，入幕府。'), 'good');
  return OK();
}
function doRecall(s, W, payload) {
  const id = Number(payload);
  const gi = W.generals.findIndex(x => Number(x.id) === id);
  const si = W.staff.findIndex(x => Number(x.id) === id);
  if (gi < 0 && si < 0) return fail('军府中无此人。');
  const list = s.idle;
  if (!Array.isArray(list)) return fail('候补名籍未备。');
  if (list.length >= 24) return fail('候补已满二十四人，请先授职，再议召还。');
  const o = gi >= 0 ? W.generals.splice(gi, 1)[0] : W.staff.splice(si, 1)[0];
  const back = o.snap && typeof o.snap === 'object' ? o.snap : {
    id: o.oid, name: o.name, zhongcheng: o.zhongcheng,
    yexin: 30, qinglian: 50, zhihui: o.zhihui, wuli: o.wuli
  };
  list.push(back);
  note(s, '召还' + o.name + '，复归候补之列。');
  return OK();
}

export function handle(s, action, payload) {
  const W = ensure(s);
  const p = String(payload == null ? '' : payload);
  switch (action) {
    case 'recruit':   return doRecruit(s, W, p);
    case 'disband':   return doDisband(s, W, p);
    case 'buygrain':  return doBuygrain(s, W);
    case 'buyarms':   return doBuyarms(s, W);
    case 'startwork': return doStartwork(s, W, p);
    case 'studyplan': return doStudyplan(s, W, p);
    case 'drill':     return doDrill(s, W, p);
    case 'scout':     return doScout(s, W, p);
    case 'relief':    return doRelief(s, W);
    case 'enlist':    return takeFromIdle(s, W, p, true);
    case 'staff':     return takeFromIdle(s, W, p, false);
    case 'recall':    return doRecall(s, W, p);
    default: return fail('军府不承此令。');
  }
}

/* ---------- 面板 ---------- */
const safeArg = v => {
  const t = String(v == null ? '' : v);
  return /^[0-9A-Za-z_-]+$/.test(t) ? t : '';
};
function btn(act, arg, label) {
  const a = safeArg(arg), ac = safeArg(act);
  if (!a || !ac) return '';
  return '<button class="btn small" data-sys="warfare|' + ac + '|' + a + '">' + esc(label) + '</button>';
}

export function panel(s) {
  const W = ensure(s);
  let h = '';

  h += '<div class="sys-block"><div class="sys-title">军府 · 边略总览</div>' +
    '<p class="sys-desc">四营相克，募兵增兵数而月耗粮；粮械逐月结算，乏粮则卒伍逃散。' +
    '将帅维持整备，幕僚加速研策；校阅、斥候、边工积功过，阵亡入籍待恤。' +
    '本府只备战力、通情报，平邦进图仍由庙堂专决。</p>';
  h += '<div class="sys-tags">' +
    '<span class="sys-tag"><b>库银</b> ' + Math.round(silverOf(s)) + ' 万</span>' +
    '<span class="sys-tag"><b>粮草</b> ' + Math.round(W.grain) + ' 廪</span>' +
    '<span class="sys-tag"><b>军需</b> ' + Math.round(W.arms) + ' 具</span>' +
    '<span class="sys-tag"><b>兵数</b> ' + soldiersOf(s) + ' 万</span>' +
    '<span class="sys-tag"><b>整备</b> ' + trainingOf(s) + '</span>' +
    '<span class="sys-tag"><b>边备</b> ' + Math.round(W.defense) + '</span>' +
    '<span class="sys-tag"><b>待恤</b> ' + W.fallen + ' 人</span>' +
    '<span class="sys-tag"><b>战功</b> ' + W.meritScore + '</span>' +
    '</div></div>';

  h += '<div class="sys-block"><div class="sys-title">四营编制</div>' +
    '<p class="sys-desc">每营折兵一万；募一营耗帑与甲械，裁营则变价归仓、省月粮。' +
    '相克之环：步卒克骑营、骑营克弓手、弓手克舟师、舟师克步卒。</p><div class="sys-scroll">';
  UNIT_KEYS.forEach(u => {
    const d = UNITS[u];
    h += '<div class="sys-row"><span class="sys-row-t">' + esc(d.name) + '</span><span>' +
      esc(d.desc) + ' 现 ' + (W.formations[u] || 0) + ' 营 · 募 ' + d.cost +
      ' 万/甲 ' + d.arms + ' · 月粮 ' + d.grain + ' · ' + esc(d.beats) + '</span></div>';
  });
  h += '</div><div class="sys-actions">';
  UNIT_KEYS.forEach(u => { h += btn('recruit', u, '募' + UNITS[u].name); });
  UNIT_KEYS.forEach(u => { h += btn('disband', u, '裁' + UNITS[u].name); });
  h += '</div></div>';

  h += '<div class="sys-block"><div class="sys-title">粮草与军需</div>' +
    '<p class="sys-desc">籴粮、采买甲械立时可济；冶坊每级每月自产军需三具。' +
    '阵亡之籍须发帑抚恤，久搁则民心不附。</p><div class="sys-actions">' +
    btn('buygrain', '1', '籴粮 · 18万') +
    btn('buyarms', '1', '采买军需 · 22万') +
    btn('relief', '1', '抚恤阵亡 · 每人3万') +
    '</div></div>';

  const worksTxt = W.works.length
    ? esc(W.works.map(w => w.name + '(' + w.progress + '/' + w.need + ')').join('、')) : '无';
  const planTxt = W.plans.researching.length
    ? esc(W.plans.researching.map(p => p.name + '(' + p.progress + '/' + p.need + ')').join('、')) : '无';
  const doneTxt = W.plans.done.length
    ? esc(W.plans.done.map(k => PLANS[k] ? PLANS[k].name : k).join('、')) : '无';
  h += '<div class="sys-block"><div class="sys-title">边工与战策</div>' +
    '<p class="sys-desc">边工逐月推进，告成有长效；战策须研拟数月（幕僚愈多愈速），研成著为常制。' +
    '在役：' + worksTxt + ' ｜ 在研：' + planTxt + ' ｜ 已成：' + doneTxt + '。</p><div class="sys-actions">';
  Object.keys(WORKS).forEach(k => { h += btn('startwork', k, '兴' + WORKS[k].name + ' · ' + WORKS[k].cost + '万'); });
  Object.keys(PLANS).forEach(k => { h += btn('studyplan', k, '研' + PLANS[k].name + ' · ' + PLANS[k].cost + '万'); });
  h += '</div></div>';

  h += '<div class="sys-block"><div class="sys-title">校阅演武 · 边报斥候</div>' +
    '<p class="sys-desc">大阅按兵种对练，相克、整备、演武积劳与将帅皆关乎成算；' +
    '遣斥候侦五邦，得情报、录边报，亦有惊敌损卒之虞。演武积劳 ' + W.drill + '。</p><div class="sys-actions">';
  UNIT_KEYS.forEach(u => { h += btn('drill', u, '大阅' + UNITS[u].name); });
  (s.countries || []).forEach((c, i) => { h += btn('scout', i, '侦' + c.name); });
  h += '</div></div>';

  h += '<div class="sys-block"><div class="sys-title">五邦边情</div>' +
    '<p class="sys-desc">守备、情报与宜用之兵；情报愈详，斥候愈易得手。本府不预平邦之事。</p><div class="sys-tags">';
  (s.countries || []).forEach(c => {
    const f = frontierOf(c);
    const adv = f ? UNITS[f.advice].name : '量宜调遣';
    h += '<span class="sys-tag"><b>' + esc(c.name) + '</b> ' +
      (c.done ? '已平' : '守备 ' + Math.round(Number(c.garrison) || 0)) +
      ' · 情报 ' + Math.round(Number(c.intel) || 0) + ' · 宜' + esc(adv) + '</span>';
  });
  h += '</div></div>';

  h += '<div class="sys-block"><div class="sys-title">将帅简拔 · 幕府</div>' +
    '<p class="sys-desc">从候补简将为将（武艺≥40）或辟为幕僚（智略≥45），各限四员；召还则复归候补。' +
    '在府 ' + (W.generals.length + W.staff.length) + ' 员，候补 ' + (Array.isArray(s.idle) ? s.idle.length : 0) +
    ' 人。</p><div class="sys-scroll">';
  if (!W.generals.length && !W.staff.length) h += '<p class="sys-empty">军府尚无将帅幕僚。</p>';
  W.generals.forEach(g => {
    h += '<div class="sys-row"><span class="sys-row-t">将</span><span>' + esc(g.name) +
      ' · 智 ' + g.zhihui + ' 武 ' + g.wuli + ' 忠 ' + g.zhongcheng + '</span>' +
      btn('recall', g.id, '召还') + '</div>';
  });
  W.staff.forEach(g => {
    h += '<div class="sys-row"><span class="sys-row-t">幕</span><span>' + esc(g.name) +
      ' · 智 ' + g.zhihui + ' 武 ' + g.wuli + '</span>' +
      btn('recall', g.id, '召还') + '</div>';
  });
  const idle = Array.isArray(s.idle) ? s.idle : [];
  if (!idle.length) h += '<p class="sys-empty">候补名籍暂空，可于朝中张榜招贤。</p>';
  idle.forEach(o => {
    h += '<div class="sys-row"><span class="sys-row-t">候补</span><span>' + esc(o.name) +
      ' · 智 ' + (o.zhihui || 0) + ' 武 ' + (o.wuli || 0) + '</span>' +
      btn('enlist', o.id, '简为将') + btn('staff', o.id, '辟为幕僚') + '</div>';
  });
  h += '</div></div>';

  h += '<div class="sys-block"><div class="sys-title">边报档（' + W.reports.length + '）</div><div class="sys-scroll">';
  if (!W.reports.length) h += '<p class="sys-empty">尚无边报，遣斥候或待月结烽报。</p>';
  else W.reports.slice(-30).reverse().forEach(r => {
    h += '<div class="sys-row ' + esc(r.cls || '') + '"><span class="sys-row-t">' + esc(r.t) +
      '</span><span>' + esc(r.name) + ' · ' + esc(r.text) + '</span></div>';
  });
  h += '</div></div>';

  h += '<div class="sys-block"><div class="sys-title">战功簿（' + W.merits.length +
    ' 条 · 共 ' + W.meritScore + ' 分）</div><div class="sys-scroll">';
  if (!W.merits.length) h += '<p class="sys-empty">功簿未著一字，且待边功。</p>';
  else W.merits.slice(-40).reverse().forEach(m => {
    h += '<div class="sys-row ' + esc(m.cls || '') + '"><span class="sys-row-t">' + esc(m.t) +
      '</span><span>' + esc(m.name) + '（+' + m.score + '） · ' + esc(m.text) + '</span></div>';
  });
  h += '</div></div>';

  return h;
}
