require('../scripts/local-env.cjs');
/* 放大看局部：node design-preview/crop-view.cjs <图> <x> <y> <w> <h> <倍数> <输出名>
 * 输出 PNG 到 design-preview/shots/，用来量水印、看接缝这类像素级问题。
 */
const fs = require('fs');
const path = require('path');
const PORT = 9223;
const ROOT = 'E:/codex/chuanqi/huangdi';
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const [src, x, y, w, h, scale = '3', out = 'crop'] = process.argv.slice(2);
  const abs = path.resolve(src);
  fs.mkdirSync(path.join(ROOT, 'public/assets/portraits'), { recursive: true });
  const tmp = path.join(ROOT, 'public/assets/portraits', '_probe_' + path.basename(abs).replace(/[^\w.\-]/g, '_'));
  fs.copyFileSync(abs, tmp);
  const url = '/yujilu/assets/portraits/' + path.basename(tmp);

  const targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0, done = false;
  const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
  ws.onclose = () => { if (!done) { console.error('CDP 关闭'); process.exit(1); } };
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:5173/yujilu/?t=${Date.now()}` });
  await sleep(1000);
  const expr = `(async () => {
    const r = await fetch('${url}?t=${Date.now()}', { cache: 'no-store' });
    const bmp = await createImageBitmap(await r.blob());
    const c = document.createElement('canvas');
    c.width = ${w} * ${scale}; c.height = ${h} * ${scale};
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    g.drawImage(bmp, ${x}, ${y}, ${w}, ${h}, 0, 0, c.width, c.height);
    return JSON.stringify({ w: bmp.width, h: bmp.height, data: c.toDataURL('image/png') });
  })()`;
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
  const o = JSON.parse(r.result.result.value);
  const outf = path.join(ROOT, 'design-preview/shots', out + '.png');
  fs.writeFileSync(outf, Buffer.from(o.data.split(',')[1], 'base64'));
  fs.rmSync(tmp, { force: true });
  console.log(`源 ${o.w}x${o.h} · 裁 ${x},${y} ${w}x${h} ×${scale} → ${outf}`);
  done = true; ws.close();
})().catch(e => { console.error(e); process.exit(1); });
