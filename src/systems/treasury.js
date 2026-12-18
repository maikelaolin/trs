/* 御极录 · 内府 · 珍玩与丹药（本仓库原创，原生 ES Modules，无外部依赖）
 *
 * 契约：meta / init(s) / tick(s) / panel(s) / handle(s, action, payload)
 *
 * 状态边界：自有状态一律落在 s.sys.treasury。
 *   可读取并修改：s.treasury(银两)、s.minxin、s.huangwei、s.attrs.*、s.vitals.*、
 *     s.lifespan、s.harem[].chongai、s.officials 中已有官员的 zhongcheng/qinglian 数值、s.log。
 *   只读：s.countries(done 计数)、s.year、s.month、s.era、s.over、s.idle.length。
 *   不增删/替换 s 的顶层键；不置 s.pending / s.over；不碰其它 s.sys.*；
 *   不 import 引擎与 UI；不调用 localStorage、save()。
 * 面板按钮统一 data-sys="treasury|动作|参数"，参数仅为数字或短英文品第 id。
 *
 * 玩法循环：采买 / 贡使进献 / 征伐缴获 / 把玩摹拓 得珍玩 →
 *   陈设(按月被动) / 把玩 / 赏赐(换宠爱·忠诚·清廉) / 售出；
 *   银两采办药材 → 开炉炼丹(部分须历月) → 月结成丹 → 服用(增益或反噬)；
 *   图鉴收录已录/未录，按品第筛选、翻页。
 */
/* ---------- 通用小工具（自撰） ---------- */
import { stampOf as stamp } from './_stamp.js';
const num = v => { const n = Number(v); return isFinite(n) ? n : 0; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(num(v))));
const rnd = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const pick = a => a[Math.floor(Math.random() * a.length)];
const chance = p => Math.random() < p;
const ok = () => ({ ok: true });
const fail = msg => ({ ok: false, msg });
const okMsg = msg => ({ ok: true, msg });

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ESC[c]);

/* 参数编码：把「槽位/赏赐对象」与珍玩 uid 压进一个纯数字 payload
 * payload = a * BASE + uid（a 为 slot 0..2 或 tcode；uid 为模块内自增小整数） */
const BASE = 10000000;
function pair(p) {
  const n = num(p);
  if (!isFinite(n) || n < 0) return { a: 0, uid: -1 };
  return { a: Math.floor(n / BASE), uid: Math.floor(n % BASE) };
}
const at = p => Math.floor(num(p));

function note(s, msg, cls) {
  if (!Array.isArray(s.log)) return;
  s.log.push({ t: stamp(s), msg: String(msg), cls: cls || '' });
  if (s.log.length > 240) s.log.shift();
}
function jot(T, msg) {
  T.journal.unshift(String(msg));
  if (T.journal.length > 8) T.journal.pop();
}

/* ---------- 品第（自撰等第名与释义） ---------- */
const GRADES = [
  { id: 'chang', name: '常品', note: '府库常蓄，工致而未奇', gift: 4 },
  { id: 'jia',   name: '佳品', note: '材美工良，足供清赏', gift: 7 },
  { id: 'zhen',  name: '珍品', note: '罕觏之器，价重一时', gift: 10 },
  { id: 'jue',   name: '绝品', note: '旷世所珍，镇府之宝', gift: 14 }
];
const GRADE_BY = {};
GRADES.forEach(g => { GRADE_BY[g.id] = g; });
const gradeName = id => (GRADE_BY[id] ? GRADE_BY[id].name : '常品');
const gradeGift = id => (GRADE_BY[id] ? GRADE_BY[id].gift : 4);

/* ---------- 珍玩库：22 件，名目、条目文案、买价、被动增益皆本作自撰 ----------
 * eff 为「陈设时每月」的小幅被动：皇威/民心/欢愉/康健/文学/才艺/德行/武艺/体能/精力，逐项 clamp。
 * 涉及 0..100 量表(民心/欢愉/康健)者每项不超过 ±2，0..999/1000 量表者不超过 ±3。 */
