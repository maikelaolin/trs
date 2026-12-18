/* 御极录 · 鸿胪与邦交（本仓库原创，原生 ES Modules，无外部依赖）
 * 契约：meta / init(s) / tick(s) / panel(s) / handle(s, action, payload)
 * 自有状态一律落在 s.sys.diplomacy；只读 s.countries，不增删其元素、不改其固有字段。
 * 对外仅动用国库、民心、皇威、德行、欢愉、起居注与候补名录，均做区间保护。
 * 面板按钮统一 data-sys="diplomacy|动作|参数"，参数只用邦序 0~4 / 邦名拼音 / 数字 id。
 */
import { stampOf as stamp } from './_stamp.js';
import { DATA } from '../data.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(v)));
const rnd = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const pick = a => a[rnd(0, a.length - 1)];
const chance = p => Math.random() < p;
const OK = () => ({ ok: true });
const fail = msg => ({ ok: false, msg });
const cap = (a, n) => { while (a.length > n) a.shift(); };

const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ESC_MAP[c]);
const rowCls = c => (c === 'good' || c === 'bad') ? c : '';

/* 五邦拼音 id（payload 允许用它们代替邦序）；名号、文案、数值皆本作自撰/取自本仓库设定 */
const PINYIN = ['dongyi', 'beishuo', 'xirong', 'nanyue', 'hanhai'];

/* 关系三等 */
const bandOf = r => (r >= 65 ? '亲善' : (r >= 35 ? '戒备' : '敌视'));

/* 三种盟约（自撰名目） */
const TREATY = {
  bufan:     { name: '互不犯边之约', months: 12, cost: 24, minRel: 30 },
  tongshang: { name: '通商和约',     months: 10, cost: 30, minRel: 40 },
  gongyu:    { name: '共御之盟',     months: 8,  cost: 40, minRel: 65 }
};

const COST = {
  hesui: 18, zewen: 10, yihe: 30,
  heqin: 45, hushi: 40, cefeng: 35, suogong: 8,
  zongnv: 6, jiejian: 6, fuxuBase: 12, laiyuan: 14
};

/* 宗女名册、和亲封号、藩属封号：皆本作自撰名目，不用任何现成设定 */
const ZONG_SUR = ['萧', '沈', '崔', '陆', '谢', '顾', '裴', '苏', '温', '纪', '闵', '阮'];
const ZONG_GIVEN = ['令婉', '昭仪', '清沅', '蕴霜', '明珰', '素商', '宛卿', '云绮', '若蘅', '书岚', '柔嘉', '晚舟', '琬琰', '璆琳', '静姝', '宜修'];
const ZONG_RANK = ['承徽宗姬', '婉仪宗女', '昭训郡媛', '宁和县君', '清懿闺秀', '令淑宗媛', '翊顺宗姬', '端柔郡主'];
const MARRY_TITLE = ['宁胡', '绥远', '奉化', '怀柔', '安化', '归德', '静边', '翊顺', '柔远', '辑宁'];
const VASSAL_TITLE = ['归义藩王', '奉朔侯', '怀顺公', '翊戴君', '安远都督', '绥宁伯', '向化侯', '辑藩公'];

export const meta = {
  id: 'diplomacy',
  name: '鸿胪与邦交',
  desc: '总五邦之亲善、戒备、敌视；遣使、缔约、和亲、互市、册封、安抚，具载使节录与邦交纪年。'
};

/* ---------- 基础工具 ---------- */
function note(s, msg, cls) {
  const log = s.log || (s.log = []);
  log.push({ t: stamp(s), msg, cls: cls || '' });
  cap(log, 240);
}
/* 纪年 + 起居注 */
function record(d, s, msg, cls) {
  d.annals.push({ t: stamp(s), msg, cls: cls || '' });
  cap(d.annals, 80);
  note(s, '［鸿胪］' + msg, cls);
}
/* 仅入邦交纪年（月结高频细务不扰起居注） */
function annals(d, s, msg, cls) {
  d.annals.push({ t: stamp(s), msg, cls: cls || '' });
  cap(d.annals, 80);
}
function archive(d, s, ci, kind, result, cls) {
  d.archive.push({ t: stamp(s), ci, kind, result, cls: cls || '' });
  cap(d.archive, 60);
}

/* 归一化的五邦视图：只读取，绝不写回 s.countries */
function countries(s) {
  const src = (Array.isArray(s.countries) && s.countries.length >= 5) ? s.countries : DATA.countries;
  return PINYIN.map((id, i) => {
    const c = src[i] || DATA.countries[i] || {};
    const f = DATA.countries[i] || {};
    return {
      id: id,
      name: c.name != null ? c.name : (f.name || ('邦' + i)),
      power: Number(c.power != null ? c.power : f.power) || 0,
      desc: c.desc != null ? c.desc : (f.desc || ''),
      done: !!c.done
    };
  });
}
function resolveCi(s, p) {
  let ci = -1;
  if (/^\d+$/.test(p)) ci = Number(p);
  else { const k = PINYIN.indexOf(p); if (k >= 0) ci = k; }
  return (Number.isInteger(ci) && ci >= 0 && ci < 5) ? ci : -1;
}

