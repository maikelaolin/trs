require('../scripts/local-env.cjs');
/* P3 验收：走完整登基流程 + 内侍奏报 + 后宫立绘 + 移动端溢出 */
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
  const click = async sel => evaluate(`(() => { const b = document.querySelector('${sel}'); if (b) { b.click(); return 'ok'; } return 'missing'; })()`);

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(2200);
  console.log('startup -> ' + await evaluate(`JSON.stringify({
    visible: !document.querySelector('#startup').classList.contains('hidden'),
    box: !!document.querySelector('.start-box'),
    edictHidden: document.querySelector('#edict').classList.contains('hidden')
  })`));
  await shot('p3-0-startup.png');

  console.log('click new -> ' + await click('[data-start="new"]'));
  await sleep(500);
  await shot('p3-1-newgame.png');
  console.log('click diff:hard -> ' + await click('[data-start="diff:hard"]'));
  await sleep(350);
  console.log('click toTemper -> ' + await click('[data-start="toTemper"]'));
  await sleep(450);
  await shot('p3-2-temper.png');
  for (let i = 0; i < 3; i++) {
    console.log('  answer ' + (i + 1) + ' -> ' + await click('[data-start^="answer:"]'));
    await sleep(350);
  }
  await shot('p3-3-result.png');
  console.log('result -> ' + await evaluate(`document.querySelector('.start-box').textContent.slice(0,80)`));
  console.log('click begin -> ' + await click('[data-start="begin"]'));
  await sleep(1200);
  await shot('p3-4-edict.png');
  console.log('after begin -> ' + await evaluate(`JSON.stringify({
    startupHidden: document.querySelector('#startup').classList.contains('hidden'),
    edictVisible: !document.querySelector('#edict').classList.contains('hidden'),
    heading: (document.querySelector('#panel h2')||{}).textContent
  })`));

  console.log('close edict -> ' + await click('[data-edict="close"]'));
  await sleep(350);
  console.log('skipCourt -> ' + await click('[data-act="skipCourt"]'));
  await sleep(800);
  console.log('goto harem -> ' + await click('[data-goto="harem"]'));
  await sleep(900);
  await shot('p3-5-harem.png');
  console.log('harem -> ' + await evaluate(`JSON.stringify({
    card: !!document.querySelector('.consort-card'),
    img: (document.querySelector('.consort-card img')||{}).getAttribute ? document.querySelector('.consort-card img').getAttribute('src') : '',
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth
  })`));

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1800);
  await shot('p3-390-startup.png');
  console.log('390 startup -> ' + await evaluate(`JSON.stringify({
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    box: !!document.querySelector('.start-box')
  })`));
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