const GEMS = [
  { id: 'chenniyan',    name: '澄泥蟠螭砚',   grade: 'chang', kind: '砚',   price: 26,  desc: '出汾水涧底，泥细如脂，蓄墨经宿不涸，砚首蟠螭一钮。', eff: { wenxue: 1 } },
  { id: 'qinglianzhan', name: '青瓷莲瓣盏',   grade: 'chang', kind: '瓷',   price: 24,  desc: '釉色雨过天青，盏心刻莲瓣一周，注水视之若浮。',       eff: { kuaile: 1 } },
  { id: 'zhuru',        name: '湘竹天然如意', grade: 'chang', kind: '竹木', price: 22,  desc: '取湘妃竹一握，节理天成，不假雕饰而自有风致。',       eff: { daode: 1 } },
  { id: 'boshanlu',     name: '错金博山炉',   grade: 'chang', kind: '香器', price: 38,  desc: '炉盖镂作层峦，焚香时烟自峰隙袅出，如云生袖底。',     eff: { kuaile: 1, jiankang: 1 } },
  { id: 'guhuaiqi',     name: '古槐纹楸枰',   grade: 'chang', kind: '棋具', price: 30,  desc: '枰面纹理盘曲如云，落子声沉而不噪，可消永昼。',       eff: { caiyi: 1 } },

  { id: 'duanxiyan',    name: '端溪紫云砚',   grade: 'jia',   kind: '砚',   price: 78,  desc: '石色紫而润，叩之如击清磬，发墨而不损毫。',           eff: { wenxue: 2 } },
  { id: 'yangzhibi',    name: '羊脂谷纹玉璧', grade: 'jia',   kind: '玉',   price: 96,  desc: '脂白无瑕，肉好相若，云是古者礼天之器。',             eff: { huangwei: 2 } },
  { id: 'xishanjuan',   name: '溪山行旅图卷', grade: 'jia',   kind: '画卷', price: 88,  desc: '绢本水墨，写层岩仄径、行旅二三，笔意荒寒。',         eff: { wenxue: 1, caiyi: 1 } },
  { id: 'kumuguqin',    name: '太古枯木琴',   grade: 'jia',   kind: '古琴', price: 108, desc: '桐面梓底，断纹如梅，抚之声沉而韵远。',               eff: { caiyi: 2 } },
  { id: 'jiangshanhu',  name: '南海绛珊瑚',   grade: 'jia',   kind: '珊瑚', price: 84,  desc: '枝柯三歧，色若凝血，植于玳瑁之座，光照一室。',       eff: { kuaile: 2 } },
  { id: 'longnaoxiang', name: '龙脑瑞脑香',   grade: 'jia',   kind: '异香', price: 66,  desc: '树脂凝块，爇之一室清芬，经月不散。',                 eff: { jiankang: 1, kuaile: 1 } },
  { id: 'taotieding',   name: '饕餮纹古铜鼎', grade: 'jia',   kind: '鼎',   price: 116, desc: '三足两耳，腹铸兽面，款识漫灭莫可辨。',               eff: { huangwei: 1, minxin: 1 } },

  { id: 'lantianshan',  name: '蓝田云纹玉山', grade: 'zhen',  kind: '玉',   price: 210, desc: '就玉璞之势琢为峰峦，云气缭绕其间，重不盈握。',       eff: { huangwei: 2, daode: 1 } },
  { id: 'liujinping',   name: '鎏金缠枝莲银瓶', grade: 'zhen', kind: '金银器', price: 190, desc: '锤揲成薄胎，缠枝莲纹细如游丝，举之若空。',           eff: { minxin: 2, caiyi: 1 } },
  { id: 'xingsujing',   name: '星宿纹古铜镜', grade: 'zhen',  kind: '铜镜', price: 178, desc: '背列二十八宿，光可鉴发，叩之清越。',                 eff: { jiankang: 2, wenxue: 1 } },
  { id: 'luoshenjuan',  name: '洛川神赋绢卷', grade: 'zhen',  kind: '画卷', price: 236, desc: '设色婉丽，写洛川之神，衣带当风，若有微波。',         eff: { caiyi: 2, kuaile: 1 } },
  { id: 'jiaoyeqin',    name: '蕉叶雷纹古琴', grade: 'zhen',  kind: '古琴', price: 224, desc: '琴身作蕉叶式，岳山嵌玉，音清而越，余响甚长。',       eff: { wenxue: 1, caiyi: 2 } },
  { id: 'bixibei',      name: '碧犀荷叶杯',   grade: 'zhen',  kind: '角器', price: 168, desc: '犀角雕作荷叶式，盛酒则色味俱清，暑月尤宜。',         eff: { jiankang: 2, kuaile: 1 } },

  { id: 'cangbigui',    name: '苍璧谷纹大圭', grade: 'jue',   kind: '玉',   price: 420, desc: '苍玉琢璧，谷纹密布，相传古者祀天所执，望之肃然。',   eff: { huangwei: 3, daode: 1 } },
  { id: 'jiumuding',    name: '九牧贡金宝鼎', grade: 'jue',   kind: '鼎',   price: 480, desc: '旧云九州之牧贡金共铸，气象沉雄，镇之内府。',         eff: { minxin: 2, huangwei: 2 } },
  { id: 'yeguangbei',   name: '夜光常满杯',   grade: 'jue',   kind: '奇珍', price: 380, desc: '白玉为杯，注酒则夜生微光，饮之若不尽。',             eff: { kuaile: 2, jiankang: 2 } },
  { id: 'wuxianqin',    name: '无弦太古琴',   grade: 'jue',   kind: '古琴', price: 360, desc: '琴不设弦，寄意而已，抚之令人忘忧。',                 eff: { caiyi: 3, kuaile: 1 } }
];
const GEM_BY = {};
GEMS.forEach(g => { GEM_BY[g.id] = g; });
const gem = id => GEM_BY[id] || null;

/* ---------- 丹药炉：10 方，名目、文案、药效皆本作自撰 ----------
 * herb 药材份数 / cost 国库银两(万两) / months 炼制月数(0 即成) / eff 服效 / risk 反噬(概率) / warn 警示。 */
