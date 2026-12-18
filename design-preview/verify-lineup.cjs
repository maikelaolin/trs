require('../scripts/local-env.cjs');
/* 朝堂滚动能力验收：8 员横滑 / 6 项政务纵滚 / 表格纵滚 */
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
    officers: document.querySelectorAll('.officer-token').length,
    lineupScroll: (() => { const e = document.querySelector('.court-lineup'); return e ? [e.scrollWidth, e.clientWidth, e.scrollWidth > e.clientWidth] : null; })(),
    decrees: document.querySelectorAll('.decree-card').length,
    decreeScroll: (() => { const e = document.querySelector('.decree-scroll'); return e ? [e.scrollHeight, e.clientHeight, e.scrollHeight > e.clientHeight] : null; })(),
    tableScroll: (() => { const e = document.querySelector('.table-wrap'); return e ? [e.scrollHeight, e.clientHeight, e.scrollHeight > e.clientHeight] : null; })(),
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
  console.log('1440 court -> ' + await ev(measure));
  await shot('lineup-1440.png');

  /* 点击第 8 员（中央将军），确认御前卡切换 */
  console.log('click general -> ' + await click('.officer-token:nth-child(8)'));
  await sleep(500);
  console.log('audience -> ' + await ev(`(document.querySelector('.court-audience')||{}).textContent`));
  /* 执行一项政务 */
  console.log('click decree -> ' + await click('.decree-card'));
  await sleep(500);
  console.log('after decree -> ' + await ev(`JSON.stringify({
    usedCards: document.querySelectorAll('.decree-card.used').length,
    logHas: (document.querySelector('#log')||{}).textContent.indexOf('允行') >= 0
  })`));
  await shot('lineup-1440-after.png');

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
  console.log('390 court -> ' + await ev(measure));
  await shot('lineup-390.png');
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
