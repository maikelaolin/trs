require('../scripts/local-env.cjs');
/* 诊断：在指定视口下检查样式是否生效 */
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const w = Number(process.argv[2] || 1440);
  const h = Number(process.argv[3] || 1800);
  const t = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const p = t.find(x => x.type === 'page');
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  let id = 0; const pend = new Map();
  await new Promise(r => ws.onopen = r);
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(2500);
  const expr = "(()=>{const a=document.querySelector('#app');const cs=a&&getComputedStyle(a);return {sheets:[...document.styleSheets].map(s=>{let n=-1;try{n=s.cssRules.length}catch(e){n='blocked'}return n}),border:cs&&cs.borderTopWidth,bg:cs&&cs.backgroundColor,panelH:document.querySelector('#panel')&&document.querySelector('#panel').offsetHeight,imgH:document.querySelector('.scene-frame img')&&document.querySelector('.scene-frame img').offsetHeight,bodyFont:getComputedStyle(document.body).fontFamily.slice(0,30),win:[innerWidth,innerHeight]}})()";
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
  console.log(JSON.stringify(r.result.result.value, null, 2));
  ws.close();
})();
