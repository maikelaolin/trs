/* 截「存档面板」实景：先造出「自动档 + 三个手动档（含终局档）」再开面板。
 * 用法：node design-preview/shot-slots.cjs [前缀=slots]
 */
require('../scripts/local-env.cjs');
const fs = require('fs');
const path = require('path');

const PREFIX = process.argv[2] || 'slots';
const BASE = 'http://127.0.0.1:5173/yujilu/';
const CDP = 'http://127.0.0.1:9223/json/list';
const SHOTS = path.join(__dirname, 'shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const list = await (await fetch(CDP)).json();
  const page = list.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const js = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
    return r.result.result.value;
  };
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 86 });
    fs.writeFileSync(path.join(SHOTS, name + '.jpg'), Buffer.from(r.result.data, 'base64'));
    console.log('  ' + name + '.jpg');
  };

  await send('Page.enable');

  /* 没有存档时先走一遍登基流程，否则下面没东西可复制 */
  const ensureGame = async () => {
    if (await js(`!!localStorage.getItem('yujilu.save.s1')`)) return;
    await js(`document.querySelector('#startup [data-start="new"]')?.click()`); await sleep(200);
    await js(`document.querySelector('#startup [data-start="diff:normal"]')?.click()`); await sleep(150);
    await js(`document.querySelector('#startup [data-start="toTemper"]')?.click()`); await sleep(200);
    for (let i = 0; i < 3; i++) {
      const k = await js(`(document.querySelector('#startup [data-start^="answer:"]') || { dataset: {} }).dataset.start || ''`);
      if (!k) break;
      await js(`document.querySelector('#startup [data-start="${k}"]')?.click()`); await sleep(180);
    }
    await js(`document.querySelector('#startup [data-start="begin"]')?.click()`); await sleep(500);
    await js(`document.querySelector('[data-edict="close"]')?.click()`); await sleep(200);
    await js(`document.querySelector('[data-act="holdCourt"]')?.click()`); await sleep(300);
    await js(`document.querySelector('[data-act="endCourt"]')?.click()`); await sleep(300);
  };

  for (const [w, h, tag] of [[1440, 900, '1440'], [390, 844, '390']]) {
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 700 });
    await send('Emulation.setTouchEmulationEnabled', { enabled: w < 700, maxTouchPoints: w < 700 ? 5 : 1 });
    await send('Page.navigate', { url: BASE });
    await sleep(1200);
    await ensureGame();
    /* 用现存的存档一复制出几档不同年份 / 终局的档，省得一路点过去 */
    await js(`(() => {
      const raw = localStorage.getItem('yujilu.save.s1');
      if (!raw) return;
      const a = JSON.parse(raw);
      localStorage.setItem('yujilu.save.s0', raw);
      const b = JSON.parse(raw); b.year = 4; b.month = 9; b.treasury = 2600; b.savedAt = Date.now() - 86400000 * 3;
      localStorage.setItem('yujilu.save.s2', JSON.stringify(b));
      const c = JSON.parse(raw); c.year = 6; c.month = 2; c.treasury = 980; c.savedAt = Date.now() - 86400000 * 11;
      c.over = { title: '守成之主', score: 96, reason: '春秋已尽。', desc: '在位 26 载。' };
      localStorage.setItem('yujilu.save.s3', JSON.stringify(c));
      const m = JSON.parse(localStorage.getItem('yujilu.save.meta') || '{}');
      m.active = 1; m.adopted = true;
      localStorage.setItem('yujilu.save.meta', JSON.stringify(m));
    })()`);
    await send('Page.reload');
    await sleep(1200);
    await js(`document.querySelector('#startup [data-start="continue"]')?.click()`);
    await sleep(400);
    await js(`document.querySelector('[data-edict="close"]')?.click()`);
    await sleep(200);
    await js(`document.querySelector('[data-cmd="save"]')?.click()`);
    await sleep(400);
    await shot(PREFIX + '-' + tag);
    /* 二次确认态也截一张，看红线框与按钮换位是否正常 */
    if (tag === '1440') {
      await js(`document.querySelector('[data-slotsave="2"]')?.click()`);
      await sleep(300);
      await shot(PREFIX + '-confirm-' + tag);
    }
  }

  await js(`localStorage.clear()`);
  ws.close();
})().catch(e => { console.error(e); process.exit(1); });