const RECIPES = [
  { id: 'peiyuan',    name: '培元固本丹', kind: '补益', desc: '合参、术、茯苓慢火收膏，专补元气。',           herb: 2, cost: 22, months: 1, eff: { jiankang: 18 } },
  { id: 'huili',      name: '回力散',     kind: '提神', desc: '以蜜和五味子、黄芪，研末即成，最解困乏。',     herb: 1, cost: 12, months: 0, eff: { tili: 34 } },
  { id: 'yishou',     name: '颐寿丹',     kind: '延寿', desc: '取松脂、灵芝、茯神，九蒸九晒乃丸，云可益算。', herb: 3, cost: 44, months: 2, eff: { lifespan: 2, jiankang: 4 } },
  { id: 'qizhi',      name: '启智聪明丸', kind: '益智', desc: '远志、菖蒲、龙眼肉为丸，谓能开卷有得。',       herb: 2, cost: 30, months: 1, eff: { wenxue: 9 } },
  { id: 'jiangu',     name: '健骨丹',     kind: '强身', desc: '杜仲、续断、骨碎补合炼，筋力为之充。',         herb: 2, cost: 28, months: 1, eff: { tineng: 9, tili: 8 } },
  { id: 'yangyan',    name: '养荣丹',     kind: '养颜', desc: '益母、当归、白蜜调匀，久服容色润泽。',         herb: 2, cost: 26, months: 1, eff: { caiyi: 8, kuaile: 3 } },
  { id: 'anshen',     name: '安神香丸',   kind: '安神', desc: '朱砂少许合酸枣仁、柏子，夜含一枚。',           herb: 1, cost: 18, months: 1, eff: { kuaile: 7, jiankang: 6 } },
  { id: 'qizhen',     name: '七珍养荣丸', kind: '全补', desc: '集七味平和之品，文火久炼，补而不燥。',         herb: 4, cost: 52, months: 3, eff: { jiankang: 12, tili: 20, kuaile: 4 } },
  { id: 'zhuangyuan', name: '壮元烈丹',   kind: '峻剂', desc: '附子、硫黄、鹿茸猛火急炼，药性至烈。',         herb: 3, cost: 36, months: 2, eff: { wuyi: 14, tili: 22 },
    warn: '药性峻烈，服之恐损元气', risk: { p: 0.35, eff: { jiankang: -14, lifespan: -1 }, text: '药毒骤发，身体为之不豫。' } },
  { id: 'wangyou',    name: '忘忧丹',     kind: '峻剂', desc: '合曼陀罗花、琥珀，服之陶然忘忧。',             herb: 2, cost: 22, months: 1, eff: { kuaile: 18 },
    warn: '久饵令人倦勤，物议或起', risk: { p: 0.30, eff: { jiankang: -8, minxin: -2 }, text: '沉湎忘返，倦勤废事，物议稍起。' } }
];
const RECIPE_BY = {};
RECIPES.forEach(r => { RECIPE_BY[r.id] = r; });
const recipe = id => RECIPE_BY[id] || null;

/* 效果名对照（面板/日志展示用） */
const EFF_NAME = {
  treasury: '库银', minxin: '民心', huangwei: '皇威', tili: '精力', jiankang: '康健',
  kuaile: '欢愉', wenxue: '文学', wuyi: '武艺', caiyi: '才艺', daode: '德行',
  tineng: '体能', lifespan: '寿算'
};
const effText = eff => Object.keys(eff || {})
  .map(k => (EFF_NAME[k] || k) + (eff[k] >= 0 ? '+' : '') + eff[k]).join(' · ');

/* 品第权重：市面 / 贡使 / 缴获 */
const W_MARKET = [40, 32, 20, 8];
const W_TRIBUTE = [18, 34, 32, 16];
const W_SEIZE = [10, 28, 38, 24];
function pickGem(w) {
  const total = w[0] + w[1] + w[2] + w[3];
  let gi = 0, acc = 0, r = Math.random() * total;
  for (; gi < 4; gi++) { acc += w[gi]; if (r < acc) break; }
  gi = Math.min(gi, 3);
  const pool = GEMS.filter(g => g.grade === GRADES[gi].id);
  return pool.length ? pick(pool) : pick(GEMS);
}

/* ---------- 对既有字段的安全改动（逐项 clamp，国库始终不为负） ---------- */
function gain(s, key, v) {
  const d = num(v);
  if (!d) return;
  switch (key) {
    case 'treasury':  s.treasury = Math.max(0, num(s.treasury) + d); break;
    case 'minxin':    s.minxin = clamp(num(s.minxin) + d, 0, 100); break;
    case 'huangwei':  s.huangwei = clamp(num(s.huangwei) + d, 0, 999); break;
    case 'tili':      if (s.vitals) s.vitals.tili = clamp(num(s.vitals.tili) + d, 0, 999); break;
    case 'jiankang':  if (s.vitals) s.vitals.jiankang = clamp(num(s.vitals.jiankang) + d, 0, 100); break;
    case 'kuaile':    if (s.vitals) s.vitals.kuaile = clamp(num(s.vitals.kuaile) + d, 0, 100); break;
    case 'lifespan':  s.lifespan = clamp(num(s.lifespan) + d, 18, 220); break;
    default:
      if (s.attrs && Object.prototype.hasOwnProperty.call(s.attrs, key)) {
        s.attrs[key] = clamp(num(s.attrs[key]) + d, 0, 1000);
      }
  }
}
function applyEff(s, eff) {
  if (!eff) return;
  Object.keys(eff).forEach(k => gain(s, k, eff[k]));
}
function spend(s, n) {
  if (num(s.treasury) < n) return false;
  s.treasury = Math.max(0, num(s.treasury) - n);
  return true;
}

/* ---------- 实例容器辅助 ---------- */
function makeOffer(T) {
  const g = pickGem(W_MARKET);
  return { uid: T.seq++, defId: g.id, price: Math.max(8, Math.round(g.price * rnd(90, 118) / 100)) };
}
function rollMarket(T, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(makeOffer(T));
  return out;
}
function giveGem(T, g) {
  const inst = { uid: T.seq++, defId: g.id };
  T.owned.push(inst);
  T.seen[g.id] = true;
  return inst;
}
const ownedIndex = (T, uid) => T.owned.findIndex(x => x.uid === uid);
function displayHas(T, uid) { return T.display.some(d => d && d.uid === uid); }
const doneCount = s => (Array.isArray(s.countries) ? s.countries : []).filter(c => c && c.done).length;

