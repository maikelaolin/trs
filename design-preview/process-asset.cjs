require('../scripts/local-env.cjs');
/* 本地图片处理：借 Chrome 的 canvas 裁掉生图水印并编码为网页用 JPEG。
 * 不依赖任何第三方库，也不需要联网。用完可删除。 */
const fs = require('fs');
const PORT = 9223;
const BASE = 'E:/codex/chuanqi/huangdi/';
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  let targets;
  for (let i = 0; i < 30; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); break; }
    catch (e) { await sleep(300); }
  }
  if (!targets) throw new Error('CDP 未就绪');
  const page = targets.find(t => t.type === 'page');
  if (!page) throw new Error('no page target');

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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1600);

  const expr = `(async () => {
    const r = await fetch('/yujilu/assets/scenes/_raw.png');
    if (!r.ok) throw new Error('fetch failed: ' + r.status);
    const bmp = await createImageBitmap(await r.blob());
    const H = Math.round(bmp.height * 0.86);
    const c = document.createElement('canvas');
    c.width = bmp.width; c.height = H;
    const ctx = c.getContext('2d');
    ctx.drawImage(bmp, 0, 0, bmp.width, H, 0, 0, bmp.width, H);
    return JSON.stringify({
      srcW: bmp.width, srcH: bmp.height, outW: c.width, outH: c.height,
      data: c.toDataURL('image/jpeg', 0.88)
    });
  })()`;

  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) {
    throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500));
  }
  const obj = JSON.parse(r.result.result.value);
  const buf = Buffer.from(obj.data.split(',')[1], 'base64');
  fs.writeFileSync(BASE + 'public/assets/scenes/banner.jpg', buf);
  fs.writeFileSync(BASE + 'design-preview/banner-sample.jpg', buf);
  console.log(`原图 ${obj.srcW}x${obj.srcH} -> 裁切后 ${obj.outW}x${obj.outH}，JPEG ${(buf.length / 1024).toFixed(0)} KB`);
  ws.close();
}

main().catch(e => { console.error(e); process.exit(1); });
