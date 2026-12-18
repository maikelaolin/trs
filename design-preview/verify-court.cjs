require('../scripts/local-env.cjs');
/* 朝堂官员站班最终验收：1440 / 390 两档截图与结构检查 */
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
  const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(BASE + name, Buffer.from(r.result.data, 'base64'));
  };
  const info = `JSON.stringify({
    tokens: document.querySelectorAll('.officer-token').length,
    audience: ((document.querySelector('.court-audience')||{}).textContent||'').slice(0,60),
    exit: !!document.querySelector('.court-exit'),
    tabs: !!document.querySelector('[data-testid="court-tabs"]'),
    bodyLen: (document.querySelector('#courtBody')||{}).innerHTML.length,
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth
  })`;

  await send('Page.enable');
  await send('Runtime.enable');
  for (const [w, h, name] of [[1440, 900, 'court-final-1440.png'], [390, 844, 'court-final-390.png']]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
    await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
    await sleep(2000);
    await evaluate(`(() => { const b = document.querySelector('[data-start="continue"]'); if (b) b.click(); })()`);
    await sleep(400);
    await evaluate(`(() => { const b = document.querySelector('[data-edict="close"]'); if (b) b.click(); })()`);
    await sleep(300);
    await evaluate(`(() => { const b = document.querySelector('[data-act="holdCourt"]'); if (b) b.click(); })()`);
    await sleep(900);
    console.log(w + ' -> ' + await evaluate(info));
    await shot(name);
  }
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