/* 赏赐对象：只改数值，不增删 harem 元素、不改 officials 键集合 */
const haremList = s => (Array.isArray(s.harem) ? s.harem : []);
const officialPosts = s => (s.officials && typeof s.officials === 'object') ? Object.keys(s.officials) : [];
function grantConsort(c, gift) {
  c.chongai = clamp(num(c.chongai) + gift, 0, 100);
  return (c.name || '某宫眷') + '（宠爱 +' + gift + '）';
}
function grantOfficial(o, gift) {
  const q = Math.ceil(gift * 0.6);
  o.zhongcheng = clamp(num(o.zhongcheng) + gift, 1, 100);
  o.qinglian = clamp(num(o.qinglian) + q, 1, 100);
  return (o.name || '某臣') + '（忠诚 +' + gift + ' · 清廉 +' + q + '）';
}

/* ---------- 生命周期 ---------- */
export const meta = {
  id: 'treasury',
  name: '内府 · 珍玩与丹药',
  desc: '采买进献、抄没战获以蓄珍玩，陈设把玩、赏赐售出以通其流；采药开炉，历月成丹，服之补益或反噬。'
};

export function init(s) {
  s.sys = s.sys || {};
  const T = {
    lastMonth: -1,          /* 月结去重守卫 */
    seq: 1,                 /* 模块内自增实例号 */
    owned: [],              /* 已得珍玩实例 { uid, defId } */
    display: [null, null, null], /* 三陈设槽：null 或 { uid, defId } */
    market: [],             /* 在售 { uid, defId, price } */
    furnace: [],            /* 丹炉 { uid, defId, left }；left=0 即成丹可服 */
    herbs: 6,               /* 药材份数 */
    seen: {},               /* 图鉴：defId -> true（曾得即录） */
    seized: 0,              /* 已抄没的平邦数（对应 countries.done 计数） */
    grade: 'all',           /* 图鉴筛选：all / chang / jia / zhen / jue */
    page: 0,                /* 图鉴页码 */
    journal: []             /* 内府簿录 */
  };
  s.sys.treasury = T;
  T.market = rollMarket(T, 4);
  giveGem(T, pickGem([70, 30, 0, 0]));   /* 开局旧藏一件，免库与图鉴全空 */
  jot(T, '内府初立：造册登簿，珍玩、药材各有所司。');
}

/* 兼容旧存档：缺则 init，并对可能缺失的新字段逐项补齐（不改 s 顶层键） */
function ensure(s) {
  s.sys = s.sys || {};
  if (!s.sys.treasury) init(s);
  const T = s.sys.treasury;
  if (!Array.isArray(T.owned)) T.owned = [];
  if (!Array.isArray(T.market)) T.market = [];
  if (!Array.isArray(T.furnace)) T.furnace = [];
  if (!Array.isArray(T.journal)) T.journal = [];
  if (!Array.isArray(T.display)) T.display = [null, null, null];
  while (T.display.length < 3) T.display.push(null);
  if (T.display.length > 3) T.display.length = 3;
  if (!T.seen || typeof T.seen !== 'object') T.seen = {};
  if (typeof T.seq !== 'number') T.seq = 1;
  if (typeof T.herbs !== 'number') T.herbs = 0;
  if (typeof T.seized !== 'number') T.seized = 0;
  if (typeof T.lastMonth !== 'number') T.lastMonth = -1;
  if (typeof T.page !== 'number') T.page = 0;
  if (T.grade !== 'all' && !GRADE_BY[T.grade]) T.grade = 'all';
  return T;
}

/* 每月结算：去重 → 炼制倒计时 → 陈设被动 → (非 over)随机上新 + 贡使进献 */
export function tick(s) {
  const T = ensure(s);
  const cur = s.year * 12 + s.month;
  if (T.lastMonth === cur) return;
  T.lastMonth = cur;

  /* 1. 炼制倒计时：新成之丹记一笔 */
  T.furnace.forEach(f => {
    if (f.left > 0) {
      f.left--;
      if (f.left === 0) {
        const r = recipe(f.defId);
        note(s, '［内府］' + (r ? r.name : '丹') + '炼成，可即服用。', 'good');
        jot(T, '丹炉告成：' + (r ? r.name : '佚方') + '。');
      }
    }
  });

  /* 2. 陈设被动：每月按品第小幅增益（确定性，over 亦照常结算） */
  T.display.forEach(inst => {
    if (!inst) return;
    const g = gem(inst.defId);
    if (g) applyEff(s, g.eff);
  });

  /* 3. 驾崩之后不再做随机推演 */
  if (s.over) return;

  /* 随机上新：每月约三成半替换一件，市面常保 3~5 件 */
  if (T.market.length === 0) T.market.push(makeOffer(T));
  else if (chance(0.35)) T.market[rnd(0, T.market.length - 1)] = makeOffer(T);
  while (T.market.length < 3) T.market.push(makeOffer(T));
  if (T.market.length < 5 && chance(0.25)) T.market.push(makeOffer(T));

  /* 贡使进献：月结小概率，或献珍玩、或献药材 */
  if (chance(0.12)) {
    if (chance(0.7)) {
      const g = pickGem(W_TRIBUTE);
      giveGem(T, g);
      note(s, '［内府］远邦贡使入朝，进献「' + g.name + '」（' + gradeName(g.grade) + '）。', 'good');
      jot(T, '贡使进献：' + g.name + '。');
    } else {
      const n = rnd(2, 5);
      T.herbs += n;
      note(s, '［内府］贡使进道地药材 ' + n + ' 份，付丹房收贮。', 'good');
      jot(T, '贡使进药材 ' + n + ' 份。');
    }
  }
}

