require('../scripts/local-env.cjs');
/* 临时诊断：连上 9223 的页面，执行一段表达式并回传结果。
 * 用法：node design-preview/inspect.cjs "getComputedStyle(document.querySelector('.btn.primary')).backgroundImage"
 */
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const expr = process.argv.slice(2).join(' ') || '1+1';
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
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  console.log(JSON.stringify(r.result, null, 2));
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
