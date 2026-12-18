require('../scripts/local-env.cjs');
/* 头像样张：在真实页面里 import 头像模块，铺一张 2x 大图并拍下来。
 * 用法：node design-preview/avatar-sheet.cjs [输出名] [视口宽]
 *   只用于目视比对（冠饰/髭须/配色是否成立），不参与验收。
 */
const fs = require('fs');
const path = require('path');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const NAMES = [
  ['陆玄同', 'official'], ['容思齐', 'official'], ['晏鹤鸣', 'official'],
  ['殷闻韶', 'official'], ['纪枕石', 'official'], ['沈聿修', 'official'],
  ['萧照野', 'official'], ['顾清越', 'official'], ['霍去病', 'general'],
  ['卫青', 'general'], ['沈眉庄', 'woman'], ['钮祜禄氏', 'woman']
];

(async () => {
  const [name = 'avatar-sheet', wArg = '560'] = process.argv.slice(2);
  const width = Number(wArg);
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

  await send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:5173/yujilu/' });
  await sleep(1400);

  const html = await ev(`(async () => {
    const { avatar } = await import('/yujilu/src/avatars.js');
    const list = ${JSON.stringify(NAMES)};
    const cell = ([n, k]) => '<figure style="margin:0;text-align:center">' +
      '<div style="display:inline-block;border-radius:50%;box-shadow:0 2px 10px -4px rgba(42,20,16,.5)">' +
      avatar(n, k, 150) + '</div>' +
      '<figcaption style="font:11px/1.6 "PingFang SC",sans-serif;color:#63462f;margin-top:6px">' + n + '</figcaption></figure>';
    let d = document.getElementById('__sheet');
    if (!d) { d = document.createElement('div'); d.id = '__sheet'; document.body.appendChild(d); }
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fdf6e7;padding:22px 24px;' +
      'display:grid;grid-template-columns:repeat(3,1fr);gap:20px 16px;align-content:start';
    d.innerHTML = list.map(cell).join('') +
      '<div style="grid-column:1/-1;display:flex;align-items:flex-end;gap:16px;' +
      'border-top:1px solid rgba(201,164,90,.5);padding-top:16px;margin-top:4px">' +
      [['陆玄同', 'official', 54], ['沈眉庄', 'woman', 44], ['霍去病', 'general', 44], ['陆玄同', 'official', 36]]
        .map(([nm, kd, sz]) => '<div style="text-align:center"><div style="display:inline-block">' +
          avatar(nm, kd, sz) + '</div><div style="font:10px sans-serif;color:#856a4e">' + sz + 'px</div></div>').join('') +
      '<div style="margin-left:auto;font:12px/1.6 "PingFang SC",sans-serif;color:#856a4e">' +
      '上三行为 150px 排版样张 · 下行为实际尺寸 54（御前）/ 44（表内）/ 36（站班）</div></div>';
    return d.getBoundingClientRect().height;
  })()`);

  await sleep(300);
  const box = await ev(`(() => { const b = document.getElementById('__sheet').getBoundingClientRect();
    return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
  const shot = await send('Page.captureScreenshot', {
    format: 'png', captureBeyondViewport: true,
    clip: { x: box.x, y: box.y, width: box.w, height: box.h, scale: 2 }
  });
  const out = path.join(__dirname, 'shots', name + '.png');
  fs.writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
  console.log('saved', out, Math.round(box.w) + 'x' + Math.round(box.h), 'content-h=' + html);
  ws.close();
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
