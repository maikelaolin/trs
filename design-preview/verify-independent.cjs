require('../scripts/local-env.cjs');
/* 独立实现版最终验收：名称、启动流程、朝堂、疆域图 SVG、移动端 */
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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(900);
  await ev(`(() => { try { localStorage.clear(); } catch(e){} location.reload(); return 'clean'; })()`);
  await sleep(2000);
  console.log('title -> ' + await ev('document.title'));
  console.log('startup -> ' + await ev(`JSON.stringify({
    h2: (document.querySelector('.start-box h2')||{}).textContent,
    portrait: !!document.querySelector('.start-portrait'),
    footer: (document.querySelector('#foot')||{}).textContent.slice(0,40)
  })`));
  await shot('independent-0-startup.png');
  console.log('continue -> ' + await click('[data-start="continue"]'));
  await sleep(400);
  console.log('close edict -> ' + await click('[data-edict="close"]'));
  await sleep(300);
  console.log('holdCourt -> ' + await click('[data-act="holdCourt"]'));
  await sleep(900);
  console.log('court -> ' + await ev(`JSON.stringify({
    tokens: document.querySelectorAll('.officer-token').length,
    avatarSvgs: document.querySelectorAll('.officer-av svg').length,
    audience: ((document.querySelector('.court-audience')||{}).textContent||'').slice(0,50),
    clock: (document.querySelector('#clock')||{}).textContent
  })`));
  await shot('independent-1-court.png');
  console.log('tab bing -> ' + await click('[data-tab="bing"]'));
  await sleep(700);
  console.log('warmap -> ' + await ev(`JSON.stringify({
    svg: !!document.querySelector('[data-testid="warmap"] svg'),
    labels: [...document.querySelectorAll('[data-testid="warmap"] .lbl')].map(t=>t.textContent),
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth
  })`));
  await shot('independent-2-warmap.png');

  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(900);
  await ev(`(() => { try { localStorage.clear(); } catch(e){} location.reload(); return 'clean'; })()`);
  await sleep(1800);
  console.log('390 -> ' + await ev(`JSON.stringify({
    scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
    startup: !!document.querySelector('.start-box')
  })`));
  await shot('independent-390.png');
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
