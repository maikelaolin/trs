require('../scripts/local-env.cjs');
/* 初代宫廷风第一批样图：裁水印 + JPEG 压缩 + 生成横幅派生图 */
const fs = require('fs');
const path = require('path');
const GEN = 'E:/codex/chuanqi/huangdi/design-preview/gen-v1';
const OUT = 'E:/codex/chuanqi/huangdi/public/assets/scenes';
const RAW = path.join(OUT, '_raw.png');
const PORT = 9223;
const CROP = 0.86;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const keys = fs.readdirSync(GEN).filter(k => fs.statSync(path.join(GEN, k)).isDirectory());
  let targets;
  for (let i = 0; i < 30; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); break; }
    catch (e) { await sleep(300); }
  }
  if (!targets) throw new Error('CDP 未就绪');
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

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1500);

  for (const key of keys) {
    const dir = path.join(GEN, key);
    const png = fs.readdirSync(dir).find(f => f.toLowerCase().endsWith('.png'));
    if (!png) { console.log(`  ! ${key}: 无 PNG`); continue; }
    fs.copyFileSync(path.join(dir, png), RAW);
    const expr = `(async () => {
      const r = await fetch('/yujilu/assets/scenes/_raw.png?k=${key}', { cache: 'no-store' });
      if (!r.ok) throw new Error('fetch ' + r.status);
      const bmp = await createImageBitmap(await r.blob());
      const H = Math.round(bmp.height * ${CROP});
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = H;
      c.getContext('2d').drawImage(bmp, 0, 0, bmp.width, H, 0, 0, bmp.width, H);
      return JSON.stringify({ w: bmp.width, h: H, src: bmp.width + 'x' + bmp.height, data: c.toDataURL('image/jpeg', 0.86) });
    })()`;
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.result && r.result.exceptionDetails) throw new Error(key + ': ' + JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    const obj = JSON.parse(r.result.result.value);
    const buf = Buffer.from(obj.data.split(',')[1], 'base64');
    fs.writeFileSync(path.join(OUT, key + '.jpg'), buf);
    console.log(`  ✓ ${key.padEnd(10)} 原 ${obj.src} -> ${obj.w}x${obj.h}  ${(buf.length / 1024).toFixed(0)} KB`);
  }
  fs.rmSync(RAW, { force: true });
  /* 横幅复用皇宫全景，保持同一套明亮朱红风格 */
  fs.copyFileSync(path.join(OUT, 'palace.jpg'), path.join(OUT, 'banner.jpg'));
  console.log('  ✓ banner.jpg <- palace.jpg');
  ws.close();
}
main().catch(e => { console.error(e); process.exit(1); });
