require('../scripts/local-env.cjs');
/* 临时验收：确认横幅位图真的加载，并截一张 1440 视口图 */
const fs = require('fs');
const BASE = 'E:/codex/chuanqi/huangdi/design-preview/';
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(2200);

  const expr = `JSON.stringify({
    imgs: [...document.images].map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0, w: i.naturalWidth })),
    bannerHTML: (document.querySelector('#bannerScene') || {}).className,
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth
  })`;
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log('check -> ' + r.result.result.value);
  const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(BASE + 'banner-integrated.png', Buffer.from(shot.result.data, 'base64'));
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