/* 数值改动，逐项 clamp，国库不为负 */
function spend(s, n) {
  if ((Number(s.treasury) || 0) < n) return false;
  s.treasury = Math.max(0, (Number(s.treasury) || 0) - n);
  return true;
}
function addTreasury(s, v) { s.treasury = Math.max(0, (Number(s.treasury) || 0) + v); }
function addHuangwei(s, v) { s.huangwei = clamp((Number(s.huangwei) || 0) + v, 0, 999); }
function addMinxin(s, v) { s.minxin = clamp((Number(s.minxin) || 0) + v, 0, 100); }
function addDaode(s, v) { if (s.attrs) s.attrs.daode = clamp((Number(s.attrs.daode) || 0) + v, 0, 1000); }
function addKuaile(s, v) { if (s.vitals) s.vitals.kuaile = clamp((Number(s.vitals.kuaile) || 0) + v, 0, 100); }

/* 关系推演：clamp 0..100，越等则记一笔纪年 */
function shiftRel(s, d, ci, delta) {
  const before = d.relations[ci];
  const after = clamp(before + delta, 0, 100);
  d.relations[ci] = after;
  const b0 = bandOf(before), b1 = bandOf(after);
  if (b0 !== b1) {
    annals(d, s, '与' + countries(s)[ci].name + '邦交由' + b0 + '转' + b1 + '。',
      b1 === '亲善' ? 'good' : (b1 === '敌视' ? 'bad' : ''));
  }
  return after - before;
}

/* ---------- 在途事件工厂 ---------- */
function makeClan(d) {
  return { id: d.seq++, name: pick(ZONG_SUR) + pick(ZONG_GIVEN), rank: pick(ZONG_RANK), married: false };
}
function seedClan(d) { d.clan.push(makeClan(d), makeClan(d)); }
function spawnTribute(d, s, ci, eta) {
  const isVassal = d.vassals.some(v => v.ci === ci);
  d.tributes.push({
    id: d.seq++, ci: ci,
    gift: rnd(12, 28) + (isVassal ? 8 : 0),
    due: (s.year * 12 + s.month) + Math.max(1, eta || 1)
  });
}
function spawnFrontier(d, s, ci, sev) {
  if (countries(s)[ci].done) return;           /* 已入版图者不起边衅 */
  d.frontier.push({
    id: d.seq++, ci: ci, sev: sev || 1,
    due: (s.year * 12 + s.month) + 3, t: stamp(s)
  });
}
function clearFrontier(d, ci, max) {
  let n = 0;
  for (let i = d.frontier.length - 1; i >= 0 && n < max; i--) {
    if (d.frontier[i].ci === ci) { d.frontier.splice(i, 1); n++; }
  }
  return n;
}

function initRelations(s) {
  return countries(s).map(c => clamp(78 - Math.round(c.power / 3.5) + rnd(-5, 5), 8, 82));
}

/* ---------- 生命周期 ---------- */
export function init(s) {
  s.sys = s.sys || {};
  const d = {
    relations: initRelations(s),
    treaties: [],    /* {id, ci, kind, due, signed} */
    caravans: [],    /* {id, ci, invest, due, sent} 互市商队 */
    tributes: [],    /* {id, ci, gift, due} 在途贡使 */
    arrivals: [],    /* {id, ci, gift, since} 抵京候见 */
    clan: [],        /* {id, name, rank, married} 宗女名册 */
    marriages: [],   /* {id, ci, name, rank, fief, t} 和亲录 */
    vassals: [],     /* {ci, t, fief, since} 藩属册封 */
    frontier: [],    /* {id, ci, sev, due, t} 边衅 */
    annals: [],      /* 邦交纪年 {t, msg, cls} */
    archive: [],     /* 使节录 {t, ci, kind, result, cls} */
    seq: 1,
    lastMonth: -1,
    page: 0
  };
  s.sys.diplomacy = d;
  seedClan(d);
  record(d, s, '鸿胪寺初设，典四夷宾客；五邦观望，遣使始通。', 'important');
}

/* 兼容旧存档：缺字段按新局补齐 */
function ensure(s) {
  s.sys = s.sys || {};
  if (!s.sys.diplomacy) { init(s); return s.sys.diplomacy; }
  const d = s.sys.diplomacy;
  if (!Array.isArray(d.relations) || d.relations.length !== 5) d.relations = initRelations(s);
  ['treaties', 'caravans', 'tributes', 'arrivals', 'clan', 'marriages', 'vassals', 'frontier', 'annals', 'archive']
    .forEach(k => { if (!Array.isArray(d[k])) d[k] = []; });
  if (typeof d.seq !== 'number') d.seq = 1;
  if (typeof d.lastMonth !== 'number') d.lastMonth = -1;
  if (typeof d.page !== 'number') d.page = 0;
  return d;
}