/* ---------- 动作 ---------- */
function doBuy(s, T, p) {
  const i = at(p);
  const o = T.market[i];
  if (!o || o.uid == null) return fail('市面已无此货，请刷新或另择。');
  const g = gem(o.defId);
  if (!g) return fail('货籍有误，此物不可考。');
  if (!spend(s, o.price)) return fail('府库不足，采买需 ' + o.price + ' 万两。');
  T.market.splice(i, 1);
  giveGem(T, g);
  note(s, '［内府］采买「' + g.name + '」（' + gradeName(g.grade) + '），费 ' + o.price + ' 万两。', 'good');
  jot(T, '采买入藏：' + g.name + '，费 ' + o.price + ' 万两。');
  return okMsg('已得「' + g.name + '」。');
}

function doRefresh(s, T) {
  if (!spend(s, 14)) return fail('府库不足，刷新市面需 14 万两。');
  T.market = rollMarket(T, 4);
  note(s, '［内府］重张内府采买之市，牙人另呈四件新货。');
  jot(T, '刷新市面，新货四件。');
  return ok();
}

function doBuyHerb(s, T) {
  if (!spend(s, 18)) return fail('府库不足，采办药材需 18 万两。');
  T.herbs += 6;
  note(s, '［内府］遣人采办道地药材六份，付丹房收贮。');
  jot(T, '采办药材六份。');
  return ok();
}

function doSeize(s, T) {
  const can = doneCount(s) - T.seized;
  if (can <= 0) return fail('暂无新平之邦可抄没，须待王师奏凯。');
  const g = pickGem(W_SEIZE);
  T.seized++;
  giveGem(T, g);
  note(s, '［内府］抄没战获，得「' + g.name + '」（' + gradeName(g.grade) + '）入藏。', 'good');
  jot(T, '抄没战获：' + g.name + '。');
  return okMsg('抄没得「' + g.name + '」。');
}

function doEquip(s, T, p) {
  const { a: slot, uid } = pair(p);
  if (!(slot >= 0 && slot < 3)) return fail('陈设槽位不明（当为甲、乙、丙三槽）。');
  const i = ownedIndex(T, uid);
  if (i < 0) return fail('库中无此珍玩（陈设中者须先卸下）。');
  const inst = T.owned.splice(i, 1)[0];
  const g = gem(inst.defId);
  const old = T.display[slot];
  if (old) T.owned.push(old);            /* 换下者退回库中 */
  T.display[slot] = inst;
  const nm = g ? g.name : '珍玩';
  const oldNm = old && gem(old.defId) ? gem(old.defId).name : '';
  note(s, '［内府］以「' + nm + '」陈于' + ['甲', '乙', '丙'][slot] + '槽' +
    (oldNm ? '，换下「' + oldNm + '」归库' : '') + '，此后每月按其品第生效。', 'good');
  jot(T, '陈设' + ['甲', '乙', '丙'][slot] + '槽：' + nm + '。');
  return ok();
}

function doUnequip(s, T, p) {
  const slot = at(p);
  if (!(slot >= 0 && slot < 3) || !T.display[slot]) return fail('此槽本无陈设。');
  const inst = T.display[slot];
  T.display[slot] = null;
  T.owned.push(inst);
  const g = gem(inst.defId);
  note(s, '［内府］撤' + ['甲', '乙', '丙'][slot] + '槽陈设「' + (g ? g.name : '珍玩') + '」，归库收贮。');
  jot(T, '撤' + ['甲', '乙', '丙'][slot] + '槽陈设。');
  return ok();
}

function doAdmire(s, T, p) {
  const uid = at(p);
  const inOwned = ownedIndex(T, uid) >= 0;
  if (!inOwned && !displayHas(T, uid)) return fail('内府无此珍玩可供把玩。');
  let inst = T.owned.find(x => x.uid === uid);
  if (!inst) inst = T.display.find(d => d && d.uid === uid);
  const g = gem(inst.defId);
  if (!g) return fail('此物无可考之目。');
  T.seen[g.defId || g.id] = true;
  const joy = gradeGift(g.grade) >= 10 ? 3 : 2;
  gain(s, 'kuaile', joy);
  gain(s, 'wenxue', 1);
  gain(s, 'tili', -2);
  note(s, '［内府］把玩「' + g.name + '」，' + g.kind + '之趣会心，欢愉稍长、学问微进。', 'good');
  /* 把玩偶有摹拓：令尚方仿造一件入藏（亦为获取途径之一） */
  if (chance(0.18)) {
    const copy = pickGem([60, 40, 0, 0]);
    giveGem(T, copy);
    note(s, '［内府］把玩有得，命尚方摹造「' + copy.name + '」一件入藏。', 'good');
    jot(T, '把玩摹拓：得 ' + copy.name + '。');
    return okMsg('把玩会心，尚方摹得「' + copy.name + '」。');
  }
  jot(T, '把玩：' + g.name + '。');
  return ok();
}

