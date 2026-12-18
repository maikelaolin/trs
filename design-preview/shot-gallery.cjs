require('../scripts/local-env.cjs');
/* 全套 17 张场景图画廊截图 */
const fs = require('fs');
const OUT = 'E:/codex/chuanqi/huangdi/design-preview/all-scenes-v1.png';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  let targets;
  for (let i = 0; i < 30; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9223/json/list')).json(); break; }
    catch (e) { await sleep(300); }
  }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1400, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/design-preview/gallery-v1.html' });
  await sleep(3000);
  const r = await send('Runtime.evaluate', { expression: `JSON.stringify({
    count: document.images.length,
    broken: [...document.images].filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src)
  })`, returnByValue: true });
  console.log('gallery -> ' + r.result.result.value);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(OUT, Buffer.from(shot.result.data, 'base64'));
  console.log('saved ' + OUT);
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
