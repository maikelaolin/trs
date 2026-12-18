require('../scripts/local-env.cjs');
/* 验收：全套画廊截图 + 游戏内宣政殿/地点场景真实显示截图 + 图片加载检查 */
const fs = require('fs');
const BASE = 'E:/codex/chuanqi/huangdi/design-preview/';
const PORT = 9223;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  let targets;
  for (let i = 0; i < 30; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); break; }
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
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    fs.writeFileSync(BASE + name, Buffer.from(r.result.data, 'base64'));
  };

  await send('Page.enable');
  await send('Runtime.enable');

  /* 1. 画廊 */
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/design-preview/gallery.html' });
  await sleep(2500);
  const g = await send('Runtime.evaluate', { expression: `JSON.stringify({
    count: document.images.length,
    broken: [...document.images].filter(i => !i.complete || i.naturalWidth === 0).map(i => i.src)
  })`, returnByValue: true });
  console.log('gallery -> ' + g.result.result.value);
  await shot('all-scenes-gallery.png');

  /* 2. 游戏内：上朝 -> 宣政殿 */
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(2000);
  const click = await send('Runtime.evaluate', { expression: `(() => {
    const b = document.querySelector('[data-act="holdCourt"]');
    if (b) { b.click(); return 'clicked'; } return 'no button';
  })()`, returnByValue: true });
  console.log('holdCourt -> ' + click.result.result.value);
  await sleep(1200);
  const c = await send('Runtime.evaluate', { expression: `JSON.stringify({
    imgs: [...document.images].map(i => ({ src:i.getAttribute('src'), ok:i.complete && i.naturalWidth>0 })),
    sceneFrames: [...document.querySelectorAll('.scene-frame')].map(f => f.dataset.scene || '(map)'),
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth
  })`, returnByValue: true });
  console.log('court -> ' + c.result.result.value);
  await shot('ingame-court.png');

  /* 3. 游戏内：后宫 */
  await send('Runtime.evaluate', { expression: `(() => {
    const b = [...document.querySelectorAll('[data-goto]')].find(x => x.dataset.goto === 'harem');
    if (b) { b.click(); return 'clicked'; }
    const t = document.querySelector('[data-act="closePlace"]'); if (t) t.click();
    return 'no harem shortcut';
  })()`, returnByValue: true });
  await sleep(1200);
  const h = await send('Runtime.evaluate', { expression: `JSON.stringify({
    imgs: [...document.images].map(i => ({ src:i.getAttribute('src'), ok:i.complete && i.naturalWidth>0 })),
    heading: (document.querySelector('#panel h2')||{}).textContent
  })`, returnByValue: true });
  console.log('harem -> ' + h.result.result.value);
  await shot('ingame-harem.png');

  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
