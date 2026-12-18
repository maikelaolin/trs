/* 御极录 · UI 渲染层（本仓库原创）
 * v2 变更：
 *  - 场景图改为构建期清单，缺图直接渲染 SVG（不再请求 404 地址）
 *  - 状态指标卡 / 御览横条 / 起居注时间轴 / 六部角标 / 地点印章卡 / 效果 chips
 *  - 「已存档」类提示改为轻 toast，决策弹窗补 ESC + 焦点 + ARIA
 *  - 所有表格统一套 .table-wrap，使 sticky 表头生效
 */
import { DATA } from './data.js';
import { Engine as E } from './engine.js';
import { SCENES } from './scenes.js';
import { avatar, resetFaces } from './avatars.js';
import { SCENE_ASSETS } from './scene-assets.js';
import { divider, medallion, rankingPips } from './decor.js';
import { lineChart, radar, summaryBars } from './ending-chart.js';

let S = null;               // 当前游戏状态
let courtTab = 'li';        // 吏/户/礼/兵/刑/工
let placeView = null;       // null=舆图, 'harem'=后宫, 其他=地点 key
let prevVitals = null;      // 上次结算前的状态快照，用于指标卡环比
let lastFocused = null;     // 弹窗关闭后归还焦点
let toastTimer = null;
let modalClosable = true;
let systemTab = 0;          // 万象面板当前选中的系统序号
let densityMode = 'normal'; // 万象信息密度：slim / normal / full
const peakMap = new WeakMap(); // 每局各指标的历史峰值，只用于「破纪录」视觉反馈

const $ = sel => document.querySelector(sel);

/* 地点印章字：程序化「图标」，风格统一、零素材依赖 */
const PLACE_SEALS = {
  study: '书', martial: '武', music: '琴', temple: '佛', hunt: '猎',
  doctor: '医', yipinlou: '楼', lihuayuan: '苑', alchemy: '丹',
  rest: '寝', harem: '宫', xuanzheng: '朝'
};
const PLACE_SUBS = {
  study: '文学', martial: '武艺', music: '才艺', temple: '道德', hunt: '体能',
  doctor: '健康', yipinlou: '访贤', lihuayuan: '快乐', alchemy: '延寿',
  rest: '体力', harem: '妃嫔 · 皇嗣'
};
const QUICK_PLACES = ['study', 'martial', 'music', 'temple', 'hunt', 'doctor',
  'yipinlou', 'lihuayuan', 'alchemy', 'rest', 'harem'];

/* 建筑牌匾在皇宫全景上的落点（百分比坐标，避开主殿与水池） */
const HOTSPOT_POS = {
  study:     [12, 24], martial:  [31, 15], music:    [51, 21], temple: [71, 14], hunt:   [87, 27],
  doctor:    [11, 47], yipinlou: [32, 43], lihuayuan:[52, 44], alchemy:[73, 44],
  rest:      [19, 71], harem:    [46, 69]
};

/* ---------- P3：登基流程 / 性格测试 / 内侍每日奏报 ---------- */
const DIFFICULTIES = [
  { key: 'easy',   name: '新手学童', desc: '国库充盈 · 民心安定', treasury: 1200, minxin: 70, huangwei: 60 },
  { key: 'normal', name: '中级进士', desc: '承平之局 · 收支相抵', treasury: 800,  minxin: 60, huangwei: 50 },
  { key: 'hard',   name: '地狱自虐', desc: '府库空虚 · 人心浮动', treasury: 400,  minxin: 45, huangwei: 35 }
];
const TEMPER_QUESTIONS = [
  { q: '边关急报，蛮族犯境，朕当如何？', opts: [['wu', '整军亲征'], ['wen', '遣使议和'], ['ren', '赈济边民']] },
  { q: '江南大旱，仓廪不足，朕当如何？', opts: [['ren', '开仓赈灾'], ['wu', '加赋筹粮'], ['wen', '命修水利']] },
  { q: '科考放榜，多出寒门，朕当如何？', opts: [['wen', '尽数擢用'], ['wu', '详加考核'], ['ren', '赐帛安抚']] }
];
const TEMPER_RESULT = {
  wen: { name: '文治', desc: '文学 +12 · 才艺 +8', attrs: { wenxue: 12, caiyi: 8 } },
  wu:  { name: '武功', desc: '武艺 +12 · 体能 +10', attrs: { wuyi: 12, tineng: 10 } },
  ren: { name: '仁德', desc: '道德 +12 · 快乐 +8', attrs: { daode: 12 }, vitals: { kuaile: 8 } }
};
const EDICTS = [
  '边关无事，各省奏报如常。', '钦天监夜观星象，宜修文德。',
  '户部呈上收支册，请陛下过目。', '京中传言，一品楼来了位包打听。',
  '太后遣人问安，嘱陛下保重龙体。', '礼部奏：正月将行祭祀大典。',
  '工部请修宫墙，以防秋雨。', '太医院奏，今岁药材已备齐。'
];
let startupStep = 0;
let startupChoices = { era: '元熙', difficulty: 'normal', answers: [], temperament: 'wen' };
let startupVisible = false;
let lastEdictKey = '';
let audiencePost = null;   // 当前出列御前的官员职位

/* 统一出口：给所有表格套滚动容器，让 sticky 表头真正生效 */
function paint(el, html) {
  el.innerHTML = String(html).replace(/<table class="tb">[\s\S]*?<\/table>/g,
    m => '<div class="table-wrap">' + m + '</div>');
}

/* ---------- 场景图 ----------
 * 旧实现把 14 张从未提交的 jpg 写成常量，每次渲染都请求 404 地址
 * （Vite SPA 回退甚至返回 200 的 HTML，只能靠 onerror 兜底）。
 * 现在改为构建期清单：有图用图，无图直接渲染程序化 SVG，零无效请求。
 */
const SCENE_IMGS = SCENE_ASSETS;
const FRAME_CORNERS = '<i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>';

function sceneHTML(name, caption) {
  const src = SCENE_IMGS[name];
  const deco = FRAME_CORNERS + (caption ? '<span class="scene-caption">' + esc(caption) + '</span>' : '');
  if (src) {
    return '<div class="scene-frame" data-scene="' + name + '" data-testid="scene-' + name + '">' +
      '<img src="' + src + '" alt="' + esc(caption || name) + '" loading="lazy" onerror="window.__sceneFallback(this,\'' + name + '\')">' +
      deco + '</div>';
  }
  if (SCENES[name]) {
    return '<div class="scene-frame is-svg" data-scene="' + name + '" data-testid="scene-' + name + '">' +
      '<div class="scene-art">' + SCENES[name](S ? S.period : 1) + '</div>' + deco + '</div>';
  }
  return '';
}
/* 仅在确实配置了位图、但加载失败时才需要 */
window.__sceneFallback = function (img, name) {
  const frame = img.closest ? img.closest('.scene-frame') : img.parentNode;
  if (!frame) return;
  if (SCENES[name]) frame.innerHTML = '<div class="scene-art">' + SCENES[name](S ? S.period : 1) + '</div>' + FRAME_CORNERS;
  else if (img.remove) img.remove();
};

/* ---------- 地点配置 ---------- */
const PLACES = {
  study:     { name: '藏书阁', desc: '汗牛充栋，书香四溢。',       act: 'study',     actLabel: '苦读诗书', effect: '文学↑ · 体力-8' },
  martial:   { name: '习武场', desc: '沙场点兵，刀枪林立。',       act: 'martial',   actLabel: '操练武艺', effect: '武艺↑ · 体力-12' },
  music:     { name: '琴音楼', desc: '丝竹之声，余音绕梁。',       act: 'music',     actLabel: '抚琴弄曲', effect: '才艺↑ · 体力-8' },
  temple:    { name: '佛寺',   desc: '古刹钟声，香烟缭绕。',       act: 'temple',    actLabel: '听经礼佛', effect: '道德↑ · 体力-5' },
  hunt:      { name: '围猎场', desc: '秋高马肥，正是围猎时节。',   act: 'hunt',      actLabel: '纵马围猎', effect: '体能↑ · 体力-15（秋季更佳）' },
  doctor:    { name: '太医院', desc: '药香扑鼻，太医恭候。',       act: 'doctor',    actLabel: '请脉调养', effect: '健康↑ · 每月一次' },
  yipinlou:  { name: '一品楼', desc: '京城第一楼，三教九流汇聚。', act: 'yipinlou',  actLabel: '寻访包打听', effect: '正月/七月现身 · 50万两' },
  lihuayuan: { name: '梨花苑', desc: '梨花院落，笙歌彻夜。',       act: 'lihuayuan', actLabel: '听曲饮酒', effect: '快乐↑ 体力↑ 健康↓ · 20万两' },
  alchemy:   { name: '炼丹房', desc: '丹炉青烟袅袅，炉火纯青。',   act: 'alchemy',   actLabel: '开炉炼丹', effect: '六成几率寿数+1 · 100万两' },
  rest:      { name: '养心殿', desc: '静谧安宁，适合小憩。',       act: 'rest',      actLabel: '小憩片刻', effect: '体力+25' },
  harem:     { name: '后宫',   desc: '三千佳丽，静候君王。' },
  xuanzheng: { name: '宣政殿', desc: '已经下朝了。明日清晨，再来理政。' }
};

/* ---------- 工具 ---------- */
function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* 轻提示：三档语义（bad / good / rare），替代「已存档」这类强弹模态框 */
function toast(msg, kind) {
  const t = $('#toast');
  if (!t || !t.classList) return;
  t.innerHTML = '<span class="toast-mark"></span><span>' + esc(msg) + '</span>';
  t.classList.remove('hidden');
  t.classList.remove('is-bad'); t.classList.remove('is-good'); t.classList.remove('is-rare');
  const cls = kind === true || kind === 'bad' ? 'is-bad'
    : kind === 'good' || kind === 'rare' ? 'is-' + kind : '';
  if (cls) t.classList.add(cls);
  if (typeof clearTimeout === 'function') clearTimeout(toastTimer);
  if (typeof setTimeout === 'function') {
    toastTimer = setTimeout(() => { if (t.classList) t.classList.add('hidden'); }, 2500);
  }
}

/* ---------- 浮层栈 ----------
 * 启动屏 / 内侍奏报 / 弹窗三层都是铺满全屏的浮层，原来各自用布尔量
 * （startupVisible、modalClosable、hidden 类）表态，谁在最上面靠 z-index 碰运气。
 * 改成一条显式栈：只有栈顶接受输入，其余层与 #app 全部 inert。
 * 用原生 inert 而不是手写焦点陷阱——弹窗内容每次重绘，陷阱的边界数组必然漏。*/
const LAYERS = ['#startup', '#edict', '#modal'];
const layerStack = [];
let lastEdictFocus = null;
function layerTop() { return layerStack.length ? layerStack[layerStack.length - 1] : null; }

/* 测试用的是极简 DOM 桩，没有 setAttribute；统一走这个包装，
 * 浏览器里等价于 el.inert = true */