function doSell(s, T, p) {
  const uid = at(p);
  const i = ownedIndex(T, uid);
  if (i < 0) return fail('此物不在库中（陈设中者须先卸下方可售出）。');
  const g = gem(T.owned[i].defId);
  if (!g) return fail('货籍有误。');
  const back = Math.max(1, Math.round(g.price * 0.6));
  T.owned.splice(i, 1);
  gain(s, 'treasury', back);
  note(s, '［内府］售出「' + g.name + '」，得 ' + back + ' 万两入库。', 'good');
  jot(T, '售出：' + g.name + '，得 ' + back + ' 万两。');
  return okMsg('售出得 ' + back + ' 万两。');
}

function doGrant(s, T, p) {
  const { a: tcode, uid } = pair(p);
  const i = ownedIndex(T, uid);
  if (i < 0) return fail('库中无此珍玩可赐（陈设中者须先卸下）。');
  const g = gem(T.owned[i].defId);
  if (!g) return fail('货籍有误。');
  const gift = gradeGift(g.grade);
  let desc = '';
  if (tcode === 1) {                       /* 掖庭：择宠爱最薄者 */
    const hs = haremList(s);
    if (!hs.length) return fail('宫中尚无妃嫔可赐。');
    let bi = 0;
    for (let k = 1; k < hs.length; k++) if (num(hs[k].chongai) < num(hs[bi].chongai)) bi = k;
    desc = grantConsort(hs[bi], gift);
  } else if (tcode === 2) {                /* 朝臣：择忠诚最薄者 */
    const posts = officialPosts(s);
    if (!posts.length) return fail('朝中尚无官员可赐。');
    let bi = 0;
    for (let k = 1; k < posts.length; k++) {
      if (num(s.officials[posts[k]].zhongcheng) < num(s.officials[posts[bi]].zhongcheng)) bi = k;
    }
    desc = grantOfficial(s.officials[posts[bi]], gift);
  } else if (tcode >= 1000 && tcode < 2000) {   /* 指定第 i 位宫眷 */
    const c = haremList(s)[tcode - 1000];
    if (!c) return fail('宫中无此宫眷。');
    desc = grantConsort(c, gift);
  } else if (tcode >= 2000 && tcode < 3000) {   /* 指定第 i 位职官 */
    const post = officialPosts(s)[tcode - 2000];
    if (!post || !s.officials[post]) return fail('朝中无此职官。');
    desc = grantOfficial(s.officials[post], gift);
  } else {
    return fail('赏赐对象不明。');
  }
  T.owned.splice(i, 1);
  note(s, '［内府］以「' + g.name + '」（' + gradeName(g.grade) + '）赐 ' + desc + '。', 'good');
  jot(T, '赏赐：' + g.name + ' → ' + desc + '。');
  return okMsg('已赐 ' + desc + '。');
}

function doBrew(s, T, p) {
  const i = at(p);
  const r = RECIPES[i];
  if (!r) return fail('丹房无此丹方。');
  if (T.herbs < r.herb) return fail('药材不足，炼「' + r.name + '」需 ' + r.herb + ' 份。');
  if (!spend(s, r.cost)) return fail('府库不足，开炉需 ' + r.cost + ' 万两。');
  T.herbs -= r.herb;
  T.furnace.push({ uid: T.seq++, defId: r.id, left: r.months });
  note(s, '［内府］开炉炼「' + r.name + '」，耗药材 ' + r.herb + ' 份、国库银两 ' + r.cost + ' 万两，' +
    (r.months > 0 ? '约历 ' + r.months + ' 月可成。' : '顷刻即成，可即服用。'));
  jot(T, '开炉：' + r.name + '（' + (r.months > 0 ? '历 ' + r.months + ' 月' : '即成') + '）。');
  return ok();
}

function doTake(s, T, p) {
  const uid = at(p);
  const i = T.furnace.findIndex(f => f.uid === uid);
  if (i < 0) return fail('丹炉中并无此丹。');
  const f = T.furnace[i];
  if (f.left > 0) return fail('此丹尚在火候，须待 ' + f.left + ' 月后乃成。');
  const r = recipe(f.defId);
  if (!r) return fail('丹方散佚，无从服用。');
  T.furnace.splice(i, 1);
  applyEff(s, r.eff);
  note(s, '［内府］服「' + r.name + '」：' + effText(r.eff) + '。', 'good');
  let extra = '';
  if (r.risk && chance(r.risk.p)) {
    applyEff(s, r.risk.eff);
    note(s, '［内府］' + r.risk.text, 'bad');
    extra = '（药性反噬）';
  }
  jot(T, '服用：' + r.name + extra + '。');
  return okMsg('已服「' + r.name + '」' + extra + '。');
}

function totalPages(T) {
  const list = GEMS.filter(g => T.grade === 'all' || g.grade === T.grade);
  return Math.max(1, Math.ceil(list.length / 6));
}

