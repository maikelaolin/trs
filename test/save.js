/* 御极录 · 存档层测试（本仓库原创）
 * 用内存版 localStorage 驱动真实的 save.js / engine.js，覆盖：
 * 多槽隔离、备份回退、版本闸门、旧档迁移与收编、坏档隔离、配额失败、读档后 id 不撞号。
 */

/* ---------- 内存版 localStorage ---------- */
function makeStore(limit) {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) {
      v = String(v);
      if (limit) {
        let used = 0;
        map.forEach((vv, kk) => { if (kk !== k) used += kk.length + vv.length; });
        if (used + k.length + v.length > limit) {
          const e = new Error('The quota has been exceeded.');
          e.name = 'QuotaExceededError';
          e.code = 22;
          throw e;
        }
      }
      map.set(k, v);
    },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); }
  };
}

const store = makeStore();
globalThis.localStorage = store;

const S = await import('../src/save.js');
const { Engine: E } = await import('../src/engine.js');

let failures = 0;
function check(cond, label) {
  if (!cond) { failures++; console.error('  ✗ ' + label); }
  else console.log('  ✓ ' + label);
}
const clone = o => JSON.parse(JSON.stringify(o));
const slot1 = S.slotKey(1);

/* ---------- 空槽与往返 ---------- */
console.log('== 存档往返 ==');
check(S.loadState().status === 'empty', '空槽报告 empty，不当成损坏');

const game = E.newGame();                 // newGame 内部已落档（当前档 + 自动档）
const round = S.loadState(1);
check(round.status === 'ok', '写入后能读回来');
check(round.state.ver === S.SAVE_VERSION, '读回的档带当前版本号 v' + S.SAVE_VERSION);
check(Object.keys(round.state.officials).length === Object.keys(game.officials).length,
  '百官表完整往返');
check(round.state.harem.length === game.harem.length && round.state.treasury === game.treasury,
  '关键数值往返一致');
check(round.state.log.length === game.log.length, '纪事列表往返一致');
check(round.state.savedAt > 0, '落档时间随存档写入');

/* 规范化不能削掉玩家真实能练到的数值：属性上限 1000、皇威 999 */
const high = clone(game);
high.attrs.wenxue = 780; high.attrs.tineng = 640; high.huangwei = 320;
S.saveState(high, { slot: 1, force: true });
const highBack = S.loadState(1).state;
check(highBack.attrs.wenxue === 780 && highBack.attrs.tineng === 640, '高属性值不被读档夹小');
check(highBack.huangwei === 320, '三位数皇威不被读档夹小');

/* ---------- 多槽 ---------- */
console.log('== 多槽 ==');
const a = clone(game); a.treasury = 111; a.year = 2;
const b = clone(game); b.treasury = 222; b.year = 3;
const c = clone(game); c.treasury = 333; c.year = 4;
const tick = () => new Promise(r => setTimeout(r, 8));   // savedAt 精确到毫秒，得错开
S.saveState(a, { slot: 1, force: true });
await tick();
S.saveState(b, { slot: 2, force: true });
await tick();
S.saveState(c, { slot: 3, force: true });
check(S.loadState(1).state.treasury === 111, '存档一独立');
check(S.loadState(2).state.treasury === 222, '存档二独立');
check(S.loadState(3).state.treasury === 333, '存档三独立');

const list = S.listSlots();
check(list.length === 1 + S.SLOT_COUNT, '列档含 1 个自动档 + ' + S.SLOT_COUNT + ' 个手动档');
check(list.filter(x => x.id > 0 && !x.empty).length === 3, '三个手动档都被识别为有档');
check(list.find(x => x.id === 1).name === '存档一', '槽位有可读名字');
const latest = S.latestSlot();
check(latest && latest.id === 3, '最近落档的是存档三（不按槽号排，按时间排）');

/* 自动档：动作不写它，跨月才落一版 */
console.log('== 自动档 ==');
const autoA = store.getItem(S.slotKey(S.AUTO_SLOT));
check(!!autoA, '新局即有一份自动档');
const g2 = E.loadSave(2);                 // 在存档二里做实验，别动存档一
g2.treasury = 999;
E.actions.study(g2);
check(store.getItem(S.slotKey(S.AUTO_SLOT)) === autoA, '普通动作不会覆盖自动档');
E.nextMonth(g2);
check(store.getItem(S.slotKey(S.AUTO_SLOT)) !== autoA, '跨月时自动档落一版');
check(S.loadState(S.AUTO_SLOT).state.year >= 1, '自动档可读');

