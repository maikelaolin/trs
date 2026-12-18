/* 存档端到端：真实浏览器里跑「存 → 刷新 → 续玩」「多档互不覆盖」「坏档提示 + 隔离」「备份回退」。
 * 用法：先构建并起服务（5173），Chrome 开 9223，然后 node design-preview/verify-save.cjs
 */
require('../scripts/local-env.cjs');

const BASE = 'http://127.0.0.1:5173/yujilu/';
const CDP = 'http://127.0.0.1:9223/json/list';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const K = id => 'yujilu.save.s' + id;
const BAD = 'yujilu.save.bad';

let fails = 0;
const check = (cond, label, extra) => {
  if (cond) console.log('  ✓ ' + label);
  else { fails++; console.error('  ✗ ' + label + (extra ? '  → ' + extra : '')); }
};

(async () => {
  const list = await (await fetch(CDP)).json();
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const js = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' :: ' + expr);
    return r.result.result.value;
  };
  const reload = async () => { await send('Page.reload'); await sleep(1100); };
  const click = async sel => js(`(() => {
    const b = document.querySelector(${JSON.stringify(sel)});
    if (b) b.click();
    return !!b;
  })()`);

  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: BASE });
  await sleep(1200);

  /* ---------- 1. 空存储启动 ---------- */
  console.log('== 空存储启动 ==');
  await js(`localStorage.clear()`);
  await reload();
  const fresh = await js(`({
    booted: !!document.querySelector('#startup [data-start="new"]'),
    warn: !!document.querySelector('[data-testid="save-warn"]')
  })`);
  check(fresh.booted === true, '空存储时正常进入登基流程');
  check(fresh.warn === false, '空存储时不显示存档提醒');

  /* ---------- 2. 存 → 刷新 → 续玩 ---------- */
  console.log('== 存 → 刷新 → 续玩 ==');
  await click('#startup [data-start="new"]');
  await sleep(200);
  await click('#startup [data-start="diff:normal"]');
  await sleep(150);
  await click('#startup [data-start="toTemper"]');
  await sleep(200);
  for (let i = 0; i < 3; i++) {
    const k = await js(`(document.querySelector('#startup [data-start^="answer:"]') || { dataset: {} }).dataset.start || ''`);
    if (!k) break;
    await click(`#startup [data-start="${k}"]`);
    await sleep(180);
  }
  await click('#startup [data-start="begin"]');
  await sleep(500);
  await click('[data-edict="close"]');
  await sleep(200);
  await click('[data-act="holdCourt"]');
  await sleep(400);
  await click('[data-act="endCourt"]');
  await sleep(400);

  const before = await js(`({ clock: document.querySelector('#clock').innerHTML,
                              vitals: document.querySelector('#vitals').innerHTML,
                              s1: !!localStorage.getItem('${K(1)}'),
                              s0: !!localStorage.getItem('${K(0)}') })`);
  check(before.s1 === true, '动作之后当前档已落档');
  check(before.s0 === true, '开局即建立自动档');

  await reload();
  check(await js(`!!document.querySelector('#startup [data-start="continue"]')`) === true,
    '有可读档时启动页给出「继续游戏」');
  await click('#startup [data-start="continue"]');
  await sleep(500);
  await click('[data-edict="close"]');
  await sleep(250);
  const after = await js(`({ clock: document.querySelector('#clock').innerHTML,
                             vitals: document.querySelector('#vitals').innerHTML })`);
  check(after.clock === before.clock, '续玩后年号/年月与退出前完全一致');
  check(after.vitals === before.vitals, '续玩后国库与各项指标一致');

  /* ---------- 3. 多档：存入、读取、互不覆盖 ---------- */
  console.log('== 多档 ==');
  await click('[data-cmd="save"]');
  await sleep(300);
  const panel = await js(`({
    rows: document.querySelectorAll('[data-testid="slot-list"] [data-slotrow]').length,
    auto: !!document.querySelector('[data-slotrow="0"]'),
    txt: (document.querySelector('[data-testid="slot-list"]') || {}).textContent || ''
  })`);
  check(panel.rows === 4 && panel.auto, '存档面板列出自动档 + 三档', String(panel.rows));
  check(/自动存档/.test(panel.txt) && /存档一/.test(panel.txt), '面板带档位名与摘要');

  await click('[data-slotsave="2"]');
  await sleep(300);
  const s2 = await js(`localStorage.getItem('${K(2)}')`);
  check(!!s2, '存入存档二成功');
  check(/已存入存档二/.test(await js(`document.querySelector('#toast').textContent`)), '存入后给出明确回执');

  /* 覆盖要二次确认：第一下只翻成「确认覆盖」 */
  await click('[data-slotsave="2"]');
  await sleep(250);
  check(/确认覆盖/.test(await js(`document.querySelector('#modal').innerHTML`)), '覆盖已有档需要二次确认');
  await click('[data-slotcancel="2"]');
  await sleep(250);
  check(!/确认覆盖/.test(await js(`document.querySelector('#modal').innerHTML`)), '取消后不落档');

  /* 造出「存档二比存档一更新」的局面，验证启动页会挑最新那档 */
  await js(`(() => {
    const s = JSON.parse(localStorage.getItem('${K(2)}'));
    s.year = 7; s.month = 3; s.treasury = 4321;
    s.savedAt = Date.now() + 60000;
    localStorage.setItem('${K(2)}', JSON.stringify(s));
  })()`);
  await reload();
  await click('#startup [data-start="continue"]');
  await sleep(500);
  await click('[data-edict="close"]');
  await sleep(250);
  const picked = await js(`({ clock: document.querySelector('#clock').textContent,
                             vit: document.querySelector('#vitals').textContent,
                             act: JSON.parse(localStorage.getItem('yujilu.save.meta') || '{}').active })`);
  check(/7/.test(picked.clock), '「继续游戏」挑的是最近落档的那一档（第 7 年）', picked.clock.slice(0, 40));
  check(picked.act === 2, '读档后当前档切到存档二', String(picked.act));

  /* 删档：两次点击才真的删 */
  await click('[data-cmd="save"]');
  await sleep(300);
  await click('[data-slotdel="2"]');
  await sleep(250);
  check(/确实删除/.test(await js(`document.querySelector('#modal').innerHTML`)), '删档需要二次确认');
  await click('[data-slotdel="2"]');
  await sleep(300);
  check(await js(`localStorage.getItem('${K(2)}') === null`), '确认后存档二被清空');
  check(await js(`!!localStorage.getItem('${K(1)}')`), '删档不影响存档一');
  await js(`document.querySelector('[data-testid="modal-box"] .actions .btn')?.click()`);
  await sleep(200);

  /* ---------- 4. 主槽坏了 → 提示 + 隔离 ---------- */
  console.log('== 主槽损坏 ==');
  const goodSave = await js(`localStorage.getItem('${K(1)}')`);
  await js(`localStorage.removeItem('${K(1)}.bak'); localStorage.setItem('${K(1)}', '{"ver":2,"officials')`);
  await reload();
  const broke = await js(`({
    warn: (document.querySelector('[data-testid="save-warn"]') || {}).textContent || '',
    cont: !!document.querySelector('#startup [data-start="continue"]'),
    bad: localStorage.getItem('${BAD}') || '',
    main: (localStorage.getItem('${K(1)}') || '').slice(0, 20)
  })`);
  check(/存档/.test(broke.warn), '启动页给出存档提醒', broke.warn);
  check(broke.cont === false, '坏档不显示「继续游戏」');
  check(broke.bad === '{"ver":2,"officials', '坏档原文留在 .bad 里', broke.bad);
  check(broke.main === '{"ver":2,"officials', '坏档不被静默覆写，等玩家自己决定', broke.main);

  /* ---------- 5. 更高版本 → 明确拒读 ---------- */
  console.log('== 版本闸门 ==');
  await js(`(() => {
    const s = JSON.parse(${JSON.stringify(goodSave)});
    s.ver = 99;
    localStorage.setItem('${K(1)}', JSON.stringify(s));
  })()`);
  await reload();
  const newer = await js(`({
    warn: (document.querySelector('[data-testid="save-warn"]') || {}).textContent || '',
    cont: !!document.querySelector('#startup [data-start="continue"]')
  })`);
  check(/99/.test(newer.warn) && /版本/.test(newer.warn), '拒读信息写明版本号', newer.warn);
  check(newer.cont === false, '更高版本的档不会被半载入');

  /* ---------- 6. 有备份 → 自动恢复 ---------- */
  console.log('== 备份回退 ==');
  await js(`(() => {
    const s = JSON.parse(${JSON.stringify(goodSave)});
    s.year = 5; s.month = 6;
    localStorage.setItem('${K(1)}.bak', JSON.stringify(s));
    localStorage.setItem('${K(1)}', '{"ver":2,"half');
  })()`);
  await reload();
  const rec = await js(`({
    warn: (document.querySelector('[data-testid="save-warn"]') || {}).textContent || '',
    cont: !!document.querySelector('#startup [data-start="continue"]')
  })`);
  check(/备份/.test(rec.warn), '提示已从该档备份恢复', rec.warn);
  check(rec.cont === true, '恢复出来的档可以直接续玩');
  await click('#startup [data-start="continue"]');
  await sleep(500);
  const recView = await js(`({
    clock: document.querySelector('#clock').innerHTML.replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ').trim(),
    year: (JSON.parse(localStorage.getItem('${K(1)}') || '{}') || {}).year
  })`);
  check(recView.year === 5, '恢复后的档已写回原槽（第 5 年）', String(recView.year));
  check(/5/.test(recView.clock), '界面上显示的是备份那一档的年月', recView.clock.slice(0, 48));

  /* 收尾：清干净，别把测试档留在浏览器里 */
  await js(`localStorage.clear()`);

  console.log(fails === 0 ? '\n存档端到端全部通过 ✓' : '\n存档端到端失败 ' + fails + ' 项 ✗');
  ws.close();
  process.exit(fails === 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
