/* 御极录 · 无头数值模拟（本仓库原创）
 * 用两种极端剧本驱动引擎，检查长周期结算、结局判定与状态可序列化性。
 */
import { DATA } from '../src/data.js';
import { Engine as E } from '../src/engine.js';

let failures = 0;
function check(cond, label) {
  if (!cond) { failures++; console.error('  ✗ ' + label); }
  else console.log('  ✓ ' + label);
}

function settle(s) {
  if (!s.pending) return;
  if (s.pending.type === 'disaster') E.disasterChoice(s, true);
  else if (s.pending.type === 'captive') E.captiveChoice(s, false);
  else if (s.pending.type === 'keju') E.kejuPick(s, s.pending.list[0].id);
}

function toNight(s) {
  let guard = 0;
  while (s.period < 3 && guard++ < 8) E.actions.rest(s);
}

/* 勤勉剧本：临朝、修习、小憩、安寝 */
function diligentRun() {
  const s = E.newGame();
  let months = 0;
  while (!s.over && months < 700) {
    if (s.period === 0) { E.holdCourt(s); E.endCourt(s); }
    E.actions.study(s);
    E.actions.rest(s);
    toNight(s);
    E.sleep(s);
    settle(s);
    months++;
  }
  return { s, months };
}

/* 纵逸剧本：罢朝、游宴、少休、安寝 */
function carelessRun() {
  const s = E.newGame();
  let months = 0;
  while (!s.over && months < 700) {
    if (s.period === 0) E.skipCourt(s);
    E.actions.lihuayuan(s);
    E.actions.lihuayuan(s);
    toNight(s);
    E.sleep(s);
    settle(s);
    months++;
  }
  return { s, months };
}

console.log('== 引擎契约 ==');
const required = [
  'newGame', 'save', 'loadSave', 'hasSave', 'holdCourt', 'skipCourt', 'endCourt',
  'dismiss', 'appoint', 'keju', 'kejuPick', 'sacrifice', 'startTrade', 'setTax',
  'census', 'recruitSoldiers', 'trainArmy', 'campaign', 'captiveChoice', 'build',
  'investigate', 'haremVisit', 'haremAccompany', 'selectShow', 'makeHeir', 'sleep',
  'nextMonth', 'disasterChoice', 'armyPower', 'avgQinglian', 'conqueredCount', 'canCourt'
];
check(required.every(k => typeof E[k] === 'function'), '对外方法齐备（' + required.length + ' 项）');
check(Object.keys(E.actions).length >= 10, '各处修习动作齐备');
check(DATA.countries.length === 5 && DATA.posts.length === 8, '设定表完整');

console.log('== 勤勉模拟 ==');
const d = diligentRun();
check(!!d.s.over, '勤勉剧本终有结局');
check(d.months > 12, '勤勉剧本跨越多年（' + d.months + ' 月）');
check(!!d.s.over && typeof d.s.over.title === 'string' && d.s.over.title.length > 0, '结局给出谥号');
check(d.s.treasury > -100000, '府库结算未溢出');
console.log('  结局: ' + (d.s.over ? d.s.over.title : '未终') + ' | 在位 ' + d.s.year + ' 年 | 民心 ' +
  Math.round(d.s.minxin) + ' | 府库 ' + Math.round(d.s.treasury));

console.log('== 纵逸模拟 ==');
const c = carelessRun();
check(!!c.s.over, '纵逸剧本终有结局');
check(c.months > 6, '纵逸剧本可推进（' + c.months + ' 月）');
console.log('  结局: ' + (c.s.over ? c.s.over.title : '未终') + ' | 在位 ' + c.s.year + ' 年 | 民心 ' +
  Math.round(c.s.minxin) + ' | 府库 ' + Math.round(c.s.treasury));

/* 治世剧本：临朝必行安民之政，验证「勤政能把民心拉回高位」，
 * 也防止数值回归/派系扣减再次退化成「怎么玩都只能到 30」的死局。 */