/* ---------- 当前档与切换 ---------- */
console.log('== 当前档 ==');
S.setActiveSlot(2);
check(S.activeSlot() === 2, '当前档可切换并记住');
const activeSave = clone(game); activeSave.treasury = 444;
S.saveState(activeSave);                  // 不指定槽位 = 写当前档
check(S.loadState(2).state.treasury === 444, '不指定槽位的落档写进当前档');
check(S.loadState(1).state.treasury === 111, '其他档不受影响');
S.setActiveSlot(1);

/* ---------- 删档 ---------- */
console.log('== 删档 ==');
S.deleteSlot(3);
check(S.loadState(3).status === 'empty', '删档后该槽为空');
check(store.getItem(S.slotKey(3) + '.bak') === null, '删档连同该槽备份一起清掉');
check(S.loadState(1).state.treasury === 111 && S.loadState(2).state.treasury === 444, '删档不影响别的档');
check(S.deleteSlot(9) === false, '越界槽号拒绝删除');

/* ---------- 备份与损坏回退 ---------- */
console.log('== 备份槽 ==');
const a2 = clone(game); a2.treasury = 555;
const b2 = clone(game); b2.treasury = 666;
S.saveState(a2, { slot: 1, force: true });
S.saveState(b2, { slot: 1, force: true });   // 这一笔把上一份 a2 抄进备份槽
check(S.loadState(1).state.treasury === 666, '主槽始终是最新一档');
check(store.getItem(slot1 + '.bak') !== null, '备份槽已写入');

store.setItem(slot1, '{"ver":2,"treas');     // 模拟只写了一半的残档
const rec = S.loadState(1);
check(rec.status === 'recovered', '主槽损坏时退回该槽备份而非报新局');
check(rec.state && rec.state.treasury === 555, '备份恢复出上一份可读档');
check(rec.badRaw === '{"ver":2,"treas', '恢复时带回坏档原文，供上层隔离');

/* ---------- 版本闸门 ---------- */
console.log('== 版本 ==');
const bump = clone(a2); bump.ver = S.SAVE_VERSION + 1;
store.setItem(slot1, JSON.stringify(bump));
const newer = S.loadState(1);
check(newer.status === 'newer', '更高版本的档被拒读');
check(newer.state === undefined, '更高版本的档不会半载入');
check(/v\d+/.test(newer.msg), '拒读信息里带出版本号');

/* ---------- 旧档迁移 ---------- */
console.log('== 迁移 ==');
const legacy = clone(a2);
delete legacy.ver; delete legacy.sys; delete legacy.annals; delete legacy.pregnant;
store.setItem(slot1, JSON.stringify(legacy));
const mig = S.loadState(1);
check(mig.status === 'ok', '没有 ver 字段的首版档仍可读');
check(mig.state.ver === S.SAVE_VERSION, '首版档被升到当前版本');
check(mig.state.sys && typeof mig.state.sys === 'object', '迁移补齐 s.sys 容器');
check(Array.isArray(mig.state.annals) && Array.isArray(mig.state.pregnant), '迁移补齐缺失数组');
check(mig.state.treasury === 555, '迁移不改动原有数值');

const v1 = clone(a2); v1.ver = 1; delete v1.sys;
store.setItem(slot1, JSON.stringify(v1));
check(S.loadState(1).state.ver === S.SAVE_VERSION, '显式 v1 档沿迁移链升到 v2');

let gap = false;
try { S.migrate({ ver: 1 }, 3, { 1: d => d }); } catch (e) { gap = /v2→v3/.test(e.message); }
check(gap, '迁移链缺环时明确报错，而不是静默跳版');

/* ---------- 首版单槽收编 ---------- */
console.log('== 收编旧键 ==');
const old = clone(game); old.treasury = 777; old.year = 9;
store.removeItem(S.KEY_META);
store.removeItem(slot1);
store.removeItem(slot1 + '.bak');
store.setItem(S.KEY_LEGACY, JSON.stringify(old));
const adopted = S.adoptLegacy();
check(adopted === 'adopted', '首版单槽被收编为存档一');
check(S.loadState(1).state.treasury === 777 && S.loadState(1).state.year === 9, '收编后内容一字不差');
check(store.getItem(S.KEY_LEGACY) !== null, '旧键保留不删，留一条退路');
check(S.adoptLegacy() === null, '收编只做一次，不会反复覆盖存档一');

