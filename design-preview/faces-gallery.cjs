require('../scripts/local-env.cjs');
/* 全部头像一览：池子里 45 张铺成一张表，按 official/general/woman 分组
 * 用法：node design-preview/faces-gallery.cjs [输出名]
 */
const fs = require('fs');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const [name = 'faces-gallery'] = process.argv.slice(2);
  const t = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const p = t.find(x => x.type === 'page');
  const ws = new WebSocket(p.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0, done = false;
  const pend = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } };
  ws.onclose = () => { if (!done) { console.error('CDP 关闭'); process.exit(1); } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result && r.result.result ? r.result.result.value : null;
  };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 900, height: 1400, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:5173/yujilu/?t=${Date.now()}` });
  await sleep(1400);

  const size = await ev(`(() => {
    const groups = [
      ['文官 · official', ['official-a','official-b'], 9],
      ['武将 · general', ['general-a'], 9],
      ['女眷 · woman', ['woman-a','woman-b'], 9]
    ];
    let d = document.getElementById('__gal');
    if (!d) { d = document.createElement('div'); d.id = '__gal'; document.body.appendChild(d); }
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fdf6e7;padding:20px 22px;overflow:auto;' +
      'font:12px/1.5 "PingFang SC",system-ui,sans-serif;color:#63462f';
    d.innerHTML = groups.map(([label, sheets, n]) => {
      const cells = [];
      sheets.forEach(pre => { for (let i = 1; i <= n; i++) {
        const src = 'assets/portraits/faces/' + pre + '-' + i + '.jpg';
        cells.push('<figure style="margin:0;text-align:center">' +
          '<img src="' + src + '" width="80" height="80" style="border-radius:50%;display:block;margin:0 auto;' +
          'box-shadow:0 0 0 1px #6d1717,0 0 0 2px #d4a017">' +
          '<figcaption style="margin-top:5px;font-size:10px;color:#9c7210">' + pre.replace('-a','A').replace('-b','B') + '-' + i + '</figcaption></figure>');
      }});
      return '<div style="margin-bottom:16px"><div style="font:13px/2 "Songti SC",serif;letter-spacing:2px;color:#6d1717;' +
        'border-bottom:1px solid rgba(201,164,90,.5);margin-bottom:10px">' + label + '（' + cells.length + '）</div>' +
        '<div style="display:grid;grid-template-columns:repeat(9,1fr);gap:10px 6px">' + cells.join('') + '</div></div>';
    }).join('');
    return Math.ceil(d.scrollHeight);
  })()`);
  await sleep(800);
  const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 92, captureBeyondViewport: true, clip: { x: 0, y: 0, width: 900, height: Math.min(size, 1400), scale: 1.6 } });
  const out = path.join(__dirname, 'shots', name + '.jpg');
  fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
  console.log('saved', out);
  done = true; ws.close();
})().catch(e => { console.error(e); process.exit(1); });
