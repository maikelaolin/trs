require('../scripts/local-env.cjs');
/* 候补官员区验收：卡片数量、可滚动、招贤后增人 */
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
  const ev = async expr => (await send('Runtime.evaluate', { expression: expr, returnByValue: true })).result.result.value;
  const click = async sel => ev(`(() => { const b = document.querySelector('${sel}'); if (b) { b.click(); return 'ok'; } return 'missing'; })()`);
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(BASE + name, Buffer.from(r.result.data, 'base64'));
  };
  const measure = `JSON.stringify({
    cards: document.querySelectorAll('.candidate-card').length,
    hint: (document.querySelector('.candidate-hint')||{}).textContent,
    scroll: (() => { const e = document.querySelector('.candidate-scroll'); return e ? [e.scrollHeight, e.clientHeight, e.scrollHeight > e.clientHeight] : null; })(),
    recruitBtn: !!document.querySelector('[data-act="recruitCandidates"]'),
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth
  })`;

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(900);
  await ev(`(() => { try { localStorage.clear(); } catch(e){} location.reload(); return 1; })()`);
  await sleep(2000);
  await click('[data-start="continue"]');
  await sleep(350);
  await click('[data-edict="close"]');
  await sleep(300);
  await click('[data-act="holdCourt"]');
  await sleep(900);
  console.log('1440 initial -> ' + await ev(measure));
  await ev(`document.querySelector('.candidate-scroll').scrollIntoView({block:'center'})`);
  await sleep(400);
  await shot('candidates-1440.png');

  console.log('recruit -> ' + await click('[data-act="recruitCandidates"]'));
  await sleep(600);
  console.log('1440 after recruit -> ' + await ev(measure));
  await ev(`document.querySelector('.candidate-scroll').scrollIntoView({block:'center'})`);
  await sleep(400);
  await shot('candidates-1440-more.png');

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(900);
  await ev(`(() => { try { localStorage.clear(); } catch(e){} location.reload(); return 1; })()`);
  await sleep(1800);
  await click('[data-start="continue"]');
  await sleep(350);
  await click('[data-edict="close"]');
  await sleep(300);
  await click('[data-act="holdCourt"]');
  await sleep(800);
  console.log('390 -> ' + await ev(measure));
  await ev(`document.querySelector('.candidate-scroll').scrollIntoView({block:'center'})`);
  await sleep(400);
  await shot('candidates-390.png');
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
