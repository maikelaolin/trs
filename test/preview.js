/* 御极录 · 场景 SVG 预览导出（本仓库原创）
 * 把每个程序化场景渲染成独立 .svg，便于人工检查绘制结果。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCENES } from '../src/scenes.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, 'preview');
fs.mkdirSync(out, { recursive: true });

const countries = [
  { name: '东夷', power: 40, done: false },
  { name: '北朔', power: 62, done: false },
  { name: '西戎', power: 84, done: false },
  { name: '南越', power: 108, done: true },
  { name: '瀚海', power: 136, done: false }
];

let ok = 0;
let bad = 0;
for (const [key, draw] of Object.entries(SCENES)) {
  try {
    const svg = key === 'warmap' ? draw(countries) : draw(1);
    if (typeof svg !== 'string' || svg.indexOf('<svg') < 0) {
      throw new Error('未返回有效 SVG');
    }
    fs.writeFileSync(path.join(out, key + '.svg'), svg, 'utf8');
    ok++;
  } catch (e) {
    bad++;
    console.error('  ✗ ' + key + ': ' + e.message);
  }
}
console.log('导出 ' + ok + ' 个场景预览 -> test/preview/');
if (bad) process.exit(1);