function setInert(el, on) {
  if (!el) return;
  if (on) {
    if (typeof el.setAttribute === 'function') el.setAttribute('inert', '');
    el.inert = true;
  } else {
    if (typeof el.removeAttribute === 'function') el.removeAttribute('inert');
    el.inert = false;
  }
}

function syncLayers() {
  const top = layerTop();
  LAYERS.forEach(sel => {
    const el = $(sel);
    if (!el || el.classList.contains('hidden')) return;
    setInert(el, el !== top);
  });
  setInert($('#app'), !!top);
  /* 「跳到主内容」这条链接在 #app 外面，不单独按下去就漏成 Tab 的第一站 */
  const skip = document.querySelector('.skip-link');
  if (skip) setInert(skip, !!top);
}
function layerPush(el) {
  const i = layerStack.indexOf(el);
  if (i >= 0) layerStack.splice(i, 1);
  layerStack.push(el);
  el.classList.remove('hidden');
  syncLayers();
}
function layerDrop(el) {
  const i = layerStack.indexOf(el);
  if (i >= 0) layerStack.splice(i, 1);
  syncLayers();
}
/* 打开浮层就把焦点送进去：没有这一步，键盘玩家只能从页面顶端的跳转链接
 * 开始一个个 Tab。容器自身也补 tabindex=-1，空弹窗才有落脚点。*/
