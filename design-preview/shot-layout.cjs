/* 截「一屏格局」三处实景：朝堂整屏 / 部务弹窗 / 万象双栏，另加手机朝堂。
 * 用法：node design-preview/shot-layout.cjs [前缀=layout]
 */
require('../scripts/local-env.cjs');
const fs = require('fs');
const path = require('path');

const PREFIX = process.argv[2] || 'layout';
const BASE = 'http://127.0.0.1:5173/yujilu/';
const CDP = 'http://127.0.0.1:9223/json/list';
const SHOTS = path.join(__dirname, 'shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));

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
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
    const out = path.join(SHOTS, name + '.jpg');
    fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
    console.log('  ' + name + '.jpg');
  };

  await send('Page.enable');

  for (const [w, h, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
    await send('Emulation.setTouchEmulationEnabled', { enabled: w < 700, maxTouchPoints: w < 700 ? 5 : 1 });
    await send('Page.navigate', { url: BASE });
    await sleep(1300);
    await js(`(() => {
      try {
        const k = 'yujilu.save.v1';
        const s = JSON.parse(localStorage.getItem(k) || '{}');
        s.period = 0; s.inCourt = false; s.pending = null;
        if (s.vitals) { s.vitals.tili = Math.max(s.vitals.tili || 0, 80); s.vitals.jiankang = Math.max(s.vitals.jiankang || 0, 80); }
        localStorage.setItem(k, JSON.stringify(s));
      } catch (e) {}
    })()`);
    await send('Page.reload');
    await sleep(1300);
    await js(`document.querySelector('#startup [data-start="continue"]')?.click()`);
    await sleep(350);
    await js(`document.querySelector('[data-edict="close"]')?.click()`);
    await sleep(200);
    /* 待朝页 */
    await shot(PREFIX + '-court-open-' + tag);
    /* 上朝 */
    await js(`document.querySelector('[data-act="holdCourt"]')?.click()`);
    await sleep(600);
    await shot(PREFIX + '-court-' + tag);
    if (tag === '1440') {
      await js(`document.querySelector('[data-act="openDept"][data-dept="li"]')?.click()`);
      await sleep(520);
      await shot(PREFIX + '-dept-1440');
      await js(`document.querySelector('[data-depttab="bing"]')?.click()`);
      await sleep(420);
      await shot(PREFIX + '-dept-bing-1440');
      await js(`document.querySelector('#modal .actions .btn')?.click()`);
      await sleep(280);
      await js(`document.querySelector('[data-cmd="systems"]')?.click()`);
      await sleep(650);
      await shot(PREFIX + '-sys-1440');
      await js(`document.querySelector('.sys-nav-btn[data-systab="treasury"]')?.click()`);
      await sleep(420);
      await shot(PREFIX + '-sys-treasury-1440');
      await js(`document.querySelector('#modal .actions .btn')?.click()`);
      await sleep(200);
    }
  }

  console.log('done');
  ws.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