/* ---------- 动作：遣使 ---------- */
function doHesui(s, d, ci) {
  const c = countries(s)[ci];
  if (!spend(s, COST.hesui)) return fail('府库不足，贺岁仪物需 ' + COST.hesui + ' 万两。');
  if (bandOf(d.relations[ci]) === '敌视' && chance(0.4)) {
    shiftRel(s, d, ci, 2);
    record(d, s, '贺岁之使至' + c.name + '，彼以旧隙却献，仅通问而已。', 'bad');
    archive(d, s, ci, '贺岁', '见却，空还', 'bad');
    return OK();
  }
  const g = rnd(4, 9);
  shiftRel(s, d, ci, g);
  addHuangwei(s, rnd(1, 3));
  addDaode(s, 1);
  record(d, s, '遣使贺岁于' + c.name + '，赉赐缯帛，邦交稍睦（+' + g + '）。', 'good');
  archive(d, s, ci, '贺岁', '成礼而还', 'good');
  if (chance(0.3 + d.relations[ci] / 400)) spawnTribute(d, s, ci, rnd(1, 2));
  return OK();
}

function doZewen(s, d, ci) {
  const c = countries(s)[ci];
  if (!spend(s, COST.zewen)) return fail('府库不足，责问遣使需 ' + COST.zewen + ' 万两。');
  const power = c.power;
  const pBack = clamp(0.12 + power / 260 - (Number(s.huangwei) || 0) / 2400, 0.08, 0.55);
  addHuangwei(s, rnd(3, 7));
  addDaode(s, 2);
  if (chance(pBack)) {
    shiftRel(s, d, ci, -rnd(6, 12));
    addMinxin(s, -2);
    spawnFrontier(d, s, ci, rnd(1, 2));
    record(d, s, '责问' + c.name + '，其主反唇相稽，边衅遂起，邦交转恶。', 'bad');
    archive(d, s, ci, '责问', '彼不受命，衅端以开', 'bad');
  } else {
    shiftRel(s, d, ci, -rnd(2, 5));
    const cleared = clearFrontier(d, ci, 1);
    addTreasury(s, rnd(6, 14));
    record(d, s, '责问' + c.name + '，辞严义正，彼遣使谢过、输币若干' +
      (cleared ? '，边衅以弭' : '') + '。', 'good');
    archive(d, s, ci, '责问', '彼谢过息衅', 'good');
  }
  return OK();
}

function doYihe(s, d, ci) {
  const c = countries(s)[ci];
  if (bandOf(d.relations[ci]) === '亲善') return fail('两邦方睦，无衅可和。');
  if (!spend(s, COST.yihe)) return fail('府库不足，议和厚币需 ' + COST.yihe + ' 万两。');
  const pFail = clamp(0.08 + c.power / 700 + (35 - d.relations[ci]) / 500, 0.06, 0.4);
  if (chance(pFail)) {
    shiftRel(s, d, ci, rnd(2, 6));
    record(d, s, '遣使议和于' + c.name + '，厚币往而彼意未回，仅稍释旧怨。', 'bad');
    archive(d, s, ci, '议和', '彼未即许', 'bad');
    return OK();
  }
  const g = rnd(14, 24);
  shiftRel(s, d, ci, g);
  clearFrontier(d, ci, 9);
  addMinxin(s, 2);
  addHuangwei(s, 1);
  record(d, s, '遣使议和于' + c.name + '，罢兵修好，邦交大进（+' + g + '）。', 'good');
  archive(d, s, ci, '议和', '盟好重缔', 'good');
  if (chance(0.35)) spawnTribute(d, s, ci, rnd(1, 2));
  return OK();
}

/* ---------- 动作：盟约 ---------- */
function signTreaty(s, d, ci, kindId) {
  const T = TREATY[kindId];
  const c = countries(s)[ci];
  if (d.treaties.some(t => t.ci === ci && t.kind === kindId)) return fail('此约已在施行，不可重立。');
  if (d.relations[ci] < T.minRel) return fail('邦交未洽，立' + T.name + '须关系达 ' + T.minRel + '。');
  if (!spend(s, T.cost)) return fail('府库不足，立' + T.name + '需 ' + T.cost + ' 万两。');
  d.treaties.push({
    id: d.seq++, ci: ci, kind: kindId,
    due: (s.year * 12 + s.month) + T.months, signed: stamp(s)
  });
  shiftRel(s, d, ci, rnd(3, 8));
  addHuangwei(s, rnd(2, 5));
  record(d, s, '与' + c.name + '立' + T.name + '，约期 ' + T.months + ' 月。', 'good');
  return OK();
}

function doCheyue(s, d, p) {
  const id = Number(p);
  const i = d.treaties.findIndex(t => t.id === id);
  if (i < 0) return fail('无此现行盟约。');
  const t = d.treaties.splice(i, 1)[0];
  shiftRel(s, d, t.ci, -rnd(6, 12));
  addHuangwei(s, -3);
  record(d, s, '废' + TREATY[t.kind].name + '（与' + countries(s)[t.ci].name + '），邻邦疑我失信。', 'bad');
  return OK();
}