export function handle(s, action, payload) {
  const T = ensure(s);
  const p = payload == null ? '' : payload;
  switch (action) {
    case 'buy':     return doBuy(s, T, p);
    case 'refresh': return doRefresh(s, T);
    case 'buyherb': return doBuyHerb(s, T);
    case 'seize':   return doSeize(s, T);
    case 'equip':   return doEquip(s, T, p);
    case 'unequip': return doUnequip(s, T, p);
    case 'admire':  return doAdmire(s, T, p);
    case 'sell':    return doSell(s, T, p);
    case 'grant':   return doGrant(s, T, p);
    case 'brew':    return doBrew(s, T, p);
    case 'take':    return doTake(s, T, p);
    case 'filter': {
      const g = String(p);
      if (g === 'all' || GRADE_BY[g]) { T.grade = g; T.page = 0; return ok(); }
      if (/^\d+$/.test(g)) {
        const ids = ['all'].concat(GRADES.map(x => x.id));
        if (ids[Number(g)]) { T.grade = ids[Number(g)]; T.page = 0; return ok(); }
      }
      return fail('无此品第可筛选。');
    }
    case 'page': {
      const tp = totalPages(T);
      T.page = clamp(at(p), 0, tp - 1);
      return ok();
    }
    case 'prev': { T.page = Math.max(0, (T.page || 0) - 1); return ok(); }
    case 'next': { T.page = Math.min(totalPages(T) - 1, (T.page || 0) + 1); return ok(); }
    default: return fail('内府不承此令：' + action);
  }
}

