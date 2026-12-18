require('../scripts/local-env.cjs');
/* 验证 ?avsvg=1 的 SVG 兜底：切到该开关后 avatar() 应回退成内联 svg */
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const t = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const p = t.find(x => x.type === 'page');
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable');
  for (const q of ['', '?avsvg=1']) {
    await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' + q });
    await sleep(1500);
    const r = await send('Runtime.evaluate', {
      expression: "(async()=>{const {avatar}=await import('/yujilu/src/avatars.js');const h=avatar('陆玄同','official',44);return h.slice(0,54);})()",
      awaitPromise: true, returnByValue: true
    });
    console.log((q || '(默认)').padEnd(10), '→', r.result.result.value);
  }
  ws.close();
})();
