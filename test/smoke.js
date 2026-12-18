/* UI 冒烟测试：用最小 DOM 桩加载 ui.js，驱动渲染与点击，捕获运行时错误 */

/* ---------- 最小 DOM 桩 ---------- */
function makeEl(tag) {
  const el = {
    tagName: tag || 'div',
    _innerHTML: '',
    children: [],
    dataset: {},
    style: {},
    scrollTop: 0,
    scrollHeight: 0,
    className: '',
    textContent: '',
    value: '',
    onclick: null,
    _listeners: {},
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    },
    set innerHTML(v) { this._innerHTML = v; this.children = []; },
    get innerHTML() { return this._innerHTML; },
    appendChild(c) { this.children.push(c); },
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
    /* 只支持「单属性选择器 + 逗号并列」这种最常用的形态，够跑存档面板那套分支 */
    closest(sel) {
      const parts = String(sel || '').split(',');
      for (let i = 0; i < parts.length; i++) {
        const m = /^\s*\[data-([\w-]+)\]\s*$/.exec(parts[i]);
        if (!m) continue;
        const key = m[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
        if (this.dataset && this.dataset[key] !== undefined) return this;
      }
      return null;
    },
    querySelector(sel) { return getEl(this._id + ' ' + sel); },
    fire(type, ev) { (this._listeners[type] || []).forEach(fn => fn(ev || { target: { dataset: {} } })); }
  };
  return el;
}
const elCache = {};
function getEl(sel) {
  if (!elCache[sel]) { elCache[sel] = makeEl(); elCache[sel]._id = sel; }
  return elCache[sel];
}

globalThis.window = globalThis;
globalThis.document = {
  body: { className: '' },
  querySelector: getEl,
  createElement: tag => makeEl(tag),
  addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
  _listeners: {},
  fire(type, ev) { (this._listeners[type] || []).forEach(fn => fn(ev || {})); }
};

/* ---------- 内存版 localStorage：让存档走真实路径而不是「不可用」分支 ---------- */
const _kv = new Map();
globalThis.localStorage = {
  getItem: k => (_kv.has(k) ? _kv.get(k) : null),
  setItem: (k, v) => { _kv.set(k, String(v)); },
  removeItem: k => { _kv.delete(k); },
  clear: () => { _kv.clear(); }
};

/* ---------- 加载游戏（先桩后导入） ---------- */
const { Engine: E } = await import('../src/engine.js');
const { SCENE_ASSETS } = await import('../src/scene-assets.js');
await import('../src/ui.js');

let failures = 0;
function check(cond, label) {
  if (!cond) { failures++; console.error('  ✗ ' + label); }
  else console.log('  ✓ ' + label);
}
function panel() { return getEl('#panel').innerHTML; }
function clickPanel(dataset) { getEl('#panel').fire('click', { target: { dataset } }); }

/* ---------- 启动 ---------- */
console.log('== 启动 ==');
document.fire('DOMContentLoaded');
check(panel().indexOf('宣政殿') >= 0, '初始渲染宣政殿');
check(getEl('#clock').innerHTML.indexOf('元熙') >= 0, '时钟显示年号');
check(getEl('#vitals').innerHTML.indexOf('国库') >= 0, '状态条渲染');
check(getEl('#attrs').innerHTML.indexOf('文学') >= 0, '属性栏渲染');
check(getEl('#bannerScene').innerHTML.length > 10, '页头横幅渲染');
check(/^period-0 season-\w+ density-\w+$/.test(globalThis.document.body.className), '时段 / 季节 / 密度氛围类名');
check(getEl('#clock').innerHTML.indexOf('clock-dots') >= 0, '时钟含四时段点阵');
check(getEl('#clock').innerHTML.indexOf('政务 ') >= 0, '时钟含本月政务进度');
check(getEl('#attrs').innerHTML.indexOf('史官评定') >= 0, '侧栏显示史官评定预测');
check(panel().indexOf('data-testid="agenda"') >= 0, '清晨主界面显示御前急务');
/* P3 启动流程走独立层，不应干扰主面板与弹窗 */
check(getEl('#startup').innerHTML.indexOf('新 登 基') >= 0, '启动页渲染登录入口');
check(getEl('#edict').innerHTML.length === 0, '启动页可见时不弹内侍奏报');
getEl('#startup').fire('click', { target: { dataset: { start: 'new' } } });
check(getEl('#startup').innerHTML.indexOf('定 年 号') >= 0, '新登基进入年号与难度');
check(getEl('#startup').innerHTML.indexOf('data-start="diff:hard"') >= 0, '三档难度选项渲染');
getEl('#startup').fire('click', { target: { dataset: { start: 'toTemper' } } });
check(getEl('#startup').innerHTML.indexOf('性格测试') >= 0, '进入性格测试');
getEl('#startup').fire('click', { target: { dataset: { start: 'helpBack' } } });
check(getEl('#startup').innerHTML.indexOf('新 登 基') >= 0, '返回启动首页');
/* v2 界面组件：一律用 data-testid 断言，改 DOM 结构不会误伤 */
check(getEl('#vitals').innerHTML.indexOf('data-testid="vital"') >= 0, '状态指标卡渲染');
check(getEl('#vitals').innerHTML.indexOf('class="vbar"') >= 0, '指标卡含进度条');
check(getEl('#attrs').innerHTML.indexOf('data-testid="meter"') >= 0, '御览横条渲染');
check(getEl('#log').innerHTML.indexOf('data-testid="log-group"') >= 0, '起居注按年月分组');
/* 横幅兼容两种形态：清单里有图就用位图，没图就回退程序化 SVG */
const bannerHTML = getEl('#bannerScene').innerHTML;
check(
  SCENE_ASSETS.banner
    ? bannerHTML.indexOf('<img src="' + SCENE_ASSETS.banner + '"') >= 0
    : bannerHTML.indexOf('<svg') >= 0,
  SCENE_ASSETS.banner ? '横幅使用已登记的位图素材' : '横幅回退为程序化 SVG'
);
check(
  bannerHTML.indexOf('assets/scenes/') < 0 || !!SCENE_ASSETS.banner,
  '横幅不引用未登记的图片'
);

