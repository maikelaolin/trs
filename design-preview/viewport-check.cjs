require('../scripts/local-env.cjs');
/* 临时验收脚本：用 CDP 强制三档视口，检查横向溢出并截图 */
const fs = require('fs');
const OUT = 'E:/codex/chuanqi/huangdi/design-preview/';

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  let targets;
  for (let i = 0; i < 20; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9222/json/list')).json(); break; }
    catch (e) { await sleep(300); }
  }
  const page = targets.find(t => t.type === 'page');
  if (!page) throw new Error('no page target');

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

  for (const [w, h] of [[1440, 900], [768, 900], [390, 844]]) {
    await send('Emulation.setDeviceMetricsOverride', {
      width: w, height: h, deviceScaleFactor: 1, mobile: w < 700
    });
    await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
    await sleep(1800);
    const expr = `JSON.stringify({
      scrollW: document.documentElement.scrollWidth,
      innerW: innerWidth,
      bodyW: document.body.scrollWidth,
      vitalCols: getComputedStyle(document.querySelector('#vitals')).gridTemplateColumns.split(' ').length,
      btnRights: [...document.querySelectorAll('#topbtns .btn')].map(b => Math.round(b.getBoundingClientRect().right)),
      imgReqs: [...document.images].map(i => i.getAttribute('src')),
      panelTxt: (document.querySelector('#panel h2') || {}).textContent
    })`;
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    console.log(w + 'px -> ' + r.result.result.value);
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(OUT + 'viewport-' + w + '.png', Buffer.from(shot.result.data, 'base64'));
  }
  ws.close();
}

main().catch(e => { console.error(e); process.exit(1); });