/* ---------- 动作：和亲 / 宗女 ---------- */
function doHeqin(s, d, ci) {
  const c = countries(s)[ci];
  if (c.done) return fail('此邦已入版图，无烦和亲。');
  const idx = d.clan.findIndex(x => !x.married);
  if (idx < 0) return fail('宗人府无待字宗女，请先「简选宗女」。');
  if (!spend(s, COST.heqin)) return fail('府库不足，和亲奁资需 ' + COST.heqin + ' 万两。');
  const girl = d.clan.splice(idx, 1)[0];
  const fief = pick(MARRY_TITLE);
  d.marriages.push({ id: d.seq++, ci: ci, name: girl.name, rank: girl.rank, fief: fief, t: stamp(s) });
  const g = rnd(20, 32);
  shiftRel(s, d, ci, g);
  clearFrontier(d, ci, 9);
  addHuangwei(s, rnd(4, 8));
  addMinxin(s, 2);
  addDaode(s, 1);
  record(d, s, '册' + girl.rank + girl.name + '为「' + fief + '公主」，和亲' + c.name +
    '，奁资甚厚，邦交骤睦（+' + g + '）。', 'good');
  if (chance(0.25)) { addKuaile(s, -2); annals(d, s, '宗女恋阙远嫁，圣心怅然。', ''); }
  return OK();
}

function doZongnv(s, d) {
  if (!spend(s, COST.zongnv)) return fail('府库不足，简选宗女需 ' + COST.zongnv + ' 万两。');
  if (d.clan.filter(x => !x.married).length >= 4) return fail('宗女名册已满，待字者至多 4 位。');
  const g = makeClan(d);
  d.clan.push(g);
  record(d, s, '宗人府简选' + g.rank + g.name + '入和亲名册。', '');
  return OK();
}

/* ---------- 动作：互市 / 册封 / 索贡 / 延见 / 安抚 / 徕远 ---------- */
function doHushi(s, d, ci) {
  const c = countries(s)[ci];
  if (bandOf(d.relations[ci]) === '敌视') return fail('邦交敌视，关津不通，商队难发。');
  if (!spend(s, COST.hushi)) return fail('府库不足，互市本钱需 ' + COST.hushi + ' 万两。');
  const due = (s.year * 12 + s.month) + rnd(2, 4);
  d.caravans.push({ id: d.seq++, ci: ci, invest: COST.hushi, due: due, sent: stamp(s) });
  record(d, s, '发互市商队往' + c.name + '，赍本钱 ' + COST.hushi + ' 万两，约 ' +
    (due - (s.year * 12 + s.month)) + ' 月归国。', '');
  return OK();
}

function doCefeng(s, d, ci) {
  const c = countries(s)[ci];
  if (c.done) return fail('此邦已入版图，不待册封。');
  if (d.vassals.some(v => v.ci === ci)) return fail('此邦已受册封，列为藩属。');
  if (d.relations[ci] < 70) return fail('邦交未臻亲善（需 ≥70），未可册封。');
  if (!spend(s, COST.cefeng)) return fail('府库不足，册封仪物需 ' + COST.cefeng + ' 万两。');
  const pFail = clamp(c.power / 320 - d.relations[ci] / 500, 0.04, 0.34);
  if (chance(pFail)) {
    shiftRel(s, d, ci, -rnd(3, 6));
    addHuangwei(s, -2);
    record(d, s, '遣使册封' + c.name + '，其主自恃国大，辞印绶不受。', 'bad');
    return OK();
  }
  const fief = pick(VASSAL_TITLE);
  d.vassals.push({ ci: ci, t: stamp(s), fief: fief, since: s.year * 12 + s.month });
  shiftRel(s, d, ci, rnd(4, 8));
  addHuangwei(s, rnd(6, 12));
  addMinxin(s, 1);
  addDaode(s, 1);
  record(d, s, '册' + c.name + '之主为「' + fief + '」，赐印绶冠带，列为藩属，岁修贡职。', 'good');
  spawnTribute(d, s, ci, rnd(1, 2));
  return OK();
}

function doSuogong(s, d, ci) {
  const c = countries(s)[ci];
  const isVassal = d.vassals.some(v => v.ci === ci);
  if (!isVassal && d.relations[ci] < 65) return fail('非藩属且邦交未睦，宣征恐损国体。');
  if (!spend(s, COST.suogong)) return fail('府库不足，传诏需 ' + COST.suogong + ' 万两。');
  if (chance(clamp(0.12 + c.power / 600, 0.1, 0.35))) {
    shiftRel(s, d, ci, -rnd(2, 5));
    addHuangwei(s, -1);
    record(d, s, '宣谕' + c.name + '入贡，彼以岁歉为辞，诏使空还。', 'bad');
    return OK();
  }
  spawnTribute(d, s, ci, rnd(1, 2));
  addHuangwei(s, 2);
  record(d, s, '宣谕' + c.name + '，彼奉诏遣贡使赍方物来朝。', 'good');
  return OK();
}

function doJiejian(s, d, p) {
  const id = Number(p);
  const i = d.arrivals.findIndex(a => a.id === id);
  if (i < 0) return fail('馆驿中无此待见贡使。');
  if (!spend(s, COST.jiejian)) return fail('府库不足，赐宴需 ' + COST.jiejian + ' 万两。');
  const a = d.arrivals.splice(i, 1)[0];
  addTreasury(s, a.gift);
  addHuangwei(s, rnd(2, 5));
  shiftRel(s, d, a.ci, rnd(2, 5));
  record(d, s, '延见' + countries(s)[a.ci].name + '贡使，赐宴授赏，纳方物折银 ' + a.gift + ' 万两。', 'good');
  return OK();
}