function focusInto(el, target) {
  if (!el) return;
  const sel = 'button:not(:disabled), [href], input:not(:disabled), ' +
              'select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';
  let t = target || (typeof el.querySelector === 'function' ? el.querySelector(sel) : null);
  if (!t) {
    if (typeof el.hasAttribute === 'function' && typeof el.setAttribute === 'function' &&
        !el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
    t = el;
  }
  try { t.focus({ preventScroll: true }); }
  catch (e) { try { t.focus(); } catch (e2) { /* 测试桩没有 focus */ } }
}

function modal(title, bodyHTML, actions, opts) {
  const m = $('#modal');
  modalClosable = !opts || opts.closable !== false;
  const extra = opts && opts.cls ? ' ' + opts.cls : '';
  lastFocused = (typeof document !== 'undefined' && document.activeElement) || null;
  paint(m, '<div class="box' + extra + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '" data-testid="modal-box">' +
    '<h3>' + esc(title) + '</h3><div class="body">' + bodyHTML + '</div><div class="actions"></div></div>');
  const bar = m.querySelector('.actions');
  (actions || []).forEach(a => {
    const b = document.createElement('button');
    b.className = 'btn' + (a.primary ? ' primary' : '');
    b.textContent = a.label;
    b.onclick = a.fn;
    bar.appendChild(b);
  });
  layerPush(m);
  const first = bar.children && bar.children[0];
  focusInto(m, first && typeof first.focus === 'function' ? first : null);
  /* 万象等长面板：焦点落在底部按钮会把标题滚出视野，打开时归零滚动 */
  const box = m.querySelector('.box');
  if (box) box.scrollTop = 0;
}
/* 万象面板：聚合所有扩展系统，按钮统一走 data-sys="<id>|<action>|<payload>" */
function showSystemsModal() {
  const list = E.SYSTEMS || [];
  if (!list.length) return;
  const active = Math.max(0, Math.min(systemTab, list.length - 1));
  const panels = list.map(m => (typeof m.panel === 'function' ? m.panel(S) : ''));
  const counts = panels.map(h => (String(h).match(/data-sys=/g) || []).length);
  const tabs = '<nav class="sys-nav" aria-label="朝野诸务">' + list.map((m, i) =>
    '<button class="btn small sys-nav-btn' + (i === active ? ' primary' : '') +
    '" data-systab="' + esc(m.meta.id) + '"' + (i === active ? ' aria-current="true"' : '') +
    '>' + esc(m.meta.name) +
    (counts[i] ? '<i class="sys-dot" aria-hidden="true" title="可办 ' + counts[i] + ' 项">' + counts[i] + '</i>' : '') +
    '</button>').join('') + '</nav>';
  const body = '<div class="sys-wrap" data-testid="sys-wrap">' + tabs +
    '<div class="sys-main">' +
      '<div class="sys-bar">' +
        '<p class="hint">朝野诸务按月自行推演，点选左侧条目切换，点选项内按钮即可施行。' +
        '<span class="sys-pips" aria-hidden="true">' + rankingPips(active + 1, list.length, 9) + '</span></p>' +
        '<div class="sys-density" role="group" aria-label="信息密度">' +
          '<span>繁简</span>' +
          [['slim', '简'], ['normal', '常'], ['full', '详']].map(([k, label]) =>
            '<button class="btn small' + (densityMode === k ? ' primary' : '') +
            '" data-density="' + k + '"' + (densityMode === k ? ' aria-current="true"' : '') +
            '>' + label + '</button>').join('') +
        '</div>' +
      '</div>' +
      '<div class="sys-sections">' +
      list.map((m, i) =>
        '<section class="sys-section' + (i === active ? '' : ' sys-off') + '" data-sysid="' + esc(m.meta.id) + '">' +
        '<h3>' + esc(m.meta.name) + '</h3>' +
        '<p class="sys-desc">' + esc(m.meta.desc) + '</p>' +
        panels[i] + '</section>').join('') +
      '</div>' +
    '</div></div>';
  modal('万象 · 朝野诸务', body, [{ label: '退下', primary: true, fn: closeModal }], { cls: 'wide' });
}

function closeModal() {
  const m = $('#modal');
  m.classList.add('hidden');
  m.innerHTML = '';
  layerDrop(m);
  if (lastFocused && typeof lastFocused.focus === 'function') { lastFocused.focus(); lastFocused = null; }
  modalClosable = true;
}

/* ---------- 存档面板 ---------- */
/* 一个弹窗管四档：自动档只读，三个手动档可存/读/删。
 * 覆盖与删除都是不可逆动作，所以做成「行内二次确认」，不叠第二层弹窗。 */
let slotConfirm = null;   // { id, act: 'save' | 'del' }

function fmtWhen(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '';
  const p = n => (n < 10 ? '0' : '') + n;
  return (d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}
function slotRowHTML(x) {
  const confirming = slotConfirm && slotConfirm.id === x.id;
  const tags = [];
  if (x.auto) tags.push('<span class="slot-tag">月初</span>');
  if (x.active) tags.push('<span class="slot-tag is-cur">当前</span>');
  if (x.over) tags.push('<span class="slot-tag is-end">终局</span>');
  let meta = '空档';
  if (!x.empty) {
    meta = (x.era || '元熙') + ' ' + x.year + ' 年 · ' + (DATA.months[x.month - 1] || '') +
      ' · ' + x.age + ' 岁';
  } else if (x.status === 'corrupt' || x.status === 'newer') {
    meta = '损坏：' + (x.msg || '无法读取');
  }
  const when = x.empty ? '' : fmtWhen(x.savedAt);
  let acts = '';
  if (confirming) {
    acts = '<button class="btn small primary" ' + (slotConfirm.act === 'del' ? 'data-slotdel' : 'data-slotsave') +
      '="' + x.id + '">' + (slotConfirm.act === 'del' ? '确实删除' : '确认覆盖') + '</button>' +
      '<button class="btn small ghost" data-slotcancel="' + x.id + '">取消</button>';
  } else {
    if (x.empty) {
      if (!x.auto) acts += '<button class="btn small primary" data-slotsave="' + x.id + '">存入</button>';
      else acts += '<span class="slot-note">跨月自动落档</span>';
    } else {
      acts += '<button class="btn small" data-slotload="' + x.id + '">读取</button>';
      if (!x.auto) {
        acts += '<button class="btn small" data-slotsave="' + x.id + '">存入</button>' +
          '<button class="btn small ghost" data-slotdel="' + x.id + '">删除</button>';
      }
    }
  }
  return '<div class="slot-row' + (x.empty ? ' is-empty' : '') + (x.active ? ' is-active' : '') +
    (confirming ? ' is-confirm' : '') + '" data-slotrow="' + x.id + '">' +
    '<div class="slot-main">' +
      '<div class="slot-title">' + esc(x.name) + tags.join('') + '</div>' +
      '<div class="slot-meta">' + esc(meta) + '</div>' +
    '</div>' +
    '<div class="slot-when">' + esc(when) + '</div>' +
    '<div class="slot-acts">' + acts + '</div>' +
  '</div>';
}
function slotsHTML() {
  const list = E.slots();
  return '<p class="hint">动作会自动写进「当前」那一档；自动存档在每次跨月时留一版，读取它即成为当前档。' +
    '覆盖与删除不可撤销。</p>' +
    '<div class="slot-list" data-testid="slot-list">' + list.map(slotRowHTML).join('') + '</div>';
}
function showSlotsModal(keepConfirm) {
  if (!keepConfirm) slotConfirm = null;
  modal('存档', slotsHTML(), [{ label: '退下', primary: true, fn: closeModal }]);
}
function refreshSlots() {
  const box = $('#modal').querySelector('.body');
  if (box) paint(box, slotsHTML());
  else showSlotsModal(true);
}

/* 动作前留一份快照，指标卡据此显示环比箭头（纯 UI 层，不污染存档格式） */
function snapshotVitals() {
  if (!S) return null;
  return {
    '年龄': S.age, '国库': Math.round(S.treasury), '民心': S.minxin,
    '皇威': S.huangwei, '体力': S.vitals.tili,
    '健康': S.vitals.jiankang, '快乐': S.vitals.kuaile
  };
}
/* 落档失败不能吞掉：以前「已存档」照弹、实际没写进去。
 * 无存储（隐私模式 / 测试桩）不在每次动作里刷屏，只在手动存档时提示。 */
let saveWarnAt = 0;
function warnIfSaveFailed() {
  const st = E.saveStatus ? E.saveStatus() : null;
  if (!st || st.ok !== false || st.status === 'unavailable') return;
  const now = Date.now();
  if (now - saveWarnAt < 60000) return;
  saveWarnAt = now;
  toast(st.msg || '进度未保存。', true);
}

function run(fn) {
  const before = snapshotVitals();
  const prevStamp = S ? S.year * 12 + S.month : -1;
  const prevScore = S && typeof E.scoreOf === 'function' ? E.scoreOf(S) : 0;
  const r = fn();
  prevVitals = before;
  if (r && !r.ok && r.msg) { render(); toast(r.msg, true); return; }
  render();
  let tierUp = false;
  /* 谥号等第跨档：里程碑式提醒，给长线养成一个「升级」瞬间 */
  if (S && typeof E.scoreOf === 'function') {
    const tier = v => v >= 150 ? DATA.titles.high : v >= 100 ? DATA.titles.mid
      : v >= 55 ? DATA.titles.low : v >= 20 ? DATA.titles.bad : DATA.titles.end;
    if (tier(E.scoreOf(S)) !== tier(prevScore) && E.scoreOf(S) > prevScore) {
      tierUp = true;
      toast('史官改预测谥号：' + tier(E.scoreOf(S)), 'rare');
    }
  }
  /* 跨月给一次明确的转场反馈，避免「点一下就换月」毫无感知 */
  if (S && !tierUp && S.year * 12 + S.month !== prevStamp) {
    const c = $('#clock');
    if (c && c.classList) {
      c.classList.add('is-turning');
      if (typeof setTimeout === 'function') {
        setTimeout(() => { if (c.classList) c.classList.remove('is-turning'); }, 620);
      }
    }
    const dt = before ? Math.round(S.treasury) - before['国库'] : 0;
    toast('已入 ' + DATA.months[S.month - 1] + ' · 府库 ' + (dt >= 0 ? '+' : '') + dt + ' 万',
      dt >= 0 ? 'good' : 'bad');
  }
  warnIfSaveFailed();
}

/* ---------- 渲染入口 ---------- */
/* 季节色调：只改一层淡淡的环境色，不动任何布局与存档 */
function seasonOf(m) { return m <= 3 ? 'spring' : m <= 6 ? 'summer' : m <= 9 ? 'autumn' : 'winter'; }

function render() {
  if (!S) return;
  if (document.body) document.body.className = 'period-' + S.period + ' season-' + seasonOf(S.month) +
    ' density-' + densityMode;
  renderClock();
  renderVitals();
  renderAttrs();
  renderLog();
  if (S.over) { renderEnding(); return; }
  renderPanel();
  /* 部务弹窗开着时，操作后只重绘弹窗内的表：不关闭弹窗、不丢滚动位置 */
  if (deptOpen && !$('#modal').classList.contains('hidden')) renderDeptBody();
  if (S.pending) renderPending();
  maybeEdict();
}

function renderClock() {
  const txt = esc(S.era) + S.year + '年 · ' + DATA.months[S.month - 1] +
    ' · <span class="period">' + DATA.periods[S.period] + '</span>';
  /* 四时段点阵：已过 / 当前 / 未至，玩家一眼知道本月还剩几步 */
  const dots = '<span class="clock-dots" aria-label="本月时段进度">' + DATA.periods.map((p, i) =>
    '<i class="' + (i < S.period ? 'is-done' : i === S.period ? 'is-now' : '') +
    '" title="' + p + '"></i>').join('') + '</span>';
  /* 本月已办政务计数：给「今天该做什么」一个可量化目标 */
  const stamp = S.year * 12 + S.month;
  const used = Object.keys(S.decreed || {}).filter(k => S.decreed[k] === stamp).length;
  const total = Object.keys(DATA.decrees).reduce((a, k) => a + DATA.decrees[k].length, 0);
  const progress = '<span class="clock-progress">政务 ' + used + '/' + total + '</span>';
  /* 下一个季度锚点倒计时：给「攒资源 / 等时机」一个明确坐标 */
  const nextQ = [1, 4, 7, 10].filter(m => m > S.month)[0];
  const left = nextQ ? nextQ - S.month : 13 - S.month;
  const countdown = '<span class="clock-countdown">距季首 ' + left + ' 月</span>';
  $('#clock').innerHTML = dots + txt + progress + countdown;
  /* 右侧竖栏顶部的红底金字时间条，对齐初代版式 */
  const sc = $('#sideClock');
  if (sc) sc.innerHTML = (SCENE_IMGS.emperor
    ? '<img class="emperor-portrait" src="' + SCENE_IMGS.emperor + '" alt="皇帝御容">'
    : '') + txt + dots;
}

/* 7 项状态 → 指标卡（数值 + 微型进度条 + 环比箭头） */
function renderVitals() {
  const v = S.vitals;
  const caps = { '年龄': 100, '国库': 2000, '民心': 100, '皇威': 300, '体力': 100, '健康': 100, '快乐': 100 };
  const units = { '年龄': '岁', '国库': '万' };
  const watched = ['体力', '健康', '快乐', '民心'];
  let peak = peakMap.get(S);
  if (!peak) { peak = {}; peakMap.set(S, peak); }
  const items = [
    ['年龄', S.age], ['国库', Math.round(S.treasury)], ['民心', S.minxin],
    ['皇威', S.huangwei], ['体力', v.tili], ['健康', v.jiankang], ['快乐', v.kuaile]
  ];
  /* 初代版式：标签 | 朱红填充数值条 | 数值，三列对齐成一条紧凑竖栏 */
  $('#vitals').innerHTML = items.map(([k, val]) => {
    const low = watched.indexOf(k) >= 0 && val < 40;
    const warn = watched.indexOf(k) >= 0 && val >= 40 && val < 55;
    const pct = Math.max(0, Math.min(100, Math.round(val / caps[k] * 100)));
    const d = prevVitals ? val - prevVitals[k] : 0;
    const isRecord = Object.prototype.hasOwnProperty.call(peak, k) && d > 0 && val > peak[k];
    if (val > (peak[k] || 0)) peak[k] = val;
    const delta = d
      ? '<span class="delta ' + (d > 0 ? 'up' : 'down') + '" aria-label="' + (d > 0 ? '增加' : '减少') + Math.abs(d) + '">' +
        (d > 0 ? '▲' : '▼') + Math.abs(d) + '</span>'
      : '';
    return '<div class="vital-card' + (low ? ' is-low' : '') + (warn ? ' is-warn' : '') +
      (isRecord ? ' is-record' : '') + (d ? ' is-bump' : '') +
      '" data-testid="vital" data-key="' + k + '">' +
      '<span class="vk">' + k + '</span>' +
      '<span class="vbar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' +
      '<span class="vv">' + val + (units[k] ? '<span class="vu">' + units[k] + '</span>' : '') + delta + '</span>' +
      '</div>';
  }).join('');
}

/* 御览 → 0–100 横条 + 紧凑键值 */
function renderAttrs() {
  const a = S.attrs;
  const meters = [
    ['文学', a.wenxue], ['武艺', a.wuyi], ['才艺', a.caiyi],
    ['道德', a.daode], ['体能', a.tineng]
  ];
  const rows = [
    ['军队', S.army.soldiers + '万 / 训练 ' + S.army.training],
    ['皇子', S.children.filter(c => c.gender === '皇子').length + ' / 公主 ' + S.children.filter(c => c.gender === '公主').length],
    ['疆域', E.conqueredCount(S) + ' / ' + S.countries.length + ' 国']
  ];
  $('#attrs').innerHTML = '<h3>御览</h3>' +
    meters.map(([k, val]) =>
      '<div class="meter' + (val < 25 ? ' is-low' : val < 40 ? ' is-warn' : '') +
      '" data-testid="meter">' +
      '<span class="meter-label">' + k + '</span>' +
      '<span class="meter-track" aria-hidden="true"><i style="width:' + Math.max(0, Math.min(100, val)) + '%"></i></span>' +
      '<b>' + val + '</b></div>').join('') +
    '<div class="attr-list">' + rows.map(([k, val]) =>
      '<div class="row"><span>' + k + '</span><span class="val">' + val + '</span></div>').join('') + '</div>' +
    scorePreviewHTML();
}

/* 史官评定：把「一生功过」从结局页提前到侧栏常驻，给长线目标一个可见坐标 */
function scorePreviewHTML() {
  const score = typeof E.scoreOf === 'function' ? E.scoreOf(S) : 0;
  const tiers = [[150, DATA.titles.high], [100, DATA.titles.mid], [55, DATA.titles.low],
                 [20, DATA.titles.bad], [0, DATA.titles.end]];
  const cur = tiers.filter(t => score >= t[0])[0] || tiers[tiers.length - 1];
  const next = tiers.slice().reverse().filter(t => t[0] > score)[0];
  const span = next ? next[0] - cur[0] : 1;
  const pct = next ? Math.max(0, Math.min(100, Math.round((score - cur[0]) / span * 100))) : 100;
  return '<div class="score-preview" data-testid="score-preview">' +
    '<div class="score-head"><span class="score-title">史官评定</span><b>' + score + ' 分</b></div>' +
    '<div class="score-now">预测谥号 <b>' + esc(cur[1]) + '</b>' +
      (next ? ' · 距「' + esc(next[1]) + '」还差 ' + (next[0] - score) + ' 分' : ' · 已达最高等第') + '</div>' +
    '<div class="score-track" aria-hidden="true"><i style="width:' + pct + '%"></i></div></div>';
}

/* 起居注 → 按年月分组的时间轴 */
function renderLog() {
  const el = $('#log');
  const entries = S.log.slice(-60);
  let html = '', group = '';
  entries.forEach(e => {
    const parts = String(e.t || '').split(' ').filter(Boolean);
    const year = parts[0] || '起居';
    /* 月份在引擎里有「正月」与「1月」两种写法，统一成汉字月名，
     * 分组标题才不会一会儿正月一会儿 1 月。 */
    const monRaw = parts[1] || '';
    const m = /^(\d{1,2})月$/.exec(monRaw);
    const mon = m ? (DATA.months[Number(m[1]) - 1] || monRaw) : monRaw;
    /* 年月沉到分组标题里，行首只留时段（清晨/午后/黄昏/夜），四字同宽更齐 */
    const period = parts.slice(2).join(' ');
    const key = year + ' ' + mon;
    if (key !== group) {
      if (group) html += '</div>';
      group = key;
      html += '<div class="log-group" data-testid="log-group"><div class="g-title">' +
        esc(year) + '<i>' + esc(mon) + '</i></div>';
    }
    /* 稀有/里程碑事件单独高亮，让长日志里的重要节点一眼可见 */
    const rare = /瑞|祥|捷|破|践阼|宾天|添嗣|告竣|配享|登科|凯旋|禅让/.test(String(e.msg || ''));
    html += '<div class="log-item ' + (e.cls || '') + (rare ? ' rare' : '') +
      '"><small>' + esc(period) + '</small>' + esc(e.msg) + '</div>';
  });
  if (group) html += '</div>';
  el.innerHTML = html;
  el.scrollTop = el.scrollHeight;
}

/* 本月要目：按岁时给玩家一个「这个月该忙什么」的坐标，
 * 一年十二个月各有主题，与六部政务、系统玩法互相呼应。 */
const MONTH_THEME = [
  ['元正肇始', '祭天告天，定一岁之政。'],
  ['春耕劝农', '巡农桑、轻徭役，民心易得。'],
  ['桃汛修渠', '疏沟洫以备夏潦，水利为要。'],
  ['孟夏清课', '考核百官、核钱谷，吏治可整。'],
  ['端阳阅武', '简京营、习射阵，边事可图。'],
  ['暑月录囚', '平反冤狱、疏决滞狱，以召和气。'],
  ['秋防边汛', '储边饷、固关隘，胡骑可备。'],
  ['中秋赏赉', '宴群臣、犒将士，收一时人心。'],
  ['秋成征赋', '度岁入、定赋率，府库所系。'],
  ['孟冬校士', '开贡举、拔寒俊，名臣多出于此。'],
  ['冬至祭天', '祭天告岁，修德以禳灾异。'],
  ['腊月藏冰', '赈贫乏、备春耕，岁终宜宽政。']
];

/* 御前急务：把散落在六部/系统里的「现在能做什么」收束成一屏可读的清单。
 * 只读状态，不改存档；参考养成类游戏常见的「今日待办」信息层级。 */
function agendaHTML() {
  const stamp = S.year * 12 + S.month;
  const used = Object.keys(S.decreed || {}).filter(k => S.decreed[k] === stamp).length;
  const total = Object.keys(DATA.decrees).reduce((a, k) => a + DATA.decrees[k].length, 0);
  const theme = MONTH_THEME[(S.month - 1) % 12] || MONTH_THEME[0];
  const items = [];
  const vacant = DATA.posts.filter(k => !S.officials[k]);
  if (vacant.length) items.push({ t: '铨选', m: '朝中尚缺 ' + vacant.length + ' 员（' + vacant.join('、') + '），宜在吏部简拔。' });
  if (S.month === 1 && !S.flags.sacrificed) items.push({ t: '祭天', m: '正月当告天祈岁，礼部可奏。' });
  if (S.month !== 1) items.push({ t: '贡举', m: '可开贡举取士，以实候补之列。' });
  if ([1, 4, 7, 10].indexOf(S.month) >= 0) items.push({ t: '赋制', m: '季首可更定赋率，户部可奏。' });
  if (S.construction) items.push({ t: '营建', m: DATA.buildings[S.construction.key].name + '尚余 ' + S.construction.left + ' 月告竣。' });
  if (S.treasury < 120) items.push({ t: '财政', m: '府库见绌，宜行户部理财之政。' });
  if (S.vitals.jiankang < 50) items.push({ t: '身体', m: '违和，宜往太医院请脉。' });
  else if (S.vitals.tili < 45) items.push({ t: '精力', m: '不济，宜小憩后再理政。' });
  if (S.army.training < 30) items.push({ t: '京营', m: '训练未精，兵部可简阅操练。' });
  if (S.pending) items.push({ t: '急报', m: '有奏报待御前裁决，请先处置。' });
  items.push({ t: '鸿业', m: '「万象 → 鸿业」可览本朝考绩与近期目标。' });
  return '<div class="agenda" data-testid="agenda"><div class="agenda-head">' +
    '<span class="agenda-title">御前急务</span>' +
    '<span class="agenda-count">本月政务 ' + used + '/' + total + '</span></div>' +
    '<p class="agenda-theme" data-testid="month-theme">' +
      '<b>本月要目 · ' + esc(theme[0]) + '</b>' +
      '<span>' + esc(theme[1]) + '</span></p>' +
    '<div class="agenda-list">' + items.slice(0, 4).map(x =>
      '<div class="agenda-item"><span class="agenda-tag">' + esc(x.t) + '</span>' +
      '<span>' + esc(x.m) + '</span></div>').join('') +
      (items.length > 4 ? '<div class="agenda-more">另有 ' + (items.length - 4) +
        ' 项，上朝后于六部与万象可办</div>' : '') +
    '</div></div>';
}

/* ---------- 主面板 ---------- */
function renderPanel() {
  const p = $('#panel');
  if (S.period === 0 && !S.inCourt) {
    placeView = null;
    paint(p, sceneHTML('court', '宣政殿') +
      '<h2>宣政殿</h2>' +
      '<p class="hint">五更天，文武百官已列队殿外，等候早朝。</p>' +
      agendaHTML() +
      '<button class="btn primary" data-act="holdCourt">上朝理政</button> ' +
      '<button class="btn ghost" data-act="skipCourt">今日罢朝</button>' +
      (E.canCourt(S) ? '' : '<p class="desc msg-bad" style="margin-top:10px">体力或健康不足，无法上朝（需体力≥40、健康≥50）。</p>'));
    return;
  }
  if (S.inCourt) { renderCourt(p); return; }
  if (S.period === 3) {
    placeView = null;
    paint(p, sceneHTML('sleep', '深夜') +
      '<h2>养心殿</h2>' +
      '<p class="hint">夜已深，宫中更鼓声声。安寝之后，便是新的一月。</p>' +
      '<button class="btn primary" data-act="sleep">回宫安寝（进入下一月）</button>');
    return;
  }
  if (placeView === 'harem') { renderHarem(p); return; }
  if (placeView && PLACES[placeView]) { renderPlace(p, PLACES[placeView]); return; }
  renderMap(p);
}

/* 初代式主界面：整屏等距皇宫全景作底板，殿宇牌匾直接叠在画面上。
 * 保留 data-testid="map" / "place-grid" 与 class="place-seal"，smoke 断言不因此失效。 */
function renderMap(p) {
  const src = SCENE_IMGS.palace;
  const backdrop = src
    ? '<img src="' + src + '" alt="皇宫全景" onerror="window.__sceneFallback(this,\'palace\')">'
    : '<div class="scene-art">' + SCENES.map(S.period) + '</div>';
  const spots = QUICK_PLACES.map(k => {
    const pl = PLACES[k];
    if (!pl) return '';
    const pos = HOTSPOT_POS[k] || [50, 50];
    return '<button class="place" data-goto="' + k + '" data-testid="place-' + k + '"' +
      ' style="left:' + pos[0] + '%;top:' + pos[1] + '%" aria-label="前往' + esc(pl.name) + '">' +
      '<span class="place-seal" aria-hidden="true">' + (PLACE_SEALS[k] || '·') + '</span>' +
      '<span class="place-name">' + esc(pl.name) + '</span>' +
      '<span class="place-sub">' + esc(PLACE_SUBS[k] || '') + '</span></button>';
  }).join('');
  paint(p, '<div class="palace-stage" data-testid="map" data-scene="palace">' +
    backdrop +
    '<span class="stage-title">皇城舆图</span>' +
    '<span class="stage-period">' + DATA.periods[S.period] + '</span>' +
    '<div class="palace-hotspots" data-testid="place-grid">' + spots + '</div>' +
    '<div class="stage-foot"><span class="stage-tip">点击宫中殿宇牌匾，前往各处 · ' +
      DATA.periods[S.period] + '时分</span></div>' +
    '</div>');
}

/* 效果文案 → 语义化 chips */
function effectChips(text) {
  if (!text) return '';
  return '<div class="chips">' + String(text).split(/\s*·\s*/).map(part => {
    const t = part.trim();
    if (!t) return '';
    let cls = '';
    if (/↑|^\+|\+[0-9]|更佳|延寿/.test(t)) cls = ' pos';
    else if (/↓|-[0-9]|损|折|几率/.test(t)) cls = ' neg';
    else if (/万两|正月|每月|一次/.test(t)) cls = ' gold';
    return '<span class="chip' + cls + '">' + esc(t) + '</span>';
  }).join('') + '</div>';
}

function renderPlace(p, pl) {
  const sceneKey = placeView === 'xuanzheng' ? 'court' : placeView;
  let html = sceneHTML(sceneKey, pl.name);
  const MEDAL = {
    study: 'wen', martial: 'wu', music: 'cai', temple: 'de', hunt: 'wu',
    doctor: 'de', yipinlou: 'jun', lihuayuan: 'cai', alchemy: 'de', rest: 'jun', harem: 'cai'
  };
  html += '<div class="place-title">' + medallion(MEDAL[placeView] || 'jun', 38) +
    '<h2>' + esc(pl.name) + '</h2></div><p class="desc">' + esc(pl.desc) + '</p>';
  if (pl.act) {
    html += effectChips(pl.effect) +
      '<button class="btn primary" data-act="' + pl.act + '">' + esc(pl.actLabel) + '</button> ';
  }
  html += '<button class="btn ghost" data-act="closePlace">← 返回舆图</button>';
  paint(p, html);
}

/* ---------- 上朝 ---------- */
function courtBadges() {
  const vacant = DATA.posts.filter(k => !S.officials[k]).length;
  const canTax = [1, 4, 7, 10].indexOf(S.month) >= 0;
  const canKeju = S.month !== 1;
  const canSacrifice = S.month === 1 && !S.flags.sacrificed;
  return {
    li: vacant,
    hu: canTax ? 1 : 0,
    li2: (canKeju ? 1 : 0) + (canSacrifice ? 1 : 0),
    bing: 0,
    xing: 0,
    gong: S.construction ? 1 : 0
  };
}

/* 六部功能键与尚书的默认对应，用于「点官员 → 出列御前」 */
const OFFICER_POST = {
  li: '吏部尚书', hu: '户部尚书', li2: '礼部尚书',
  bing: '兵部尚书', xing: '刑部尚书', gong: '工部尚书'
};
/* 殿下站班：丞相与中央将军一并列入，共 8 员；全员一次列齐，不用滚动 */
const COURT_LINEUP = [
  ['li',   '丞相', '丞相'],
  ['li',   '吏部', '吏部尚书'], ['hu', '户部', '户部尚书'], ['li2', '礼部', '礼部尚书'],
  ['bing', '兵部', '兵部尚书'], ['xing', '刑部', '刑部尚书'], ['gong', '工部', '工部尚书'],
  ['bing', '将军', '中央将军']
];

/* 六部：部务入口条与部务弹窗共用这张表，顺序只写一次 */
const DEPTS = [
  ['li',   '吏部', '考核任免'],
  ['hu',   '户部', '赋制清查户口'],
  ['li2',  '礼部', '贡举祭天'],
  ['bing', '兵部', '征募操练'],
  ['xing', '刑部', '监察百官'],
  ['gong', '工部', '营建宫室']
];
function deptName(tab) {
  const d = DEPTS.filter(x => x[0] === tab)[0];
  return d ? d[1] : '部务';
}

/* 朝堂：一屏之内只放「看」的三层——殿宇舞台、站班、本部政务；
 * 「查」的六部详情（百官表 / 候补 / 征伐表 / 建筑表）全部收进部务弹窗。
 * 原先四层纵向叠在一起，1440 下整页 2081px、手机 3015px，政务与表都要滚着找。 */
function renderCourt(p) {
  const badges = courtBadges();
  const post = audiencePost || OFFICER_POST[courtTab] || '吏部尚书';
  const officer = S.officials[post];
  const audience = '<div class="court-audience" data-testid="court-audience">' +
    (officer ? avatar(officer.name, 'official', 54) : '<span class="court-vacant">缺</span>') +
    '<div class="court-aud-name">' + esc(officer ? officer.name : '员缺待补') + '</div>' +
    '<div class="court-aud-post">' + post + ' · 御前候旨</div>' +
    (officer ? '<div class="court-aud-stat">忠诚 ' + officer.zhongcheng + ' · 野心 ' + officer.yexin + '</div>' : '') +
    '</div>';
  let html = '<div class="court-stage">' + sceneHTML('court', '宣政殿') + audience +
      '<button class="court-exit" data-act="endCourt" aria-label="下朝" title="下朝">退</button>' +
    '</div>' +
    '<h2 class="court-h2">宣政殿 · 早朝</h2>' +
    '<div class="lineup-hint"><span>殿下站班</span><span>共 ' + COURT_LINEUP.length +
      ' 员 · 点选召对</span></div>' +
    '<nav class="tabs court-lineup" aria-label="百官站班" data-testid="court-tabs">' +
    COURT_LINEUP.map(([k, n, postName], slot) => {
      const b = badges[k];
      const o = S.officials[postName];
      const active = audiencePost ? (audiencePost === postName) : (OFFICER_POST[courtTab] === postName);
      return '<button class="btn small officer-token' + (active ? ' active' : '') +
        '" data-tab="' + k + '" data-officer="' + postName + '"' + (active ? ' aria-current="page"' : '') +
        ' aria-label="宣' + postName + (o ? esc(o.name) : '员缺') + '出列">' +
        '<span class="officer-av">' +
          (o ? avatar(o.name, postName === '中央将军' ? 'general' : 'official', 36, slot)
             : '<span class="officer-vacant">缺</span>') + '</span>' +
        '<span class="officer-txt"><b>' + n + '</b><small>' + esc(o ? o.name : '员缺待补') + '</small></span>' +
        (b ? '<span class="badge" aria-hidden="true">' + b + '</span>' : '') + '</button>';
    }).join('') +
    '</nav>' +
    '<div id="decreePanel" data-testid="decree-panel"></div>' +
    '<div class="dept-bar" data-testid="dept-bar">' +
      '<span class="dept-bar-label">六部详情</span>' +
      DEPTS.map(([k, n, sub]) =>
        '<button class="btn small dept-btn' + (k === courtTab ? ' is-cur' : '') +
        '" data-act="openDept" data-dept="' + k + '" data-testid="dept-' + k + '"' +
        ' aria-label="查看' + n + sub + '">' +
        '<b>' + n + '</b><small>' + sub + '</small>' +
        (badges[k] ? '<i class="badge" aria-hidden="true">' + badges[k] + '</i>' : '') +
        '</button>').join('') +
    '</div>';
  paint(p, html);
  renderDecrees($('#decreePanel'), courtTab);
}

/* ---------- 部务弹窗：六部详情按需展开，主视图不再背着 828px 的表 ---------- */
let deptOpen = null;

function deptHTML() {
  return '<div class="dept" data-testid="dept">' +
    '<nav class="dept-nav" aria-label="六部">' +
    DEPTS.map(([k, n, sub]) =>
      '<button class="btn small dept-nav-btn' + (k === deptOpen ? ' primary' : '') +
      '" data-depttab="' + k + '"' + (k === deptOpen ? ' aria-current="true"' : '') + '>' +
      '<b>' + n + '</b><small>' + sub + '</small></button>').join('') +
    '</nav>' +
    '<div class="dept-main"><div id="courtBody" data-testid="court-body"></div></div></div>';
}

function renderDeptBody() {
  const body = $('#courtBody');
  if (!body) return;
  const t = deptOpen || courtTab;
  if (t === 'li') renderLi(body);
  else if (t === 'hu') renderHu(body);
  else if (t === 'li2') renderLi2(body);
  else if (t === 'bing') renderBing(body);
  else if (t === 'xing') renderXing(body);
  else if (t === 'gong') renderGong(body);
}

function showDeptModal(tab, opts) {
  deptOpen = tab || courtTab || 'li';
  courtTab = deptOpen;
  if (!opts || !opts.keep) {
    modal('部务 · ' + deptName(deptOpen), deptHTML(),
      [{ label: '退下', primary: true, fn: () => { deptOpen = null; closeModal(); } }],
      { cls: 'wide' });
  }
  renderDeptBody();
}


/* 政务效果预告：把数据表翻译成玩家能预判的短标签，避免「点下去才知道发生什么」 */
const FX_LABEL = {
  huangwei: '皇威', minxin: '民心', qinglian: '官清', yexin: '官野心',
  treasury: '府库', kuaile: '快乐', jiankang: '健康', training: '训练',
  idleAdd: '候补', wenxue: '文学', tineng: '体能', wuyi: '武艺',
  caiyi: '才艺', daode: '道德'
};
function decreeEffect(d) {
  const out = [];
  Object.keys(FX_LABEL).forEach(k => {
    const v = d[k];
    if (v) out.push({ k, n: v, label: FX_LABEL[k] + (v > 0 ? '+' : '') + v });
  });
  if (d.attr) Object.keys(d.attr).forEach(k => {
    if (FX_LABEL[k]) out.push({ k, n: d.attr[k], label: FX_LABEL[k] + '+' + d.attr[k] });
  });
  return out.slice(0, 3).map(x =>
    '<span class="fx ' + (x.n < 0 ? 'neg' : 'pos') + '">' + esc(x.label) + '</span>').join('');
}

/* 本部政务：每部 8 项，容器内纵向滚动，每月每项可行一次 */
function renderDecrees(el, tab) {
  const list = (DATA.decrees && DATA.decrees[tab]) || [];
  const stamp = S.year * 12 + S.month;
  const used = list.filter(d => S.decreed && S.decreed[d.key] === stamp).length;
  const next = list.find(d => !(S.decreed && S.decreed[d.key] === stamp));
  el.innerHTML = '<div class="decree-head">' +
      '<span class="decree-title">本部政务</span>' +
      '<span class="decree-count">' + list.length + ' 项 · 已办 ' + used + '/' + list.length +
      '<span class="dc-rule"> · 每月每项一次</span>' +
      (next ? ' · <a class="decree-jump" href="#decreeNext">下一件：' + esc(next.name) + '</a>' : '') +
      '</span></div>' +
    divider(600) +
    '<div class="decree-scroll" data-testid="decree-scroll">' +
    list.map(d => {
      const done = S.decreed && S.decreed[d.key] === stamp;
      const costly = d.cost > S.treasury;
      return '<button class="decree-card' + (done ? ' used' : '') + (costly ? ' is-costly' : '') +
        '" data-decree="' + d.key + '"' + (d.key === (next && next.key) ? ' id="decreeNext"' : '') +
        (done ? ' disabled' : '') + ' aria-label="' + esc(d.name) + '">' +
        '<span class="decree-seal" aria-hidden="true">' + esc(d.name.charAt(0)) + '</span>' +
        '<span class="decree-txt"><b>' + esc(d.name) + '</b><small>' + esc(d.desc) + '</small>' +
        '<span class="decree-fx">' + decreeEffect(d) + '</span></span>' +
        '<span class="decree-cost">' + (d.cost ? d.cost + '万' : '不耗帑') + '</span></button>';
    }).join('') + '</div>';
}

function offCell(o, key) {
  /* 空缺不用「-」：五列短横像数据缺失，改用压淡的间隔点，一眼看出这一行没数据 */
  if (!o) return '<td class="num empty" aria-label="无">·</td>';
  let cls = 'num';
  if (key === 'yexin' && (o.yexin > o.zhongcheng || o.yexin > 65)) cls += ' warn';
  if (key === 'qinglian' && o.qinglian < 40) cls += ' warn';
  if (key === 'zhongcheng' && o.zhongcheng < 40) cls += ' warn';
  return '<td class="' + cls + '">' + o[key] + '</td>';
}

function avCell(name, kind, salt) {
  return '<td class="av">' + avatar(name, kind, 44, salt) + '</td>';
}

function renderLi(el) {
  let html = '<p class="hint">百官考核：<span class="msg-bad">野心＞忠诚或野心＞65 者易生异心</span>，清廉低者侵蚀税收。</p>' +
    '<table class="tb"><tr><th></th><th>职位</th><th>姓名</th><th class="num">忠诚</th><th class="num">野心</th><th class="num">清廉</th><th class="num">智慧</th><th class="num">武力</th><th></th></tr>';
  DATA.posts.forEach((post, slot) => {
    const o = S.officials[post];
    const kind = post === '中央将军' ? 'general' : 'official';
    html += '<tr' + (o ? '' : ' class="is-vacant"') + '>' +
      (o ? avCell(o.name, kind, slot)
         : '<td class="av"><span class="av-vacant" aria-hidden="true">缺</span></td>') +
      '<td>' + post + '</td><td>' + (o ? esc(o.name) : '<span class="vacant-tag">待补</span>') + '</td>' +
      offCell(o, 'zhongcheng') + offCell(o, 'yexin') + offCell(o, 'qinglian') + offCell(o, 'zhihui') + offCell(o, 'wuli') +
      '<td>' + (o ? '<button class="btn small danger" data-dismiss="' + post + '">罢免</button>' : '') + '</td></tr>';
  });
  html += '</table>';
  /* 候补人物：卡片式、可滚动、可主动招纳更多 */
  html += '<div class="candidate-head">' +
      '<h4>候补官员（' + S.idle.length + '/' + DATA.idleMax + '）</h4>' +
      '<button class="btn small" data-act="recruitCandidates">张榜招贤 · 30万两得2人</button></div>' +
    '<div class="candidate-hint">共 ' + S.idle.length + ' 位人物 · 上下滚动查看全部 · 上限 ' +
      DATA.idleMax + ' 位</div>' +
    '<div class="candidate-scroll" data-testid="candidate-scroll">' +
    (S.idle.length ? S.idle.map((t, slot) =>
      '<div class="candidate-card" data-testid="candidate">' +
        '<div class="cand-top">' + avatar(t.name, 'official', 44, slot) +
          '<div class="cand-name"><b>' + esc(t.name) + '</b><small>候补 · 未授职</small></div></div>' +
        '<div class="cand-stats">' +
          '<span>忠诚 <b>' + t.zhongcheng + '</b></span>' +
          '<span>野心 <b>' + t.yexin + '</b></span>' +
          '<span>清廉 <b>' + t.qinglian + '</b></span>' +
          '<span>智慧 <b>' + t.zhihui + '</b></span>' +
          '<span>武力 <b>' + t.wuli + '</b></span></div>' +
        '<select data-appoint="' + t.id + '" aria-label="任命' + esc(t.name) + '">' +
          '<option value="">任命为…</option>' +
          DATA.posts.map(post => '<option value="' + post + '">' + post + '</option>').join('') +
        '</select></div>'
    ).join('') : '<p class="desc">暂无候补，可点上方「张榜招贤」，或经科举、南市访贤得人。</p>') +
    '</div>';
  paint(el, html);
}

function renderHu(el) {
  const canAdjust = [1, 4, 7, 10].indexOf(S.month) >= 0;
  el.innerHTML = '<p class="hint">国库 <b class="msg-gold">' + Math.round(S.treasury) + '</b> 万两 · 官员平均清廉 ' + Math.round(E.avgQinglian(S)) +
    ' · 税于正/四/七/十月入库，届时方可调整税率。</p>' +
    '<h4>调整税率' + (canAdjust ? '' : '（本月不可调整）') + '</h4>' +
    DATA.taxOptions.map(o =>
      '<button class="btn small' + (S.taxRate === o.rate ? ' primary' : '') + '" data-tax="' + o.rate + '"' + (canAdjust ? '' : ' disabled') + '>' +
      o.name + ' ' + (o.rate * 100) + '%</button>').join(' ') +
    '<h4>其他政务</h4>' +
    '<button class="btn small" data-act="census">户口普查（30万两，民心+2）</button>';
}

function renderLi2(el) {
  let html = '<h4>科举取士</h4>' +
    '<p class="hint">每月一次（正月除外）。皇帝文学越高、书院等级越高，越易得英才。当前文学 ' + S.attrs.wenxue + '，书院 ' + S.buildings.shuyuan + ' 级。</p>' +
    '<button class="btn small" data-act="keju"' + (S.month === 1 ? ' disabled' : '') + '>开科取士</button>' +
    '<h4>祭祀天地</h4>' +
    '<p class="hint">正月举行（50万两），保佑一年少灾，民心+5、皇威+5。' + (S.flags.sacrificed ? '今年已祭。' : '') + '</p>' +
    '<button class="btn small" data-act="sacrifice"' + (S.month === 1 && !S.flags.sacrificed ? '' : ' disabled') + '>举行祭祀</button>' +
    '<h4>西域贸易</h4>';
  if (S.trade) html += '<p class="desc">' + esc(S.trade.name) + '率商队在外，约 ' + S.trade.left + ' 个月后归来。</p>';
  else {
    html += '<p class="desc">派一名智慧≥55的候补官员出使，一年后获利归来。</p>';
    const ok = S.idle.filter(t => t.zhihui >= 55);
    if (!ok.length) html += '<p class="desc">候补中没有智慧≥55者。</p>';
    else html += ok.map(t => '<button class="btn small" data-trade="' + t.id + '">派 ' + esc(t.name) + '（智慧' + t.zhihui + '）</button>').join(' ');
  }
  paint(el, html);
}

function renderBing(el) {
  const power = Math.round(E.armyPower(S));
  let html = '<div class="scene-frame" data-testid="warmap">' + SCENES.warmap(S.countries) + FRAME_CORNERS + '</div>' +
    '<p class="hint">现有兵马 <b class="msg-gold">' + S.army.soldiers + '</b> 万 · 训练度 ' + S.army.training +
    ' · 铁匠铺 ' + S.buildings.tiejiang + ' 级 · 综合战力 <b class="msg-gold">' + power + '</b></p>' +
    '<button class="btn small" data-recruit="10">征兵10万（20万两）</button> ' +
    '<button class="btn small" data-recruit="50">征兵50万（100万两）</button> ' +
    '<button class="btn small" data-act="trainArmy">操练军队</button>' +
    '<h4>征伐天下</h4><table class="tb"><tr><th>国家</th><th class="num">国力</th><th>国情</th><th></th></tr>';
  S.countries.forEach((c, i) => {
    const locked = i > 0 && !S.countries[i - 1].done;
    html += '<tr><td>' + c.name + '</td><td class="num">' + c.power + '</td><td>' + c.desc + '</td><td>' +
      (c.done ? '<span class="msg-ok">已平定</span>' :
        locked ? '<span class="msg-bad">须先平定' + S.countries[i - 1].name + '</span>' :
        '<button class="btn small danger" data-campaign="' + i + '">出征</button>') + '</td></tr>';
  });
  html += '</table>';
  paint(el, html);
}

function renderXing(el) {
  el.innerHTML = '<p class="hint">刑部暗访百官，敲打野心过高者（10万两/次）。</p>' +
    '<button class="btn small" data-act="investigate">监察百官</button>';
}

function renderGong(el) {
  let html = '';
  if (S.construction) {
    const b = DATA.buildings[S.construction.key];
    html += '<p class="hint msg-gold">在建工程：' + b.name + '，尚需 ' + S.construction.left + ' 个月。</p>';
  }
  html += '<table class="tb"><tr><th>建筑</th><th class="num">等级</th><th>功效</th><th class="num">造价</th><th></th></tr>';
  Object.keys(DATA.buildings).forEach(key => {
    const b = DATA.buildings[key];
    const lv = S.buildings[key];
    const cost = b.cost * (lv + 1);
    html += '<tr><td>' + b.name + '</td><td class="num">' + lv + ' / ' + b.max + '</td><td>' + b.desc + '</td><td class="num">' + (lv >= b.max ? '-' : cost + '万') + '</td><td>' +
      (lv >= b.max ? '<span class="msg-ok">已满级</span>' : '<button class="btn small" data-build="' + key + '"' + (S.construction ? ' disabled' : '') + '>营建</button>') + '</td></tr>';
  });
  html += '</table>';
  paint(el, html);
}

/* ---------- 后宫 ---------- */
function renderHarem(p) {
  let html = sceneHTML('harem', '后宫');
  /* 妃嫔立绘卡：按首位妃嫔 id 轮换三张同风格立绘 */
  const keys = ['queen', 'consort', 'lady'];
  const lead = S.harem && S.harem[0];
  const ck = keys[Math.abs(Number(lead && lead.id) || 0) % 3] || 'queen';
  if (SCENE_IMGS[ck]) {
    html += '<div class="consort-card" data-testid="consort-card">' +
      '<img src="' + SCENE_IMGS[ck] + '" alt="' + esc(lead ? lead.name : '妃嫔') + '立绘">' +
      '<div class="consort-meta"><b>' + esc(lead ? lead.title : '皇后') + '</b>' +
      '<span>' + esc(lead ? lead.name : '') + '</span>' +
      '<small>魅力 ' + (lead ? lead.meili : '-') + ' · 宠爱 ' + (lead ? lead.chongai : '-') + '</small></div></div>';
  }
  html += '<h2>后宫</h2><p class="desc"><button class="btn small ghost" data-act="closePlace">← 返回舆图</button></p>';
  html += '<table class="tb"><tr><th></th><th>位份</th><th>姓名</th><th class="num">魅力</th><th class="num">宠爱</th><th></th></tr>';
  S.harem.forEach((c, slot) => {
    html += '<tr>' + avCell(c.name, 'woman', slot) +
      '<td>' + c.title + '</td><td>' + esc(c.name) + '</td><td class="num">' + c.meili + '</td><td class="num">' + c.chongai + '</td><td>' +
      '<button class="btn small" data-visit="' + c.id + '">临幸</button> ' +
      '<button class="btn small" data-accompany="' + c.id + '">陪伴</button></td></tr>';
  });
  html += '</table>';
  if (S.pregnant.length) html += '<p class="desc msg-ok">有 ' + S.pregnant.length + ' 位妃嫔正怀着龙嗣。</p>';
  html += '<h4>选秀</h4><p class="hint">三年一举（逢3、6、9…年），80万两。才艺越高，越易得名妃。下次：第' + (Math.ceil((S.year + 1) / 3) * 3 || 3) + '年。</p>' +
    '<button class="btn small" data-act="selectShow">举办选秀</button>';
  html += '<h4>皇嗣（' + S.children.length + '）</h4>';
  if (!S.children.length) html += '<p class="desc">尚无皇嗣。</p>';
  else html += '<p class="desc">' + S.children.map(c => c.gender + esc(c.name) + (c.heir ? '（储君）' : '')).join('、') + '</p>';
  html += '<button class="btn small" data-act="makeHeir">立储君</button>';
  paint(p, html);
}

/* ---------- 待抉择事件（不可随意关闭，否则游戏会卡住） ---------- */
function renderPending() {
  const pd = S.pending;
  if (pd.type === 'keju') {
    let body = '<table class="tb"><tr><th></th><th>姓名</th><th class="num">忠诚</th><th class="num">野心</th><th class="num">清廉</th><th class="num">智慧</th><th class="num">武力</th><th></th></tr>';
    pd.list.forEach((c, slot) => {
      body += '<tr>' + avCell(c.name, 'official', slot) +
        '<td>' + esc(c.name) + '</td><td class="num">' + c.zhongcheng + '</td><td class="num">' + c.yexin + '</td><td class="num">' + c.qinglian + '</td><td class="num">' + c.zhihui + '</td><td class="num">' + c.wuli + '</td>' +
        '<td><button class="btn small primary" data-keju="' + c.id + '">钦点</button></td></tr>';
    });
    body += '</table>';
    modal('科举放榜', body, [{ label: '全部落榜', fn: () => { closeModal(); run(() => E.kejuPick(S, null)); } }], { closable: false });
  } else if (pd.type === 'disaster') {
    modal('灾情急报', '<p>多地遭灾，灾民嗷嗷待哺。赈灾需拨款 <b class="msg-gold">' + pd.cost + '</b> 万两（国库现有 ' + Math.round(S.treasury) + ' 万两）。</p>',
      [
        { label: '拨款赈灾', primary: true, fn: () => { closeModal(); run(() => E.disasterChoice(S, true)); } },
        { label: '置之不理', fn: () => { closeModal(); run(() => E.disasterChoice(S, false)); } }
      ], { closable: false });
  } else if (pd.type === 'captive') {
    const girl = pd.girl;
    modal('献俘', '<div class="captive-portrait" data-testid="captive-portrait">' + avatar(girl.name, 'woman', 72) + '</div>' +
      '<p>敌军献上美女 <b class="msg-gold">' + esc(girl.name) + '</b>（魅力 ' + girl.meili + '），如何处置？</p>',
      [
        { label: '纳入后宫', primary: true, fn: () => { closeModal(); run(() => E.captiveChoice(S, true)); } },
        { label: '遣散还乡', fn: () => { closeModal(); run(() => E.captiveChoice(S, false)); } }
      ], { closable: false });
  }
}

/* ---------- 结局 ---------- */
function renderEnding() {
  const o = S.over;
  const a = Array.isArray(S.annals) ? S.annals : [];
  const years = a.map(x => S.era + x.year + '年');
  /* 三条国情量纲不同（银两 vs 0–100 声望），各按自身量纲归一到 0–100：
   * 府库按自身峰值，民心/皇威按百分制（下限 100，皇威可破百仍按真实比例）。
   * 这样既不会府库一高就把另两条压成贴地直线，也不会把「常年 30 民心」画成满格。 */
  const norm = (arr, domain) => {
    const peak = Math.max(Number(domain) || 1, ...arr.map(v => Number(v) || 0));
    return arr.map(v => Math.round((Number(v) || 0) / peak * 100));
  };
  const attrs = [S.attrs.wenxue, S.attrs.wuyi, S.attrs.caiyi, S.attrs.daode, S.attrs.tineng];
  /* 极盛之数：从逐年档里取峰值。
   * 原先这一栏写的是「在位／皇嗣／功过」，与碑下生平表完全重复；
   * 改成一生里的最高水位，才是生平表没说过的信息。 */
  const peakOf = k => a.reduce((m, x) => Math.max(m, Number(x[k]) || 0), 0);
  const charts = '<div class="ending-charts" data-testid="ending-charts">' +
    '<div class="ending-chart-wide"><h3>一生国情<span class="chart-sub">三条曲线各按自身量程折为百分</span></h3>' +
      lineChart([
        { name: '府库', color: '#a32525', values: norm(a.map(x => x.treasury)) },
        { name: '民心', color: '#2f7059', values: norm(a.map(x => x.minxin), 100) },
        { name: '皇威', color: '#d4a017', values: norm(a.map(x => x.huangwei), 100) }
      ], { width: 900, height: 236, labels: years, yTicks: [0, 50, 100], fill: true }) +
      (a.length > 1 ? '' : '<p class="chart-note">旧档无逐年国情，故仅记登基与宾天之数。</p>') +
    '</div>' +
    '<div class="ending-chart-radar"><h3>五德育成</h3>' +
      /* 五德以 100 为满（长局可破百，画面上按满格计），避免一项极高把其余压成中心一点 */
      radar(attrs.map(v => Math.min(100, Math.max(0, Number(v) || 0))), { size: 262, max: 100 }) +
    '</div>' +
    '<div class="ending-chart-bars"><h3>极盛之数</h3>' +
      summaryBars([
        { label: '府库', value: Math.round(Math.max(peakOf('treasury'), S.treasury)), max: 2000, unit: '万' },
        { label: '民心', value: Math.round(Math.max(peakOf('minxin'), S.minxin)), max: 100, unit: '' },
        { label: '皇威', value: Math.round(Math.max(peakOf('huangwei'), S.huangwei)), max: 300, unit: '' },
        { label: '五德', value: Math.round(Math.max.apply(null, attrs)), max: 100, unit: '' }
      ], { width: 360 }) +
    '</div></div>';
  paint($('#panel'), sceneHTML('ending', '陵寝') +
    '<div class="ending">' +
    '<div class="ending-head"><span class="ending-kicker">大行皇帝宾天</span>' +
      '<h2>驾 崩</h2>' +
      '<p class="ending-reason">' + esc(o.reason) + '</p></div>' +
    /* 谥号是全篇的落款：单独立碑，用大字、双线、朱印收束 */
    '<div class="posthumous" data-testid="posthumous">' +
      '<span class="ph-label" aria-hidden="true">谥号</span>' +
      '<span class="ph-name">' + esc(o.title) + '</span>' +
      '<span class="ph-seal" aria-hidden="true">御极<br>之宝</span></div>' +
    /* 生平表：原先「评分一行 + 两段几乎重复的叙述」把同一组数字说了两遍，
     * 碑与图之间还空出一条死白。改为六格细线表：数字一次说清，空档变成信息。 */
    '<div class="epitaph-stats" data-testid="epitaph-stats">' +
      [['在位', S.year, '年'], ['享年', S.age, '岁'],
       ['平定', E.conqueredCount(S), '国'], ['皇嗣', S.children.length, '人'],
       ['遗银', Math.round(S.treasury), '万两']].map(([k, v, u]) =>
        '<div class="es"><b>' + v + '<i>' + u + '</i></b><span>' + k + '</span></div>').join('') +
      '<div class="es is-score"><b>' + o.score + '<i>分</i></b><span>一生功过</span></div>' +
    '</div>' +
    (o.desc ? '<p class="epitaph-desc">' + esc(o.desc) + '</p>' : '') +
    charts +
    '<button class="btn primary" data-act="restart">再世为君（新游戏）</button></div>');
}

/* ---------- 启动流程：登录 / 新登基 / 难度 / 性格测试 / 内侍奏报 ---------- */
function showStartup() {
  const el = $('#startup');
  let body = '';
  const portrait = SCENE_IMGS.emperor
    ? '<img class="start-portrait" src="' + SCENE_IMGS.emperor + '" alt="皇帝御容">' : '';
  if (startupStep === 0) {
    /* 上一档读不回来时必须说清楚，否则玩家会以为进度凭空消失 */
    let saveNote = '';
    const ld = E.loadStatus ? E.loadStatus() : { status: 'empty' };
    if (ld.status === 'corrupt' || ld.status === 'newer') {
      saveNote = ld.msg + (ld.status === 'corrupt'
        ? '；原文已留在 yujilu.save.v1.bad，未被覆盖' : '');
    } else if (ld.status === 'recovered') {
      saveNote = ld.msg + (S ? '（' + S.era + S.year + '年' + DATA.months[S.month - 1] + '）' : '');
    }
    body = '<h2>御极录</h2>' +
      '<p class="start-sub">承天命，登大宝，一生功过由朕亲书。</p>' + portrait +
      (saveNote ? '<p class="start-warn" data-testid="save-warn">存档提醒：' + esc(saveNote) + '</p>' : '') +
      '<div class="start-actions">' +
      (E.hasSave() ? '<button class="btn primary" data-start="continue">继续游戏</button>' : '') +
      '<button class="btn" data-start="new">新 登 基</button>' +
      '<button class="btn ghost" data-start="help">玩法说明</button></div>' +
      '<p class="start-foot">原创独立作品 · MIT License</p>';
  } else if (startupStep === 1) {
    body = '<div class="start-step">登基 · 一 / 三</div><h3>定 年 号</h3>' +
      '<label class="start-label">年号<input id="eraInput" maxlength="4" value="' + esc(startupChoices.era) + '"></label>' +
      '<h3>择 难 度</h3><div class="start-diff">' +
      DIFFICULTIES.map(d => '<button class="btn' + (startupChoices.difficulty === d.key ? ' primary' : '') +
        '" data-start="diff:' + d.key + '"><b>' + d.name + '</b><small>' + d.desc + '</small></button>').join('') +
      '</div><div class="start-actions"><button class="btn" data-start="toTemper">下一步 →</button>' +
      '<button class="btn ghost" data-start="back">← 返回</button></div>';
  } else if (startupStep >= 2 && startupStep <= 4) {
    const q = TEMPER_QUESTIONS[startupStep - 2];
    body = '<div class="start-step">性格测试 · 第 ' + (startupStep - 1) + ' / 3 题</div>' +
      '<h3>' + q.q + '</h3><div class="start-actions start-quiz">' +
      q.opts.map(([k, label]) => '<button class="btn" data-start="answer:' + k + '">' + label + '</button>').join('') +
      '</div><button class="btn ghost" data-start="back">← 返回</button>';
  } else if (startupStep === 5) {
    const t = TEMPER_RESULT[startupChoices.temperament] || TEMPER_RESULT.wen;
    const d = DIFFICULTIES.find(x => x.key === startupChoices.difficulty) || DIFFICULTIES[1];
    body = '<div class="start-step">登基 · 三 / 三</div>' +
      '<h3>秉性：' + t.name + '</h3><p class="start-sub">' + t.desc + '</p>' + portrait +
      '<p class="start-summary">年号 ' + esc(startupChoices.era) + ' · 难度 ' + d.name + '</p>' +
      '<div class="start-actions"><button class="btn primary" data-start="begin">开始登基</button>' +
      '<button class="btn ghost" data-start="back">← 重答末题</button></div>';
  } else if (startupStep === 6) {
    body = '<h3>玩法说明</h3><div class="start-help">' +
      DATA.help.map(h => '<p>' + esc(h) + '</p>').join('') + '</div>' +
      '<button class="btn" data-start="helpBack">← 返回</button>';
  }
  el.innerHTML = '<div class="start-box" data-testid="start-box">' + body + '</div>';
  layerPush(el);
  /* 六步每步都重绘 innerHTML，焦点会掉回 body；每步都重新送进去 */
  focusInto(el);
  startupVisible = true;
}
function closeStartup() {
  const el = $('#startup');
  el.classList.add('hidden');
  el.innerHTML = '';
  layerDrop(el);
  const p = $('#panel');
  if (p && typeof p.focus === 'function') { try { p.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ } }
  startupVisible = false;
  startupStep = 0;
}
function tallyTemperament() {
  const tally = { wen: 0, wu: 0, ren: 0 };
  startupChoices.answers.forEach(k => { if (tally[k] !== undefined) tally[k]++; });
  return Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0] || 'wen';
}
/* 新开一局：头像池位随新局重排，否则旧局的人名会把脸占住，
 * 新大臣全落到剩下的几张上 */
function freshState() {
  resetFaces();
  return E.newGame();
}

function startNewGame() {
  const c = startupChoices;
  const d = DIFFICULTIES.find(x => x.key === c.difficulty) || DIFFICULTIES[1];
  const t = TEMPER_RESULT[c.temperament] || TEMPER_RESULT.wen;
  S = freshState();
  S.era = c.era || '元熙';
  S.treasury = d.treasury; S.minxin = d.minxin; S.huangwei = d.huangwei;
  Object.keys(t.attrs || {}).forEach(k => { S.attrs[k] += t.attrs[k]; });
  Object.keys(t.vitals || {}).forEach(k => { S.vitals[k] += t.vitals[k]; });
  S.startup = { era: c.era, difficulty: c.difficulty, temperament: c.temperament };
  E.save(S);
  warnIfSaveFailed();
  placeView = null; prevVitals = null; courtTab = 'li';
  lastEdictKey = '';
  closeStartup();
  render();
  showEdict();
}
function edictText() {
  const i = (S.year * 12 + S.month) % EDICTS.length;
  return EDICTS[i] + ' 今国库 ' + Math.round(S.treasury) + ' 万两，民心 ' + S.minxin + '，皇威 ' + S.huangwei + '。';
}
function showEdict() {
  const el = $('#edict');
  lastEdictFocus = (typeof document !== 'undefined' && document.activeElement) || null;
  el.innerHTML = '<div class="edict-box" data-testid="edict-box">' +
    '<div class="edict-head"><span class="edict-seal">奏</span>小桂子 · 每日奏报</div>' +
    '<p>' + esc(edictText()) + '</p>' +
    '<button class="btn primary" data-edict="close">知道了</button></div>';
  layerPush(el);
  focusInto(el);
}
function closeEdict() {
  const el = $('#edict');
  el.classList.add('hidden');
  el.innerHTML = '';
  layerDrop(el);
  if (lastEdictFocus && typeof lastEdictFocus.focus === 'function') {
    try { lastEdictFocus.focus({ preventScroll: true }); } catch (e) { /* 已移除 */ }
    lastEdictFocus = null;
  }
}
/* 每日清晨、未上朝、且本月未奏报过时弹出；不写存档、不复用 #modal */
function maybeEdict(force) {
  if (!S || startupVisible || S.over || S.pending) return;
  if (S.period !== 0 || S.inCourt) return;
  const key = S.year + '-' + S.month;
  if (!force && key === lastEdictKey) return;
  lastEdictKey = key;
  showEdict();
}

/* ---------- 事件绑定 ---------- */
const CLICK_SEL = '[data-act],[data-goto],[data-tab],[data-dismiss],[data-tax],[data-trade],[data-recruit],[data-campaign],[data-build],[data-visit],[data-accompany],[data-keju],[data-decree]';
function pickTarget(e) {
  const t = e.target;
  if (t && typeof t.closest === 'function') {
    const c = t.closest(CLICK_SEL);
    if (c) return c;
  }
  return t;
}

function bindEvents() {
  $('#topbtns').addEventListener('click', e => {
    const cmd = e.target.dataset ? e.target.dataset.cmd : undefined;
    if (!cmd) return;
    if (cmd === 'save' || cmd === 'load') { showSlotsModal(); }
    else if (cmd === 'restart') {
      modal('新游戏', '<p>确定要放弃当前进度，重新登基吗？</p>', [
        { label: '确定', primary: true, fn: () => { closeModal(); S = freshState(); placeView = null; prevVitals = null; E.save(S); render(); warnIfSaveFailed(); } },
        { label: '取消', fn: closeModal }
      ]);
    }
    else if (cmd === 'systems') showSystemsModal();
    else if (cmd === 'help') {
      modal('玩法说明', DATA.help.map(h => '<p>' + esc(h) + '</p>').join(''), [{ label: '朕知道了', primary: true, fn: closeModal }]);
    }
  });

  $('#panel').addEventListener('click', e => {
    const t = pickTarget(e);
    const d = t.dataset || {};
    if (d.tab) { courtTab = d.tab; audiencePost = d.officer || OFFICER_POST[d.tab] || null; render(); return; }
    if (d.goto) { placeView = d.goto; render(); return; }
    if (d.dismiss) run(() => E.dismiss(S, d.dismiss));
    else if (d.decree) run(() => E.decree(S, d.decree));
    else if (d.tax !== undefined) run(() => E.setTax(S, parseFloat(d.tax)));
    else if (d.trade) run(() => E.startTrade(S, parseInt(d.trade)));
    else if (d.recruit) run(() => E.recruitSoldiers(S, parseInt(d.recruit)));
    else if (d.campaign) run(() => E.campaign(S, parseInt(d.campaign)));
    else if (d.build) run(() => E.build(S, d.build));
    else if (d.visit) run(() => E.haremVisit(S, parseInt(d.visit)));
    else if (d.accompany) run(() => E.haremAccompany(S, parseInt(d.accompany)));
    else if (d.act) {
      const act = d.act;
      if (act === 'holdCourt') run(() => E.holdCourt(S));
      else if (act === 'skipCourt') run(() => E.skipCourt(S));
      else if (act === 'endCourt') run(() => E.endCourt(S));
      else if (act === 'sleep') run(() => E.sleep(S));
      else if (act === 'closePlace') { placeView = null; render(); }
      else if (act === 'restart') { S = freshState(); placeView = null; prevVitals = null; E.save(S); render(); warnIfSaveFailed(); }
      else if (E.actions[act]) { placeView = null; run(() => E.actions[act](S)); }
      else if (act === 'recruitCandidates') run(() => E.recruitCandidates(S));
      else if (act === 'keju') run(() => E.keju(S));
      else if (act === 'sacrifice') run(() => E.sacrifice(S));
      else if (act === 'census') run(() => E.census(S));
      else if (act === 'trainArmy') run(() => E.trainArmy(S));
      else if (act === 'investigate') run(() => E.investigate(S));
      else if (act === 'selectShow') run(() => E.selectShow(S));
      else if (act === 'makeHeir') run(() => E.makeHeir(S));
      else if (act === 'openDept') { showDeptModal(d.dept || courtTab); }
    }
  });

  $('#panel').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset && t.dataset.appoint && t.value) run(() => E.appoint(S, t.value, parseInt(t.dataset.appoint)));
  });

  const m = $('#modal');
  m.addEventListener('click', e => {
    const target = e.target;
    /* 点遮罩关闭（决策类弹窗禁止） */
    if (target === m || (target && target.id === 'modal')) {
      if (modalClosable) closeModal();
      return;
    }
    /* 部务弹窗：切部只换右列内容，不重建弹窗（与万象页签同一策略） */
    const dt = (e.target && typeof e.target.closest === 'function')
      ? e.target.closest('[data-depttab]') : null;
    if (dt && dt.dataset && dt.dataset.depttab) {
      deptOpen = dt.dataset.depttab;
      courtTab = deptOpen;
      renderDeptBody();
      const m2 = $('#modal');
      let done = false;
      if (m2 && typeof m2.querySelectorAll === 'function') {
        const btns = m2.querySelectorAll('.dept-nav-btn');
        if (btns && typeof btns.forEach === 'function') {
          btns.forEach(b => {
            const on = b.getAttribute('data-depttab') === deptOpen;
            b.classList[on ? 'add' : 'remove']('primary');
            if (on) b.setAttribute('aria-current', 'true');
            else b.removeAttribute('aria-current');
          });
          done = true;
        }
      }
      if (!done) { closeModal(); showDeptModal(deptOpen); }
      return;
    }
    const dens = (e.target && typeof e.target.closest === 'function')
      ? e.target.closest('[data-density]') : null;
    if (dens && dens.dataset && dens.dataset.density) {
      densityMode = dens.dataset.density;
      if (document.body) document.body.className = 'period-' + S.period + ' season-' + seasonOf(S.month) +
        ' density-' + densityMode;
      closeModal(); showSystemsModal();
      return;
    }
    const tab = (e.target && typeof e.target.closest === 'function')
      ? e.target.closest('[data-systab]') : null;
    if (tab && tab.dataset && tab.dataset.systab) {
      const i = (E.SYSTEMS || []).findIndex(x => x.meta.id === tab.dataset.systab);
      if (i >= 0) {
        systemTab = i;
        /* 页签切换只切显隐，不重建整个弹窗，滚动位置与焦点都保留 */
        const m2 = $('#modal');
        let done = false;
        if (m2 && typeof m2.querySelectorAll === 'function') {
          const btns = m2.querySelectorAll('.sys-nav-btn');
          const secs = m2.querySelectorAll('.sys-section');
          if (btns && secs && typeof btns.forEach === 'function' && typeof secs.forEach === 'function') {
            btns.forEach((b, bi) => {
              if (bi === i) { b.classList.add('primary'); b.setAttribute('aria-current', 'true'); }
              else { b.classList.remove('primary'); b.removeAttribute('aria-current'); }
            });
            secs.forEach((sec, si) => {
              if (si === i) sec.classList.remove('sys-off');
              else sec.classList.add('sys-off');
            });
            /* 换系统时内容列回到顶部；左导航不动，否则每次切换都要重新找页签 */
            const col = m2.querySelector('.sys-sections');
            if (col) col.scrollTop = 0;
            done = true;
          }
        }
        if (!done) { closeModal(); showSystemsModal(); }
      }
      return;
    }
    const sys = (e.target && typeof e.target.closest === 'function')
      ? e.target.closest('[data-sys]') : null;
    if (sys && sys.dataset && sys.dataset.sys) {
      const r = E.runSystem(S, sys.dataset.sys);
      if (r && !r.ok && r.msg) toast(r.msg, true);
      else { closeModal(); showSystemsModal(); render(); }
      return;
    }
    /* 存档面板：存 / 读 / 删三件事，覆盖与删除走行内二次确认 */
    const sl = (e.target && typeof e.target.closest === 'function')
      ? e.target.closest('[data-slotsave],[data-slotload],[data-slotdel],[data-slotcancel]') : null;
    if (sl && sl.dataset) {
      const ds = sl.dataset;
      const raw = ds.slotsave || ds.slotload || ds.slotdel || ds.slotcancel;
      const id = parseInt(raw, 10);
      const info = (E.slots() || []).find(x => x.id === id);
      const name = info ? info.name : '存档';
      if (ds.slotcancel !== undefined) { slotConfirm = null; refreshSlots(); return; }
      if (ds.slotsave !== undefined) {
        const needsConfirm = info && !info.empty &&
          !(slotConfirm && slotConfirm.id === id && slotConfirm.act === 'save');
        if (needsConfirm) { slotConfirm = { id, act: 'save' }; refreshSlots(); return; }
        const r = E.saveToSlot(S, id);
        slotConfirm = null;
        refreshSlots();
        toast(r && r.ok ? '已存入' + name + '。' : ((r && r.msg) || '存入失败。'), r && r.ok ? 'good' : true);
        return;
      }
      if (ds.slotdel !== undefined) {
        if (!(slotConfirm && slotConfirm.id === id && slotConfirm.act === 'del')) {
          slotConfirm = { id, act: 'del' }; refreshSlots(); return;
        }
        E.removeSlot(id);
        slotConfirm = null;
        refreshSlots();
        toast('已删除' + name + '。');
        return;
      }
      if (ds.slotload !== undefined) {
        const s = E.loadSave(id);
        if (s) {
          S = s; placeView = null; prevVitals = null; slotConfirm = null;
          closeModal(); render(); maybeEdict(true);
          toast('已读取' + name + '。', 'good');
        } else {
          const st = E.loadStatus ? E.loadStatus() : null;
          toast((st && st.msg) || '读档失败。', true);
          refreshSlots();
        }
        return;
      }
    }
    const t = pickTarget(e);
    if (t.dataset && t.dataset.keju) { closeModal(); run(() => E.kejuPick(S, parseInt(t.dataset.keju))); }
  });

  /* 启动流程：登录 / 新登基 / 难度 / 性格测试 */
  $('#startup').addEventListener('click', e => {
    const t = (e.target && typeof e.target.closest === 'function')
      ? e.target.closest('[data-start]') : e.target;
    const d = t && t.dataset ? t.dataset.start : null;
    if (!d) return;
    if (d === 'continue') { closeStartup(); maybeEdict(true); }
    else if (d === 'new') {
      startupStep = 1;
      startupChoices = { era: '元熙', difficulty: 'normal', answers: [], temperament: 'wen' };
      showStartup();
    }
    else if (d === 'help') { startupStep = 6; showStartup(); }
    else if (d === 'helpBack') { startupStep = 0; showStartup(); }
    else if (d === 'back') { startupStep = Math.max(0, startupStep - 1); showStartup(); }
    else if (d.indexOf('diff:') === 0) { startupChoices.difficulty = d.slice(5); showStartup(); }
    else if (d === 'toTemper') {
      const inp = document.querySelector('#eraInput');
      const v = inp && inp.value ? String(inp.value).trim().slice(0, 4) : '';
      startupChoices.era = v || '元熙';
      startupStep = 2; showStartup();
    }
    else if (d.indexOf('answer:') === 0) {
      startupChoices.answers.push(d.slice(7));
      if (startupStep >= 4) { startupChoices.temperament = tallyTemperament(); startupStep = 5; }
      else startupStep++;
      showStartup();
    }
    else if (d === 'begin') startNewGame();
  });

  /* 内侍奏报：点按钮或点遮罩关闭 */
  $('#edict').addEventListener('click', e => {
    const ed = $('#edict');
    if (e.target === ed) { closeEdict(); return; }
    const t = (e.target && typeof e.target.closest === 'function')
      ? e.target.closest('[data-edict]') : e.target;
    if (t && t.dataset && t.dataset.edict === 'close') closeEdict();
  });

  /* ESC 关闭 + 焦点归还 */
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    if (!m.classList.contains('hidden') && modalClosable) { closeModal(); return; }
    const ed = $('#edict');
    if (ed && !ed.classList.contains('hidden')) closeEdict();
  });
}

/* ---------- 启动 ---------- */
function init() {
  const loaded = E.loadSave();
  /* 读不到档时先造一局但不落档：玩家还没选定年号难度，不该替他写一份「继续游戏」 */
  S = loaded || E.newGame(true);
  const bn = $('#bannerScene');
  if (bn) bn.innerHTML = SCENE_IMGS.banner
    ? '<img src="' + SCENE_IMGS.banner + '" alt="宫阙山河" onerror="window.__sceneFallback(this,\'banner\')">'
    : '<div class="scene-art">' + SCENES.banner(1) + '</div>';
  bindEvents();
  showStartup();
  render();
}

document.addEventListener('DOMContentLoaded', init);
