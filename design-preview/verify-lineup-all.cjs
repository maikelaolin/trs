require('../scripts/local-env.cjs');
/* 站班「全员铺开」验收：8 员不做横向滚动、全部落在容器视野内、桌面 2 行 / 手机 4 行。
 * 用与 verify-systems.cjs 相同的自适应启动流程，避免启动层步骤变化导致误判。
 */
const fs = require('fs');
const path = require('path');
const SHOTS = path.join(__dirname, 'shots');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const MEASURE = `(()=>{
  const e = document.querySelector('.court-lineup');
  if (!e) return null;
  const cards = Array.prototype.slice.call(e.querySelectorAll('.officer-token'));
  const r = e.getBoundingClientRect();
  const tops = cards.map(c => Math.round(c.getBoundingClientRect().top));
  return {
    count: cards.length,
    scrollW: e.scrollWidth, clientW: e.clientWidth,
    scrollH: e.scrollHeight, clientH: e.clientHeight,
    overflowX: e.scrollWidth > e.clientWidth + 1,
    allVisible: cards.every(c => {
      const b = c.getBoundingClientRect();
      return b.left >= r.left - 1 && b.right <= r.right + 1 &&
             b.top >= r.top - 1 && b.bottom <= r.bottom + 1;
    }),
    rows: Array.from(new Set(tops)).length,
    hint: (document.querySelector('.lineup-hint') || {}).textContent || '',
    pageOverflowX: document.documentElement.scrollWidth > innerWidth + 1
  };
})()`;

async function main() {
  if (!fs.existsSync(SHOTS)) fs.mkdirSync(SHOTS, { recursive: true });
  let targets;
  for (let i = 0; i < 30; i++) {
    try { targets = await (await fetch('http://127.0.0.1:9223/json/list')).json(); break; }
    catch (e) { await sleep(300); }
  }
  if (!targets) throw new Error('CDP 9223 不可用');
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
  const stamp = Date.now();
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const p = path.join(SHOTS, name.replace(/\.png$/, '-' + stamp + '.png'));
    fs.writeFileSync(p, Buffer.from(r.result.data, 'base64'));
    return p;
  };

  async function boot(width, height, mobile) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
    await sleep(900);
    await ev(`(() => { try { localStorage.clear(); } catch(e){} location.reload(); return 1; })()`);
    /* 等 DOM 真正就绪：否则 #startup 尚不存在，会被误判为「启动层已隐藏」 */
    for (let i = 0; i < 40; i++) {
      await sleep(200);
      const ready = await ev(`(() => document.readyState === 'complete' && !!document.querySelector('#startup') && !!document.querySelector('#panel'))()`);
      if (ready) break;
    }
    await sleep(400);
    let steps = 0;
    for (let i = 0; i < 20; i++) {
      const st = await ev(`(() => {
        var s = document.querySelector('#startup');
        return {
          hidden: s ? s.classList.contains('hidden') : true,
          hasNew: !!document.querySelector('[data-start="new"]'),
          hasToTemper: !!document.querySelector('[data-start="toTemper"]'),
          hasAnswer: document.querySelectorAll('[data-start^="answer:"]').length,
          hasBegin: !!document.querySelector('[data-start="begin"]'),
          hasContinue: !!document.querySelector('[data-start="continue"]')
        };
      })()`);
      if (!st || st.hidden) break;
      let r;
      if (st.hasNew) r = 'new';
      else if (st.hasToTemper) r = 'toTemper';
      else if (st.hasAnswer) r = 'answer';
      else if (st.hasBegin) r = 'begin';
      else if (st.hasContinue) r = 'continue';
      else break;
      const sel = r === 'answer' ? '[data-start^="answer:"]' : '[data-start="' + r + '"]';
      await click(sel);
      steps++;
      await sleep(180);
    }
    const edict = await ev(`(()=>{var e=document.querySelector('#edict');return e && !e.classList.contains('hidden');})()`);
    if (edict) { await click('[data-edict="close"]'); await sleep(200); }
    await click('[data-act="holdCourt"]');
    await sleep(700);
    return steps;
  }

  const results = [];
  for (const [w, h, mobile, wantRows, tag] of [
    [1440, 900, false, 2, '1440x900'],
    [768, 1024, false, 2, '768x1024'],
    [390, 844, true, 4, '390x844']
  ]) {
    const steps = await boot(w, h, mobile);
    const m = await ev(MEASURE);
    const pass = !!m && m.count === 8 && !m.overflowX && m.allVisible && !m.pageOverflowX &&
                 m.rows === wantRows && m.hint.indexOf('全员列班') >= 0;
    const p = await shot('lineup-all-' + tag + '.png');
    results.push({ tag, wantRows, steps, pass, m, shot: p });
  }

  console.log('\n=== 站班全员铺开验收 ===');
  for (const r of results) {
    const m = r.m || {};
    console.log(`[${r.pass ? 'PASS' : 'FAIL'}] ${r.tag} 启动步数=${r.steps} 官员=${m.count} 行数=${m.rows}(期望${r.wantRows}) ` +
      `横溢=${m.overflowX} 全员可见=${m.allVisible} 页面横溢=${m.pageOverflowX} ` +
      `容器=${m.scrollW}x${m.scrollH}/${m.clientW}x${m.clientH} 提示="${(m.hint || '').trim()}"`);
    console.log('  截图: ' + r.shot);
  }
  const failed = results.filter(r => !r.pass).length;
  console.log(`汇总: PASS=${results.length - failed} FAIL=${failed}\n`);
  ws.close();
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
