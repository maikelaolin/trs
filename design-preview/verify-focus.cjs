require('../scripts/local-env.cjs');
/* 键盘可达性验收：浮层栈的 inert 隔离 + 焦点进出。
 * 判据来自 game-ui-ux：打开即聚焦、Tab 不出浮层、关闭归还焦点。 */
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const bad = msg => { fails++; console.log('  ✗ ' + msg); };
const ok = msg => console.log('  ✓ ' + msg);

(async () => {
  const list = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const page = list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onclose = () => { console.log('CDP 连接已关闭'); process.exit(1); };
  let id = 0; const pend = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(r => {
    const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params }));
  });
  const evalJS = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result && r.result.result ? r.result.result.value : null;
  };
  const click = sel => evalJS(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return 'MISSING';if(e.focus)e.focus();e.click();return 'ok';})()`);
  const pressTab = async (n = 1) => {
    for (let i = 0; i < n; i++) {
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
      await sleep(16);
    }
  };
  const pressEsc = async () => {
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
    await sleep(60);
  };
  /* 焦点落在哪：返回 "所在容器#id|标签" */
  const focusInfo = () => evalJS(`(()=>{
    const a = document.activeElement;
    if (!a || a === document.body) return 'BODY';
    let host = a.closest('#startup,#edict,#modal,#app,#panel');
    return (host ? '#'+host.id : '#none') + '|' + (a.tagName||'').toLowerCase() +
           (a.id ? '#'+a.id : '') + (a.dataset && a.dataset.start ? '[start='+a.dataset.start+']' : '') +
           (a.dataset && a.dataset.cmd ? '[cmd='+a.dataset.cmd+']' : '');
  })()`);
  const inertOf = sel => evalJS(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});return e?e.hasAttribute('inert'):'MISSING';})()`);

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1800);

  console.log('== 启动屏');
  (await inertOf('#app')) === true ? ok('#app 已 inert，底下界面不可 Tab') : bad('#app 未 inert');
  (await focusInfo()).startsWith('#startup') ? ok('焦点已在启动屏内 ' + (await focusInfo())) : bad('焦点没进启动屏：' + (await focusInfo()));

  console.log('== 逐步推进（每步重绘都要重新聚焦）');
  await click('[data-start="new"]'); await sleep(120);
  const f1 = await focusInfo();
  f1 === '#startup|input#eraInput' ? ok('第一步焦点落在年号输入框') : bad('第一步焦点异常：' + f1);
  await click('[data-start^="diff:"]'); await sleep(80);
  await click('[data-start="toTemper"]'); await sleep(120);
  const f2 = await focusInfo();
  f2.startsWith('#startup|button') ? ok('性格题焦点落在首个选项 ' + f2.replace('#startup|', '')) : bad('性格题焦点异常：' + f2);
  for (let i = 0; i < 3; i++) { await click('[data-start^="answer:"]'); await sleep(80); }
  await click('[data-start="begin"]'); await sleep(300);

  console.log('== 奏报浮层（开局即弹）');
  (await inertOf('#edict')) === false ? ok('#edict 为栈顶') : bad('#edict 竟然 inert');
  (await inertOf('#app')) === true ? ok('#app 仍被隔离') : bad('#app 未隔离');
  (await focusInfo()).startsWith('#edict|') ? ok('焦点落在奏报内 ' + (await focusInfo())) : bad('奏报未聚焦：' + (await focusInfo()));
  await pressTab(3);
  /* 奏报里只有一个按钮，按到尽头浏览器会把焦点交给地址栏（BODY），这是正常终点 */
  const fe = await focusInfo();
  (fe.startsWith('#edict|') || fe === 'BODY') ? ok('Tab 未漏到底下界面（' + fe + '）') : bad('Tab 逃出奏报：' + fe);
  await pressEsc();
  (await inertOf('#app')) === false ? ok('奏报关闭后 #app 解除 inert') : bad('#app 仍 inert');

  console.log('== 万象弹窗');
  await click('[data-cmd="systems"]'); await sleep(260);
  (await inertOf('#app')) === true ? ok('#app 被隔离') : bad('#app 未隔离');
  const fm = await focusInfo();
  fm.startsWith('#modal|') ? ok('焦点落在弹窗内 ' + fm) : bad('弹窗未聚焦：' + fm);
  /* Tab 究竟有没有漏到弹窗背后：落进 #app/#panel=漏；
   * BODY 是浏览器把焦点交给了地址栏，属正常（网页无权阻止） */
  let behind = 0, chrome = 0, hops = 0;
  for (let i = 0; i < 30; i++) {
    await pressTab(1);
    const f = await focusInfo();
    hops++;
    if (f === 'BODY') chrome++;
    else if (!f.startsWith('#modal|')) behind++;
  }
  behind === 0 ? ok(`连按 ${hops} 次 Tab 都没落进弹窗背后的界面`) : bad(`落进背后界面 ${behind} 次`);
  if (chrome) console.log(`    （其中 ${chrome} 次停在浏览器地址栏，网页侧无法拦截，属正常）`);
  await pressEsc(); await sleep(160);
  (await inertOf('#app')) === false ? ok('关闭后解除 inert') : bad('关闭后仍 inert');
  const fb = await focusInfo();
  fb.includes('cmd=systems') ? ok('焦点归还到「万象」按钮') : bad('焦点未归还：' + fb);

  console.log('');
  console.log(fails ? `FAIL=${fails}` : 'PASS 全部通过');
  ws.close();
  process.exit(fails ? 1 : 0);
})();