function reignRun() {
  const s = E.newGame();
  const good = [];
  Object.keys(DATA.decrees).forEach(t =>
    DATA.decrees[t].forEach(d => { if ((d.minxin || 0) > 0) good.push(d.key); }));
  let months = 0;
  while (!s.over && months < 240) {
    if (s.period === 0 && E.canCourt(s)) {
      E.holdCourt(s);
      good.forEach(k => E.decree(s, k));
      E.endCourt(s);
    }
    E.actions.rest(s);
    toNight(s);
    E.sleep(s);
    settle(s);
    months++;
  }
  return { s, months };
}

console.log('== 治世模拟 ==');
const r = reignRun();
check(!r.s.over || r.months >= 60, '治世剧本可长年维系（' + r.months + ' 月）');
check(r.s.minxin >= 60, '勤政安民可使民心 ≥ 60（现 ' + Math.round(r.s.minxin) + '）');
console.log('  民心 ' + Math.round(r.s.minxin) + ' | 皇威 ' + Math.round(r.s.huangwei) +
  ' | 府库 ' + Math.round(r.s.treasury));

console.log('== 存档 ==');
const snapshot = JSON.parse(JSON.stringify(d.s));
check(snapshot.ver === E.SAVE_VERSION && snapshot.harem.length === d.s.harem.length, '状态可序列化/恢复');
check(typeof E.scoreOf === 'function' && Number.isFinite(E.scoreOf(d.s)), '史官评骘评分可派生且数值有限');
check(E.armyPower(d.s) >= 0 && E.avgQinglian(d.s) >= 0, '派生数值有效');

console.log('== 扩展系统总线 ==');
const sysIds = ['cards', 'exams', 'warfare', 'diplomacy', 'factions', 'children', 'treasury', 'goals', 'events'];
check(E.SYSTEMS.length === sysIds.length, '注册表含 ' + sysIds.length + ' 个玩法系统');
check(sysIds.every(id => {
  const m = E.findSystem(id);
  return m && m.meta.id === id && ['init', 'tick', 'panel', 'handle'].every(k => typeof m[k] === 'function');
}), '每个系统实现 meta/init/tick/panel/handle 契约');
const s0 = E.newGame();
check(sysIds.every(id => !!s0.sys[id]), '开局为全部系统初始化自有状态');
check(sysIds.every(id => {
  const h = E.findSystem(id).panel(s0);
  return typeof h === 'string' && h.length > 20 && h.indexOf('data-sys="' + id + '|') >= 0;
}), '每个系统面板可渲染且带自身按钮');
check(E.runSystem(s0, 'bogus|nope|1').ok === false, '未知系统指令被安全拒绝');

/* 旧存档兼容：抹掉 sys 后各模块应自行补齐，且长周期不越界 */
const legacy = E.newGame();
delete legacy.sys;
let compatible = true;
try { sysIds.forEach(id => E.findSystem(id).panel(legacy)); }
catch (e) { compatible = false; console.error('  兼容异常: ' + e.message); }
check(compatible && sysIds.every(id => !!legacy.sys[id]), '旧档缺 sys 时自动补齐');

const s1 = E.newGame();
const topKeys = Object.keys(s1).sort().join(',');
const postKeys = Object.keys(s1.officials).join(',');
let safe = true;
try {
  for (let i = 0; i < 48 && !s1.over; i++) {
    sysIds.forEach(id => {
      const html = E.findSystem(id).panel(s1);
      const hit = (html.match(/data-sys="[^"]+"/) || [])[0];
      if (hit) E.runSystem(s1, hit.slice(10, -1));
    });
    settle(s1);
    toNight(s1);
    E.sleep(s1);
  }
} catch (e) { safe = false; console.error('  长周期异常: ' + e.stack); }
check(safe, '48 月内 9 系统面板+动作+月结无异常');
check(Object.keys(s1).sort().join(',') === topKeys, '顶层状态键未被系统污染');
check(Object.keys(s1.officials).join(',') === postKeys, '职位键集合未被系统改写');
check(s1.idle.length <= 24 && s1.treasury >= 0 && s1.log.length <= 240, '长周期状态边界保持');
check(JSON.parse(JSON.stringify(s1)).sys.exams !== undefined, '系统状态可序列化进存档');

console.log(failures === 0 ? '\n全部通过 ✓' : '\n有 ' + failures + ' 项失败 ✗');
process.exit(failures === 0 ? 0 : 1);