/* ---------- 上朝与各部 ---------- */
console.log('== 上朝 ==');
clickPanel({ act: 'holdCourt' });
check(panel().indexOf('早朝') >= 0, '上朝后显示早朝面板');
check(panel().indexOf('data-testid="court-tabs"') >= 0, '六部分段导航渲染');
check(panel().indexOf('class="badge"') >= 0, '六部导航含待办角标');
check(panel().indexOf('data-testid="dept-bar"') >= 0, '六部入口条渲染');
check((panel().match(/data-dept="/g) || []).length === 6, '六部入口共 6 个');
check(panel().indexOf('data-testid="court-body"') < 0, '六部详情不再常驻主视图');
check((panel().match(/data-officer=/g) || []).length === 8, '殿下站班 8 员全部列出');
check(panel().indexOf('点选召对') >= 0 && panel().indexOf('左右滑动查看') < 0,
  '站班提示为点选召对，不再提示横滑');
check(panel().indexOf('data-testid="decree-panel"') >= 0, '本部政务面板渲染');
check((getEl('#decreePanel').innerHTML.match(/data-decree=/g) || []).length >= 8, '每部至少 8 项政务');
check(getEl('#decreePanel').innerHTML.indexOf('class="fx ') >= 0, '政务卡显示效果预告标签');
check(getEl('#decreePanel').innerHTML.indexOf('decreeNext') >= 0, '政务卡提供下一件待办直达');
check(panel().indexOf('dept-btn') >= 0, '朝堂接入六部模块入口');
clickPanel({ decree: 'kaoke' });
check(getEl('#log').innerHTML.indexOf('允行') >= 0, '政务指令可执行并记入起居注');
for (const tab of ['hu', 'li2', 'bing', 'xing', 'gong', 'li']) {
  clickPanel({ act: 'openDept', dept: tab });
  check(getEl('#courtBody').innerHTML.length > 100, '部务弹窗切换到' + tab + '部');
}
check(getEl('#modal').innerHTML.indexOf('dept-nav-btn') >= 0, '部务弹窗含六部竖排导航');
check((getEl('#modal').innerHTML.match(/data-depttab=/g) || []).length === 6, '部务弹窗六部页签齐全');
check(getEl('#courtBody').innerHTML.indexOf('百官考核') >= 0, '吏部官员表渲染');
check(getEl('#courtBody').innerHTML.indexOf('data-testid="candidate-scroll"') >= 0, '候补人物卡可滚动区渲染');
check((getEl('#courtBody').innerHTML.match(/data-testid="candidate"/g) || []).length >= 8, '初始至少 8 位候补人物');
clickPanel({ act: 'recruitCandidates' });
check((getEl('#courtBody').innerHTML.match(/data-testid="candidate"/g) || []).length >= 10, '张榜招贤后人物增多');
/* 头像改为生图后是 <img class="av-img">，不再是内联 <svg> */
check(getEl('#courtBody').innerHTML.indexOf('class="av-img"') >= 0 &&
  getEl('#courtBody').innerHTML.indexOf('assets/portraits/faces/') >= 0, '官员头像渲染');
check(getEl('#courtBody').innerHTML.indexOf('class="table-wrap"') >= 0, '官员表套滚动容器（sticky 表头）');
check(getEl('#courtBody').innerHTML.indexOf('class="num') >= 0, '数值列右对齐');
// 正月不行科举，先推进到二月再试
clickPanel({ act: 'endCourt' });
clickPanel({ act: 'rest' });
clickPanel({ act: 'rest' });
clickPanel({ act: 'sleep' });
clickPanel({ act: 'holdCourt' });
clickPanel({ tab: 'li2' });
clickPanel({ act: 'keju' });
check(getEl('#modal').innerHTML.indexOf('科举放榜') >= 0, '科举弹窗');
check(getEl('#modal').innerHTML.indexOf('钦点') >= 0, '弹窗含钦点按钮');
// 点“全部落榜”（真实按钮走 modal 创建路径）
const actionsStub = getEl('#modal .actions');
const 落榜Btn = actionsStub.children.find(b => b.textContent === '全部落榜');
check(!!落榜Btn, '落榜按钮已创建');
if (落榜Btn) 落榜Btn.onclick();
check(getEl('#modal').classList.contains('hidden'), '选择后弹窗关闭');
clickPanel({ act: 'endCourt' });
check(panel().indexOf('皇城舆图') >= 0, '退朝后显示皇城舆图');
check(panel().indexOf('data-goto') >= 0, '舆图含可点击区域');
check(panel().indexOf('data-testid="place-grid"') >= 0, '地点快捷入口渲染');
check(panel().indexOf('class="place-seal"') >= 0, '地点卡含印章图标');
check(panel().indexOf('data-testid="map"') >= 0, '舆图节点带 testid');

/* ---------- 地点与自由行动 ---------- */
console.log('== 地点与自由行动 ==');
clickPanel({ goto: 'study' });
check(panel().indexOf('藏书阁') >= 0 && panel().indexOf('苦读诗书') >= 0, '藏书阁地点页');
clickPanel({ act: 'study' });
check(panel().indexOf('皇城舆图') >= 0, '行动后返回舆图并推进时段');
clickPanel({ goto: 'martial' });
check(panel().indexOf('习武场') >= 0, '习武场地点页');
clickPanel({ act: 'martial' });
check(panel().indexOf('安寝') >= 0, '深夜显示安寝面板');
clickPanel({ act: 'sleep' });
check(panel().indexOf('宣政殿') >= 0 || getEl('#modal').innerHTML.indexOf('灾情') >= 0, '安寝进入新月');

/* ---------- 后宫 ---------- */
console.log('== 后宫 ==');
clickPanel({ act: 'skipCourt' });
clickPanel({ goto: 'harem' });
check(panel().indexOf('后宫') >= 0 && panel().indexOf('皇后') >= 0, '后宫面板显示皇后');
clickPanel({ act: 'closePlace' });
check(panel().indexOf('皇城舆图') >= 0, '返回舆图');

/* ---------- 连续跑 24 个月 ---------- */
console.log('== 长跑 ==');
let err = null;
try {
  for (let i = 0; i < 24; i++) {
    clickPanel({ act: 'holdCourt' });
    if (panel().indexOf('早朝') < 0) clickPanel({ act: 'skipCourt' });
    else clickPanel({ act: 'endCourt' });
    clickPanel({ goto: 'study' });
    clickPanel({ act: 'study' });
    clickPanel({ act: 'rest' });
    clickPanel({ act: 'sleep' });
    const m = getEl('#modal');
    if (m.innerHTML.indexOf('灾情急报') >= 0) m.classList.add('hidden');
  }
} catch (e) { err = e; }
check(!err, '24 个月面板驱动无异常' + (err ? '：' + err.message : ''));
check(getEl('#log').innerHTML.length > 100, '起居注有内容');

/* ---------- 顶栏 / 弹窗无障碍 / 轻提示 ---------- */
console.log('== 顶栏与弹窗 ==');
try {
  getEl('#topbtns').fire('click', { target: { dataset: { cmd: 'help' } } });
  check(getEl('#modal').innerHTML.indexOf('玩法说明') >= 0, '帮助弹窗');
  check(getEl('#modal').innerHTML.indexOf('role="dialog"') >= 0, '弹窗带 ARIA dialog');
  check(getEl('#modal').innerHTML.indexOf('aria-modal="true"') >= 0, '弹窗声明 aria-modal');
  document.fire('keydown', { key: 'Escape' });
  check(getEl('#modal').classList.contains('hidden'), 'ESC 可关闭普通弹窗');
  getEl('#topbtns').fire('click', { target: { dataset: { cmd: 'save' } } });
  check(getEl('#modal').innerHTML.indexOf('data-testid="slot-list"') >= 0, '存档按钮打开多档面板');
  check(getEl('#modal').innerHTML.indexOf('自动存档') >= 0, '面板含自动档');
  check((getEl('#modal').innerHTML.match(/data-slotrow="/g) || []).length === 4, '面板列出 4 档');

  /* 存入：先走一次配额失败，再走一次成功——失败不能再谎报「已存入」 */
  const hitSlot = id => {
    const b = document.createElement('button');
    b.dataset.slotsave = String(id);
    getEl('#modal').fire('click', { target: b });
  };
  const realStore = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: () => null,
    setItem() { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; },
    removeItem() { }, clear() { }
  };
  getEl('#toast').innerHTML = '';
  hitSlot(2);
  check(getEl('#toast').innerHTML.indexOf('未保存') >= 0, '写入失败时提示未保存，不再谎报已存入');
  globalThis.localStorage = realStore;
  getEl('#toast').innerHTML = '';
  hitSlot(2);
  check(getEl('#toast').innerHTML.indexOf('已存入存档二') >= 0, '存入指定档后给出明确回执');
  getEl('#modal').fire('click', { target: { dataset: {} } });
  getEl('#topbtns').fire('click', { target: { dataset: { cmd: 'systems' } } });
  check(getEl('#modal').innerHTML.indexOf('朝野诸务') >= 0, '万象面板聚合扩展系统');
  check(getEl('#modal').innerHTML.indexOf('data-sys=') >= 0, '系统按钮统一 data-sys 分发');
  const sysIds = ['cards', 'exams', 'warfare', 'diplomacy', 'factions', 'children', 'treasury', 'goals', 'events'];
  const sysHTML = getEl('#modal').innerHTML;
  check(sysIds.every(id => sysHTML.indexOf('data-sys="' + id + '|') >= 0), '9 个系统均已挂载并有可执行按钮');
  check((sysHTML.match(/class="sys-section/g) || []).length >= 9, '万象面板渲染 9 个系统分区');
  check((sysHTML.match(/data-systab="/g) || []).length >= 9, '万象面板提供 9 个系统页签');
  getEl('#modal').fire('click', {
    target: { closest: sel => (sel === '[data-systab]' ? { dataset: { systab: 'warfare' } } : null) }
  });
  check(getEl('#modal').innerHTML.indexOf('data-systab="warfare" aria-current="true"') >= 0,
    '点击页签可切换到军府系统');
  getEl('#topbtns').fire('click', { target: { dataset: { cmd: 'systems' } } });
  getEl('#modal').fire('click', {
    target: { closest: sel => (sel === '[data-sys]' ? { dataset: { sys: 'events|next|1' } } : null) }
  });
  const afterSys = getEl('#modal').innerHTML;
  check(afterSys.indexOf('role="dialog"') >= 0 &&
    (afterSys.indexOf('朝野诸务') >= 0 || afterSys.indexOf('献俘') >= 0 ||
     afterSys.indexOf('灾情急报') >= 0 || afterSys.indexOf('科举放榜') >= 0),
    '系统动作后弹窗正常重建（季末急报可优先覆盖）');
  getEl('#modal').fire('click', {
    target: { closest: sel => (sel === '[data-sys]' ? { dataset: { sys: 'bogus|nope|1' } } : null) }
  });
  check(getEl('#toast').innerHTML.indexOf('未知系统') >= 0 || getEl('#modal').innerHTML.indexOf('朝野诸务') >= 0,
    '未知系统指令不导致崩溃');
  document.fire('keydown', { key: 'Escape' });
} catch (e) { check(false, '顶栏按钮异常：' + e.message); }

/* ---------- 场景资源：所有位图引用都必须来自构建期清单 ---------- */
console.log('== 场景资源 ==');
const declared = Object.values(SCENE_ASSETS);
const sceneRefs = (panel() + bannerHTML).match(/assets\/scenes\/[\w.-]+/g) || [];
check(sceneRefs.every(r => declared.indexOf(r) >= 0), '只引用清单内已登记的场景位图');
check(sceneRefs.length > 0 || panel().indexOf('onerror=') < 0, '无位图时不产生 onerror 兜底');
check(declared.length >= 1, '构建期清单已登记位图素材');

console.log(failures === 0 ? '\nUI 冒烟全部通过 ✓' : '\n有 ' + failures + ' 项失败 ✗');
process.exit(failures === 0 ? 0 : 1);