/* ---------- 面板：陈设槽 → 珍玩库 → 丹药炉 → 图鉴 ---------- */
export function panel(s) {
  const T = ensure(s);
  const btn = (act, arg, label, cls) =>
    '<button class="btn small' + (cls ? ' ' + cls : '') + '" data-sys="treasury|' + act + '|' + esc(arg) + '">' +
    esc(label) + '</button>';
  const slotName = k => ['甲', '乙', '丙'][k] || '?';
  let h = '';

  /* 总览 */
  const shown = GEMS.filter(g => T.seen[g.id]).length;
  h += '<div class="sys-block"><div class="sys-title">内府 · 财政</div>' +
    '<p class="sys-desc">珍玩可陈设（按月生利）、把玩、赏赐、售出；药材开炉炼丹，历月成丹服用。' +
    '府库只是数目，内府所蓄方是实物。</p>' +
    '<div class="sys-tags">' +
      '<span class="sys-tag"><b>库银</b> ' + Math.round(num(s.treasury)) + ' 万</span>' +
      '<span class="sys-tag"><b>药材</b> ' + T.herbs + ' 份</span>' +
      '<span class="sys-tag"><b>在库</b> ' + T.owned.length + ' 件</span>' +
      '<span class="sys-tag"><b>陈设</b> ' + T.display.filter(Boolean).length + '/3</span>' +
      '<span class="sys-tag"><b>图鉴</b> ' + shown + '/' + GEMS.length + '</span>' +
      '<span class="sys-tag"><b>可抄没</b> ' + Math.max(0, doneCount(s) - T.seized) + ' 件</span>' +
    '</div></div>';

  /* 一 · 内府陈设 */
  h += '<div class="sys-block"><div class="sys-title">一 · 内府陈设（三槽）</div>' +
    '<p class="sys-desc">陈设之珍，每月月结按品第略增皇威、民心、康健、学问等；' +
    '于下方珍玩库点「陈甲／陈乙／陈丙」即可置入指定槽，槽满则换下者归库。</p><div class="sys-scroll">';
  for (let k = 0; k < 3; k++) {
    const inst = T.display[k];
    const g = inst ? gem(inst.defId) : null;
    h += '<div class="sys-row"><span class="sys-row-t">' + slotName(k) + '槽</span><span style="flex:1">' +
      (g ? '<b>' + esc(g.name) + '</b>（' + esc(gradeName(g.grade)) + ' · ' + esc(g.kind) + '）· 每月 ' + esc(effText(g.eff))
         : '<span class="sys-empty">虚位以待，尚无陈设。</span>') +
      '</span>' + (g ? btn('unequip', k, '卸下', 'ghost') : '') + '</div>';
  }
  h += '</div></div>';

  /* 二 · 珍玩库（含采买市面） */
  h += '<div class="sys-block"><div class="sys-title">二 · 珍玩库（' + T.owned.length + ' 件）</div>' +
    '<p class="sys-desc">把玩赏鉴、陈设生利、赏赐结恩、售出回帑；每得一件即录入图鉴。</p><div class="sys-scroll">';
  if (!T.owned.length) h += '<p class="sys-empty">库中暂无珍玩，可于下方市面采买，或待贡使进献、王师抄没。</p>';
  T.owned.forEach(inst => {
    const g = gem(inst.defId);
    if (!g) return;
    h += '<div class="sys-row"><span class="sys-row-t">' + esc(gradeName(g.grade)) + '</span>' +
      '<span style="flex:1"><b>' + esc(g.name) + '</b> · ' + esc(g.kind) + ' · ' + esc(g.desc) +
      '<br><span style="font-size:11px;color:var(--ink-mute)">陈设每月 ' + esc(effText(g.eff)) + '</span></span></div>' +
      '<div class="sys-actions">' +
        btn('admire', inst.uid, '把玩') +
        btn('equip', 0 * BASE + inst.uid, '陈甲') +
        btn('equip', 1 * BASE + inst.uid, '陈乙') +
        btn('equip', 2 * BASE + inst.uid, '陈丙') +
        btn('grant', 1 * BASE + inst.uid, '赐掖庭') +
        btn('grant', 2 * BASE + inst.uid, '赐朝臣') +
        btn('sell', inst.uid, '售出·' + Math.round(g.price * 0.6) + '万', 'ghost') +
      '</div>';
  });
  h += '</div></div>';

  /* 采买市面 */
  h += '<div class="sys-block"><div class="sys-title">内府采买 · 市面</div>' +
    '<p class="sys-desc">每月或有新货自行上呈；亦可耗帑刷新。买价随行就市，略高于定价。</p><div class="sys-scroll">';
  if (!T.market.length) h += '<p class="sys-empty">市面已空，可耗 14 万两刷新，或待下月牙人送货。</p>';
  T.market.forEach((o, i) => {
    const g = gem(o.defId);
    if (!g) return;
    h += '<div class="sys-row"><span class="sys-row-t">' + esc(gradeName(g.grade)) + '</span>' +
      '<span style="flex:1"><b>' + esc(g.name) + '</b> · ' + esc(g.kind) + ' · ' + esc(g.desc) +
      '<br><span style="font-size:11px;color:var(--ink-mute)">每月 ' + esc(effText(g.eff)) + '</span></span>' +
      '<span>' + btn('buy', i, '采买·' + o.price + '万') + '</span></div>';
  });
  h += '</div><div class="sys-actions">' +
    btn('refresh', 0, '刷新市面·14万') +
    btn('buyherb', 0, '采办药材·18万') +
    btn('seize', 0, '抄没战获') +
    '</div></div>';

  /* 三 · 丹药炉 */
  h += '<div class="sys-block"><div class="sys-title">三 · 丹药炉</div>' +
    '<p class="sys-desc">药材 ' + T.herbs + ' 份。炼丹耗药材与国库银两，部分丹方须历月乃成（月结推进）；' +
    '带「峻剂」者药性偏烈，服之或有反噬。</p><div class="sys-scroll">';
  if (!T.furnace.length) h += '<p class="sys-empty">丹炉尚空，可于下方择方开炉。</p>';
  T.furnace.forEach(f => {
    const r = recipe(f.defId);
    const nm = r ? r.name : '佚方';
    h += '<div class="sys-row"><span class="sys-row-t">' + (f.left > 0 ? '在制' : '已成') + '</span>' +
      '<span style="flex:1"><b>' + esc(nm) + '</b> · ' +
      (f.left > 0 ? '尚余 ' + f.left + ' 月火候' : '火候已足，可即服用') +
      (r ? ' · 服效 ' + esc(effText(r.eff)) : '') + '</span>' +
      (f.left > 0 ? '' : btn('take', f.uid, '服用')) + '</div>';
  });
  h += '</div><div class="sys-scroll">';
  RECIPES.forEach((r, i) => {
    h += '<div class="sys-row"><span class="sys-row-t">' + esc(r.kind) + '</span>' +
      '<span style="flex:1"><b>' + esc(r.name) + '</b> · ' + esc(r.desc) +
      '<br><span style="font-size:11px;color:var(--ink-mute)">药材 ' + r.herb + ' 份 · 国库银两 ' + r.cost +
      ' 万 · ' + (r.months > 0 ? '历 ' + r.months + ' 月' : '即成') + ' · 服效 ' + esc(effText(r.eff)) +
      (r.warn ? ' · <span style="color:var(--bad)">' + esc(r.warn) + '</span>' : '') + '</span></span>' +
      btn('brew', i, '开炉') + '</div>';
  });
  h += '</div></div>';

  /* 四 · 珍玩图鉴 */
  const list = GEMS.filter(g => T.grade === 'all' || g.grade === T.grade);
  const tp = totalPages(T);
  if (T.page > tp - 1) T.page = tp - 1;
  if (T.page < 0) T.page = 0;
  const rows = list.slice(T.page * 6, T.page * 6 + 6);
  h += '<div class="sys-block"><div class="sys-title">四 · 珍玩图鉴（' + GEMS.filter(g => T.seen[g.id]).length + '/' + GEMS.length + ' 已录）</div>' +
    '<p class="sys-desc">凡采买、进献、抄没、摹拓所得，皆著录于此；未录者仅存品第与名目之阙。</p>' +
    '<div class="sys-tags">' +
      btn('filter', 'all', '全部', T.grade === 'all' ? 'primary' : '') +
      GRADES.map(g => btn('filter', g.id, g.name, T.grade === g.id ? 'primary' : '')).join('') +
    '</div><div class="sys-scroll">';
  if (!rows.length) h += '<p class="sys-empty">此品第下暂无条目。</p>';
  rows.forEach(g => {
    const got = !!T.seen[g.id];
    h += '<div class="sys-row ' + (got ? 'good' : '') + '"><span class="sys-row-t">' + esc(gradeName(g.grade)) + '</span>' +
      '<span style="flex:1">' + (got
        ? '<b>' + esc(g.name) + '</b> · ' + esc(g.kind) + ' · ' + esc(g.desc)
        : '<b>？ ？ ？</b> · 未睹其器，唯知为' + esc(gradeName(g.grade)) + '之属（' + esc(g.kind) + '一类）。') +
      '</span></div>';
  });
  h += '</div><div class="sys-actions">' +
    btn('prev', 1, '上一页', 'ghost');
  for (let pg = 0; pg < tp; pg++) h += btn('page', pg, String(pg + 1), pg === T.page ? 'primary' : 'ghost');
  h += btn('next', 1, '下一页', 'ghost') + '</div></div>';

  /* 内府簿录 */
  h += '<div class="sys-block"><div class="sys-title">内府簿录</div><div class="sys-scroll">';
  if (!T.journal.length) h += '<p class="sys-empty">簿上暂无记录。</p>';
  T.journal.forEach(j => { h += '<div class="sys-row"><span>· ' + esc(j) + '</span></div>'; });
  h += '</div></div>';

  return h;
}