function doFuxu(s, d, p) {
  const id = Number(p);
  const i = d.frontier.findIndex(x => x.id === id);
  if (i < 0) return fail('无此边衅可抚。');
  const f = d.frontier[i];
  const cost = COST.fuxuBase * f.sev;
  if (!spend(s, cost)) return fail('府库不足，安抚此衅需 ' + cost + ' 万两。');
  if (chance(clamp(0.1 + f.sev * 0.12, 0.12, 0.45))) {
    f.sev = Math.max(1, f.sev - 1);
    shiftRel(s, d, f.ci, 1);
    record(d, s, '安抚' + countries(s)[f.ci].name + '边衅，赐物犒边，衅势稍缓而未尽弭。', '');
  } else {
    d.frontier.splice(i, 1);
    shiftRel(s, d, f.ci, rnd(4, 9));
    addMinxin(s, rnd(1, 3));
    addHuangwei(s, 2);
    record(d, s, '安抚' + countries(s)[f.ci].name + '边衅，边吏敛兵、两境安堵，衅端悉平。', 'good');
  }
  return OK();
}

/* 徕远纳士：按 24 上限「先 shift 再 push」向候补名录添一位远邦来归之士 */
function doLaiyuan(s, d) {
  if (!spend(s, COST.laiyuan)) return fail('府库不足，徕远馆待需 ' + COST.laiyuan + ' 万两。');
  const list = Array.isArray(s.idle) ? s.idle : (s.idle = []);
  let mx = 0;
  list.forEach(x => { const n = Number(x && x.id) || 0; if (n > mx) mx = n; });
  list.push({
    id: mx + 1,
    name: pick(DATA.surnames) + pick(DATA.givenNames),
    zhongcheng: rnd(35, 60), yexin: rnd(10, 35), qinglian: rnd(40, 70),
    zhihui: rnd(45, 75), wuli: rnd(30, 60)
  });
  if (list.length > 24) list.shift();
  addMinxin(s, 1);
  addDaode(s, 1);
  record(d, s, '鸿胪寺徕远：有远邦之士慕义来归，送隶候补，以俟擢用。', 'good');
  return OK();
}

/* ---------- 统一动作入口 ---------- */
function withCountry(s, d, p, fn) {
  const ci = resolveCi(s, p);
  if (ci < 0) return fail('无此邦国，参数当用邦序 0~4 或邦名拼音。');
  return fn(ci);
}

export function handle(s, action, payload) {
  const d = ensure(s);
  if (s.over && action !== 'prev' && action !== 'next') return fail('国事已终，不复行邦交。');
  const p = String(payload == null ? '' : payload).trim();
  switch (action) {
    case 'hesui':     return withCountry(s, d, p, ci => doHesui(s, d, ci));
    case 'zewen':     return withCountry(s, d, p, ci => doZewen(s, d, ci));
    case 'yihe':      return withCountry(s, d, p, ci => doYihe(s, d, ci));
    case 'bufan':     return withCountry(s, d, p, ci => signTreaty(s, d, ci, 'bufan'));
    case 'tongshang': return withCountry(s, d, p, ci => signTreaty(s, d, ci, 'tongshang'));
    case 'gongyu':    return withCountry(s, d, p, ci => signTreaty(s, d, ci, 'gongyu'));
    case 'cheyue':    return doCheyue(s, d, p);
    case 'heqin':     return withCountry(s, d, p, ci => doHeqin(s, d, ci));
    case 'zongnv':    return doZongnv(s, d);
    case 'hushi':     return withCountry(s, d, p, ci => doHushi(s, d, ci));
    case 'cefeng':    return withCountry(s, d, p, ci => doCefeng(s, d, ci));
    case 'suogong':   return withCountry(s, d, p, ci => doSuogong(s, d, ci));
    case 'jiejian':   return doJiejian(s, d, p);
    case 'fuxu':      return doFuxu(s, d, p);
    case 'laiyuan':   return doLaiyuan(s, d);
    case 'prev':      d.page = Math.max(0, (d.page || 0) - 1); return OK();
    case 'next': {
      const total = Math.max(1, Math.ceil(d.annals.length / 8));
      d.page = Math.min(total - 1, (d.page || 0) + 1);
      return OK();
    }
    default: return fail('鸿胪寺不承此令。');
  }
}

