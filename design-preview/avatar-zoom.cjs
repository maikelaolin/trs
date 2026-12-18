require('../scripts/local-env.cjs');
/* 单颗头像放大检视：用于逐笔看线宽/比例，不参与验收。
 * 用法：node design-preview/avatar-zoom.cjs [姓名] [official|general|woman] [尺寸]
 * 例：  node design-preview/avatar-zoom.cjs 陆玄同 official 300
 */
const fs = require('fs');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const [name = '陆玄同', kind = 'official', sizeArg = '300'] = process.argv.slice(2);
  const size = Number(sizeArg);
  const targets = await (await fetch('http://127.0.0.1:9223/json/list')).json();
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  ws.onclose = () => { console.error('CDP 连接已关闭'); process.exit(1); };
  const send = (method, params = {}) => new Promise(res => {
    const i = ++id;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) console.error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
    return r.result && r.result.result ? r.result.result.value : null;
  };

  await send('Emulation.setDeviceMetricsOverride', { width: 700, height: 700, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1400);

  const h = await ev(`(async () => {
    const { avatar } = await import('/yujilu/src/avatars.js');
    let d = document.getElementById('__zoom');
    if (!d) { d = document.createElement('div'); d.id = '__zoom'; document.body.appendChild(d); }
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fdf6e7;' +
      'display:flex;align-items:flex-start;justify-content:center;padding:24px';
    d.innerHTML = '<div id="__zoomBox" style="display:inline-block;box-shadow:0 4px 18px -8px rgba(42,20,16,.5)">' +
      avatar(${JSON.stringify(name)}, ${JSON.stringify(kind)}, ${size}) + '</div>';
    return d.getBoundingClientRect().height;
  })()`);

  await sleep(200);
  const box = await ev(`(() => { const b = document.getElementById('__zoomBox').getBoundingClientRect();
    return { x: b.x - 8, y: b.y - 8, w: b.width + 16, h: b.height + 16 }; })()`);
  const shot = await send('Page.captureScreenshot', {
    format: 'png',
    /* 小尺寸放大 6 倍，才能看清抗锯齿后的真实笔画粗细（不是矢量重绘） */
    clip: { x: box.x, y: box.y, width: box.w, height: box.h, scale: size <= 60 ? 6 : 2 }
  });
  const out = path.join(__dirname, 'shots', 'zoom-' + size + '-' + name + '-' + kind + '.png');
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out, Math.round(box.w) + 'x' + Math.round(box.h));
  ws.close();
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
