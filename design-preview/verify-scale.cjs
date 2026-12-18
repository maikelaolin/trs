require('../scripts/local-env.cjs');
/* 屏幕适配验收：1440 基准不动、≥1600 字号放大一档、触屏命中区放大、提示不被弹窗盖住 */
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const bad = m => { fails++; console.log('  ✗ ' + m); };
const ok = m => console.log('  ✓ ' + m);

(async () => {
  const list = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const page = list.find(x => x.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onclose = () => { console.log('CDP 连接已关闭'); process.exit(1); };
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const js = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result && r.result.result ? r.result.result.value : null;
  };
  const setView = async (w, h, mobile) => {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: !!mobile });
    await send('Emulation.setTouchEmulationEnabled', { enabled: !!mobile, maxTouchPoints: mobile ? 5 : 1 });
    await sleep(360);
  };

  await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1600);
  await js(`document.querySelector('#startup [data-start="continue"]')?.click()`);
  await sleep(500);
  await js(`document.querySelector('[data-edict="close"]')?.click()`);
  await sleep(300);
  /* 进朝堂，才有诏令卡可量 */
  await js(`document.querySelector('[data-act="holdCourt"]')?.click()`);
  await sleep(400);

  for (const [w, h, mobile, want] of [[1440, 900, false, 13.5], [1920, 1080, false, 14.5], [2560, 1440, false, 14.5]]) {
    await setView(w, h, mobile);
    const fs = await js(`getComputedStyle(document.documentElement).getPropertyValue('--fs-body').trim()`);
    const sw = await js(`document.documentElement.scrollWidth`);
    console.log(`== ${w}×${h}`);
    parseFloat(fs) === want ? ok(`正文 ${fs}（期望 ${want}px）`) : bad(`正文 ${fs}，期望 ${want}px`);
    sw <= w ? ok(`无横向溢出（scrollWidth ${sw}）`) : bad(`横向溢出 ${sw} > ${w}`);
  }

  console.log('== 390×844 触屏');
  await setView(390, 844, true);
  const m1 = await js(`(()=>{const b=document.querySelector('#topbtns .btn');const r=b.getBoundingClientRect();return Math.round(r.width)+'x'+Math.round(r.height);})()`);
  const h1 = Number(String(m1).split('x')[1]);
  h1 >= 40 ? ok(`顶栏签条命中 ${m1}`) : bad(`顶栏签条仅 ${m1}`);
  const h2 = await js(`(()=>{const b=document.querySelector('.decree-card');if(!b)return 0;return Math.round(b.getBoundingClientRect().height);})()`);
  h2 >= 44 ? ok(`诏令卡命中高度 ${h2}px`) : bad(`诏令卡仅 ${h2}px`);
  const sw2 = await js(`document.documentElement.scrollWidth`);
  sw2 <= 390 ? ok(`无横向溢出（${sw2}）`) : bad(`横向溢出 ${sw2}`);
  const top = await js(`(()=>{const r=document.querySelector('#topbtns .btn').getBoundingClientRect();return Math.round(r.width)+'x'+Math.round(r.height);})()`);
  console.log('    顶栏签条 ' + top);

  console.log('== 层级');
  const z = await js(`(()=>{const t=getComputedStyle(document.querySelector('#toast')).zIndex;const m=getComputedStyle(document.querySelector('#modal')).zIndex;return t+'/'+m;})()`);
  const [tz, mz] = String(z).split('/').map(Number);
  tz > mz ? ok(`提示 ${tz} 压在弹窗 ${mz} 之上`) : bad(`提示 ${tz} 被弹窗 ${mz} 盖住`);

  console.log('');
  console.log(fails ? `FAIL=${fails}` : 'PASS 全部通过');
  ws.close();
  process.exit(fails ? 1 : 0);
})();