/* ---------- 月结演化 ---------- */
export function tick(s) {
  const d = ensure(s);
  const cur = s.year * 12 + s.month;
  if (d.lastMonth === cur) return;              /* 每月去重守卫 */
  d.lastMonth = cur;
  if (s.over) return;                           /* 驾崩后不做随机推演 */
  const cs = countries(s);

  /* 1. 盟约到期与逐月之利 */
  for (let i = d.treaties.length - 1; i >= 0; i--) {
    const t = d.treaties[i];
    if (t.due <= cur) {
      d.treaties.splice(i, 1);
      shiftRel(s, d, t.ci, -rnd(1, 3));
      annals(d, s, '与' + cs[t.ci].name + '所立' + TREATY[t.kind].name + '期满，约解。', '');
    } else {
      if (t.kind === 'tongshang') addTreasury(s, rnd(3, 6));   /* 商税 */
      if (t.kind === 'gongyu') addHuangwei(s, 1);              /* 共御振威 */
    }
  }

  /* 2. 藩属岁贡 */
  d.vassals.forEach(() => addTreasury(s, rnd(2, 5)));

  /* 3. 关系自然漂移：向基准值缓归，边衅拖累 */
  cs.forEach((c, i) => {
    if (c.done) return;
    let base = 50;
    if (d.vassals.some(v => v.ci === i)) base += 16;
    if (d.marriages.some(m => m.ci === i)) base += 12;
    if (d.treaties.some(t => t.ci === i && t.kind === 'tongshang')) base += 8;
    if (d.treaties.some(t => t.ci === i && t.kind === 'bufan')) base += 8;
    if (d.treaties.some(t => t.ci === i && t.kind === 'gongyu')) base += 14;
    if (c.power > 100) base -= 6;
    let delta = Math.round((base - d.relations[i]) * 0.05) + rnd(-2, 2);
    const fc = d.frontier.filter(f => f.ci === i).length;
    if (fc) delta -= fc;
    shiftRel(s, d, i, delta);
  });

  /* 4. 商队归国 */
  for (let i = d.caravans.length - 1; i >= 0; i--) {
    const cv = d.caravans[i];
    if (cv.due > cur) continue;
    d.caravans.splice(i, 1);
    const pRob = clamp(0.06 + (100 - d.relations[cv.ci]) / 500 + cs[cv.ci].power / 1200, 0.05, 0.34);
    if (chance(pRob)) {
      addTreasury(s, -Math.round(cv.invest * 0.3));
      shiftRel(s, d, cv.ci, -2);
      spawnFrontier(d, s, cv.ci, 1);
      record(d, s, '往' + cs[cv.ci].name + '的互市商队归报：道遇剽掠，折本而归，边衅以生。', 'bad');
    } else {
      const gain = Math.round(cv.invest * (0.45 + d.relations[cv.ci] / 220 + rnd(-0.1, 0.35)));
      addTreasury(s, gain);
      shiftRel(s, d, cv.ci, rnd(1, 3));
      record(d, s, '往' + cs[cv.ci].name + '的互市商队归国，鬻货得息 ' + gain + ' 万两，商旅益通。', 'good');
    }
  }

  /* 5. 贡使抵京：在途 → 候见 */
  for (let i = d.tributes.length - 1; i >= 0; i--) {
    const t = d.tributes[i];
    if (t.due > cur) continue;
    d.tributes.splice(i, 1);
    d.arrivals.push({ id: t.id, ci: t.ci, gift: t.gift, since: cur });
    cap(d.arrivals, 12);
    record(d, s, cs[t.ci].name + '贡使抵京，馆于鸿胪寺，赍方物折银 ' + t.gift + ' 万两，候旨延见。', 'good');
  }

  /* 6. 随机推演：新贡使启程 */
  cs.forEach((c, i) => {
    if (c.done) return;
    let p = 0.03 + d.relations[i] / 900;
    if (d.vassals.some(v => v.ci === i)) p += 0.12;
    if (d.treaties.some(t => t.ci === i && t.kind === 'gongyu')) p += 0.05;
    if (chance(clamp(p, 0, 0.3))) spawnTribute(d, s, i, rnd(1, 3));
  });

  /* 7. 边衅推演：久悬酿患、升级、新衅 */
  for (let i = d.frontier.length - 1; i >= 0; i--) {
    const f = d.frontier[i];
    if (f.due <= cur) {
      d.frontier.splice(i, 1);
      shiftRel(s, d, f.ci, -rnd(4, 8));
      addMinxin(s, -2);
      record(d, s, cs[f.ci].name + '边衅久未安抚，边吏交兵，邦交骤损。', 'bad');
    } else if (f.sev < 3 && chance(0.2)) {
      f.sev += 1;
    } else if (chance(0.3)) {
      addMinxin(s, -1);
    }
  }
  cs.forEach((c, i) => {
    if (c.done) return;
    let p = 0.04 + (100 - d.relations[i]) / 700 + c.power / 900;
    if (d.treaties.some(t => t.ci === i && t.kind === 'bufan')) p *= 0.35;
    if (d.treaties.some(t => t.ci === i && t.kind === 'gongyu')) p *= 0.2;
    if (d.marriages.some(m => m.ci === i)) p *= 0.5;
    if (chance(clamp(p, 0, 0.35)) && d.frontier.filter(f => f.ci === i).length < 2) {
      spawnFrontier(d, s, i, 1);
    }
  });

  /* 8. 贡使久候怏归 */
  for (let i = d.arrivals.length - 1; i >= 0; i--) {
    if (cur - (d.arrivals[i].since || cur) >= 3) {
      const a = d.arrivals.splice(i, 1)[0];
      shiftRel(s, d, a.ci, -rnd(3, 6));
      record(d, s, cs[a.ci].name + '贡使候旨三月不得见，怏怏而归，邦交稍损。', 'bad');
    }
  }

  /* 9. 宗女名册自然补员 */
  if (d.clan.filter(x => !x.married).length < 2 && chance(0.25)) {
    const g = makeClan(d);
    d.clan.push(g);
    annals(d, s, '宗人府续选' + g.rank + g.name + '入和亲名册。', '');
  }

  /* 10. 收尾：国库不为负、关系归界 */
  s.treasury = Math.max(0, Math.round(Number(s.treasury) || 0));
  d.relations = d.relations.map(r => clamp(r, 0, 100));
}

