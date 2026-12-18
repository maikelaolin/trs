/* 极简静态服务：把 dist/ 挂在 /yujilu/ 下，供 CDP 验收脚本使用。
 * vite dev 起不来时的替代品（dist 与 dev 的 HTML/CSS 一致，量布局足够）。
 * 用法：node design-preview/serve-dist.cjs [端口，默认 5173]
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'dist');
const PORT = Number(process.argv[2] || 5173);
const PREFIX = '/yujilu/';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
  '.woff2': 'font/woff2'
};

http.createServer((req, res) => {
  let rel = decodeURIComponent(req.url.split('?')[0]);
  if (rel === '/' || rel === '/yujilu') { res.writeHead(302, { Location: PREFIX }); return res.end(); }
  if (!rel.startsWith(PREFIX)) { res.writeHead(404); return res.end('not found'); }
  rel = rel.slice(PREFIX.length) || 'index.html';
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found: ' + rel); }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(buf);
  });
}).listen(PORT, '127.0.0.1', () => console.log('dist served at http://127.0.0.1:' + PORT + PREFIX));
