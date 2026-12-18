require('../scripts/local-env.cjs');
/* v3 初代风格验收：三档视口 + 宣政殿/朝堂/皇宫全景截图与溢出检查 */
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
  const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(BASE + name, Buffer.from(r.result.data, 'base64'));
  };
  const info = `JSON.stringify({
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    imgs: [...document.images].map(i => ({ src: i.getAttribute('src'), ok: i.complete && i.naturalWidth > 0 })),
    hotspots: document.querySelectorAll('.palace-hotspots .place').length,
    vitalCols: getComputedStyle(document.querySelector('#vitals')).gridTemplateColumns,
    heading: (document.querySelector('#panel h2') || {}).textContent || (document.querySelector('.stage-title') || {}).textContent
  })`;

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(2200);
  console.log('1440 初始 -> ' + await evaluate(info));
  await shot('v3-1440-court-intro.png');

  await evaluate(`document.querySelector('[data-act="holdCourt"]').click()`);
  await sleep(1200);
  console.log('1440 朝堂 -> ' + await evaluate(info));
  await shot('v3-1440-court.png');

  await evaluate(`document.querySelector('[data-act="endCourt"]').click()`);
  await sleep(1200);
  console.log('1440 皇宫 -> ' + await evaluate(info));
  await shot('v3-1440-palace.png');

  for (const [w, h] of [[768, 900], [390, 844]]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
    await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
    await sleep(1800);
    await evaluate(`document.querySelector('[data-act="skipCourt"]').click()`);
    await sleep(900);
    console.log(w + ' 皇宫 -> ' + await evaluate(info));
    await shot('v3-' + w + '-palace.png');
  }
  /* 地点页：确认 SVG 回退在新配色下不割裂 */
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1800);
  await evaluate(`document.querySelector('[data-act="skipCourt"]').click()`);
  await sleep(700);
  await evaluate(`document.querySelector('[data-goto="study"]').click()`);
  await sleep(900);
  console.log('1440 藏书阁 -> ' + await evaluate(info));
  await shot('v3-1440-place.png');
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