/* ---------- 面板 ---------- */
export function panel(s) {
  const d = ensure(s);
  const cs = countries(s);
  const cur = s.year * 12 + s.month;
  const nameOf = ci => (cs[ci] ? cs[ci].name : '某邦');
  const btn = (act, arg, label) =>
    '<button class="btn small" data-sys="diplomacy|' + act + '|' + arg + '">' + esc(label) + '</button>';

  let h = '';

  /* 总览 */
  h += '<div class="sys-block"><div class="sys-title">鸿胪寺 · 邦交总览</div>';
  h += '<p class="sys-desc">府库现银 <b>' + Math.round(Number(s.treasury) || 0) + '</b> 万两 ｜ ' +
    '藩属 ' + d.vassals.length + ' ｜ 现行盟约 ' + d.treaties.length +
    ' ｜ 在途商队 ' + d.caravans.length + ' ｜ 候见贡使 ' + d.arrivals.length +
    ' ｜ 未平边衅 ' + d.frontier.length + '。</p>';
  h += '<div class="sys-tags">' +
    '<span class="sys-tag"><b>亲善</b> 关系≥65</span>' +
    '<span class="sys-tag"><b>戒备</b> 35~64</span>' +
    '<span class="sys-tag"><b>敌视</b> &lt;35</span>' +
    '<span class="sys-tag">月结：关系漂移 · 盟约到期 · 商队归国 · 贡使抵京</span>' +
    '</div>';
  h += '<div class="sys-actions">' + btn('laiyuan', '0', '徕远纳士·' + COST.laiyuan) + '</div>';
  h += '</div>';

  /* 五邦 */
  h += '<div class="sys-block"><div class="sys-title">五邦邦交 · 遣使 · 盟约 · 和亲 · 互市 · 册封</div>';
  h += '<p class="sys-desc">贺岁增睦、责问伸威、议和息衅；立三约、行和亲、发商队、册藩属、宣征贡。参数用邦序 0~4。</p>';
  h += '<div class="sys-scroll">';
  cs.forEach((c, i) => {
    const r = d.relations[i], b = bandOf(r);
    const tt = d.treaties.filter(t => t.ci === i);
    h += '<div class="sys-row ' + rowCls(b === '亲善' ? 'good' : (b === '敌视' ? 'bad' : '')) + '">';
    h += '<span class="sys-row-t">' + esc(c.name) + '</span>';
    h += '<div style="flex:1;min-width:0">';
    h += '<div><span class="sys-tag"><b>' + b + '</b> ' + r + '</span> 国力 ' + c.power +
      (c.done ? ' · <b>已入版图</b>' : '') + ' · ' + esc(c.desc) + '</div>';
    if (tt.length) h += '<div class="sys-desc">在约：' + esc(tt.map(t => TREATY[t.kind].name).join('、')) + '</div>';
    h += '<div class="sys-actions">' +
      btn('hesui', i, '贺岁·' + COST.hesui) +
      btn('zewen', i, '责问·' + COST.zewen) +
      btn('yihe', i, '议和·' + COST.yihe) +
      btn('bufan', i, '互不犯边·' + TREATY.bufan.cost) +
      btn('tongshang', i, '通商·' + TREATY.tongshang.cost) +
      btn('gongyu', i, '共御·' + TREATY.gongyu.cost) +
      btn('heqin', i, '和亲·' + COST.heqin) +
      btn('hushi', i, '互市·' + COST.hushi) +
      btn('cefeng', i, '册封·' + COST.cefeng) +
      btn('suogong', i, '索贡·' + COST.suogong) +
      '</div></div></div>';
  });
  h += '</div></div>';

  /* 宗女 / 和亲录 / 藩属 */
  h += '<div class="sys-block"><div class="sys-title">宗女名册 · 和亲录 · 藩属册封</div>';
  h += '<div class="sys-actions">' + btn('zongnv', '0', '简选宗女·' + COST.zongnv) + '</div>';
  h += '<div class="sys-scroll">';
  const avail = d.clan.filter(x => !x.married);
  if (!avail.length && !d.marriages.length && !d.vassals.length) {
    h += '<p class="sys-empty">名册未备，尚无可遣宗女、和亲与藩属。</p>';
  } else {
    avail.forEach(g => {
      h += '<div class="sys-row"><span class="sys-row-t">待字</span><span>' +
        esc(g.rank) + ' · ' + esc(g.name) + '</span></div>';
    });
    d.marriages.forEach(m => {
      h += '<div class="sys-row good"><span class="sys-row-t">' + esc(m.t) + '</span><span>和亲' +
        esc(nameOf(m.ci)) + '：' + esc(m.fief) + '公主（' + esc(m.rank) + esc(m.name) + '）</span></div>';
    });
    d.vassals.forEach(v => {
      h += '<div class="sys-row good"><span class="sys-row-t">' + esc(v.t) + '</span><span>藩属' +
        esc(nameOf(v.ci)) + ' · 受封「' + esc(v.fief) + '」</span></div>';
    });
  }
  h += '</div></div>';

  /* 现行盟约 */
  h += '<div class="sys-block"><div class="sys-title">现行盟约</div><div class="sys-scroll">';
  if (!d.treaties.length) h += '<p class="sys-empty">未与诸邦缔约。</p>';
  else d.treaties.forEach(t => {
    h += '<div class="sys-row"><span class="sys-row-t">余 ' + Math.max(0, t.due - cur) + ' 月</span>' +
      '<span>' + esc(TREATY[t.kind].name) + ' · ' + esc(nameOf(t.ci)) + '</span>' +
      btn('cheyue', t.id, '废约') + '</div>';
  });
  h += '</div></div>';

  /* 在途商队 */
  h += '<div class="sys-block"><div class="sys-title">在途互市商队</div><div class="sys-scroll">';
  if (!d.caravans.length) h += '<p class="sys-empty">无在途商队，可于上方「互市」发遣。</p>';
  else d.caravans.forEach(cv => {
    h += '<div class="sys-row"><span class="sys-row-t">约 ' + Math.max(0, cv.due - cur) + ' 月归</span>' +
      '<span>往' + esc(nameOf(cv.ci)) + ' · 本钱 ' + cv.invest + ' 万两</span></div>';
  });
  h += '</div></div>';

  /* 贡使 */
  h += '<div class="sys-block"><div class="sys-title">贡使 · 馆驿候见</div><div class="sys-scroll">';
  if (!d.arrivals.length && !d.tributes.length) {
    h += '<p class="sys-empty">馆驿虚静，暂无贡使；藩属与亲善之邦或不时遣使来朝。</p>';
  } else {
    d.tributes.forEach(t => {
      h += '<div class="sys-row"><span class="sys-row-t">在途</span><span>' + esc(nameOf(t.ci)) +
        '贡使启程，约 ' + Math.max(0, t.due - cur) + ' 月抵京</span></div>';
    });
    d.arrivals.forEach(a => {
      h += '<div class="sys-row good"><span class="sys-row-t">候见</span><span>' + esc(nameOf(a.ci)) +
        '贡使 · 方物折银 ' + a.gift + ' 万两</span>' +
        btn('jiejian', a.id, '延见赐宴·' + COST.jiejian) + '</div>';
    });
  }
  h += '</div></div>';

  /* 边衅 */
  h += '<div class="sys-block"><div class="sys-title">边衅 · 安抚</div><div class="sys-scroll">';
  if (!d.frontier.length) h += '<p class="sys-empty">四境安堵，暂无边衅。</p>';
  else d.frontier.forEach(f => {
    h += '<div class="sys-row bad"><span class="sys-row-t">衅级 ' + f.sev + '</span><span>' +
      esc(nameOf(f.ci)) + '边衅（' + esc(f.t) + '起），久不安抚则酿成边患</span>' +
      btn('fuxu', f.id, '安抚·' + (COST.fuxuBase * f.sev)) + '</div>';
  });
  h += '</div></div>';

  /* 使节录 */
  h += '<div class="sys-block"><div class="sys-title">使节录 · 历次遣使</div><div class="sys-scroll">';
  if (!d.archive.length) h += '<p class="sys-empty">尚未遣使，使节录空。</p>';
  else d.archive.slice(-12).reverse().forEach(e => {
    h += '<div class="sys-row ' + rowCls(e.cls) + '"><span class="sys-row-t">' + esc(e.t) +
      '</span><span>往' + esc(nameOf(e.ci)) + ' · ' + esc(e.kind) + '：' + esc(e.result) + '</span></div>';
  });
  h += '</div></div>';

  /* 邦交纪年（翻页） */
  const pageSize = 8;
  const all = d.annals.slice().reverse();
  const total = Math.max(1, Math.ceil(all.length / pageSize));
  const page = Math.min(Math.max(0, d.page || 0), total - 1);
  const rows = all.slice(page * pageSize, page * pageSize + pageSize);
  h += '<div class="sys-block"><div class="sys-title">邦交纪年 · 第 ' + (page + 1) + ' / ' + total + ' 页</div>';
  h += '<p class="sys-desc">近者在前，共 ' + d.annals.length + ' 条。</p>';
  h += '<div class="sys-scroll">';
  if (!rows.length) h += '<p class="sys-empty">纪年暂无大事。</p>';
  else rows.forEach(a => {
    h += '<div class="sys-row ' + rowCls(a.cls) + '"><span class="sys-row-t">' + esc(a.t) +
      '</span><span>' + esc(a.msg) + '</span></div>';
  });
  h += '</div><div class="sys-actions">' +
    btn('prev', '1', '前页') + btn('next', '1', '后页') + '</div></div>';

  return h;
}