/* ---------- 损坏判定 ---------- */
console.log('== 损坏判定 ==');
store.removeItem(slot1 + '.bak');
store.setItem(slot1, 'not json at all');
check(S.loadState(1).status === 'corrupt', '非 JSON 内容判为损坏');
store.setItem(slot1, JSON.stringify({ ver: 2, year: 1, month: 1 }));
check(S.loadState(1).status === 'corrupt', '缺百官表 / 属性的档判为损坏');

/* ---------- 引擎侧：坏档不吞、原文隔离 ---------- */
console.log('== 引擎侧 ==');
store.setItem(slot1, '{"ver":2,"officials"');
check(E.loadSave(1) === null, '坏档读不出时返回 null');
check(E.loadStatus().status === 'corrupt', '读出失败的原因被记录');
check(store.getItem(S.KEY_BAD) === '{"ver":2,"officials"', '坏档原文隔离到 .bad，没被新局盖掉');
check(E.hasSave() === (S.latestSlot(true) !== null), '「继续游戏」只看有没有能读的档');

/* 只剩自动档时也要能接着上次的进度，否则删完手动档就再也进不去 */
const emptyStore = makeStore();
const keepStore = globalThis.localStorage;
globalThis.localStorage = emptyStore;
const lone = clone(game); lone.year = 11;
S.saveState(lone, { slot: S.AUTO_SLOT, force: true });
check(S.latestSlot() === null && S.latestSlot(true) !== null, '只剩自动档时仍能找到「最近一档」');
check(S.listSlots().filter(x => !x.empty).length === 1, '自动档被识别为有档');
globalThis.localStorage = keepStore;

/* ---------- 写入失败 ---------- */
console.log('== 写入失败 ==');
const tiny = makeStore(2000);
tiny.setItem(slot1, '{"old":1}');
globalThis.localStorage = tiny;
const q = S.saveState(game, { slot: 1 });
check(q.ok === false && q.status === 'quota', '配额不足时返回失败，不再假装成功');
check(/存储已满/.test(q.msg || ''), '配额失败给出可读原因');
check(tiny.getItem(slot1) === '{"old":1}', '写失败时旧档原封不动');
check(q.slot === 1, '失败结果带回槽号，方便 UI 指出是哪一档');

globalThis.localStorage = store;
const cyc = {}; cyc.self = cyc;
const sz = S.saveState(cyc, { slot: 1 });
check(sz.ok === false && sz.status === 'serialize', '循环引用返回失败而不是抛给 UI');

const kept = globalThis.localStorage;
delete globalThis.localStorage;
const un = S.saveState(game);
check(un.ok === false && un.status === 'unavailable', '没有 localStorage 时明确报告不可用');
globalThis.localStorage = kept;

/* ---------- 读档后 id 不撞号 ---------- */
console.log('== id 命名空间 ==');
const crafted = clone(E.newGame());
crafted.officials = {
  '丞相': Object.assign({}, crafted.officials['丞相'], { id: 7 }),
  '吏部尚书': Object.assign({}, crafted.officials['吏部尚书'], { id: 2 })
};
crafted.idle = [];
crafted.children = [];
crafted.harem = [Object.assign({}, crafted.harem[0], { id: 1 })];
S.saveState(crafted, { slot: 1, force: true });

/* 必须用新模块实例：uid 是模块级计数器，同实例里早就涨上去了，测不出撞号 */
const fresh = await import('../src/engine.js?reload=1');
const loaded = fresh.Engine.loadSave(1);
loaded.treasury = 500;
fresh.Engine.actions.yipinlou(loaded);
const newId = loaded.idle[loaded.idle.length - 1].id;
check(newId === 8, '读档后新造的人 id 接在 7 之后（现 ' + newId + '），不与百官撞号');

/* ---------- 收尾 ---------- */
console.log(failures === 0 ? '\n存档测试全部通过 ✓' : '\n存档测试失败 ' + failures + ' 项 ✗');
if (failures > 0) process.exit(1);
