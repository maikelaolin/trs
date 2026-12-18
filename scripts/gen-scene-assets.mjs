/* 构建期生成场景素材清单。
 * 目的：仓库里没有位图时不再让 <img> 去请求 404 地址（Vite 的 SPA 回退甚至会返回 200 的 HTML），
 * 也不再依赖运行时 onerror 兜底。缺图 -> 直接渲染内置 SVG。
 * 用法：npm run assets（predev / prebuild 会自动调用）
 */
import { existsSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SCENE_DIR = join(ROOT, 'public', 'assets', 'scenes');
const OUT = join(ROOT, 'src', 'scene-assets.js');

const KEYS = [
  'banner', 'palace', 'court', 'harem', 'study', 'martial', 'music', 'temple', 'hunt',
  'doctor', 'yipinlou', 'lihuayuan', 'alchemy', 'rest', 'sleep', 'ending', 'warmap', 'emperor',
  'queen', 'consort', 'lady'
];
const EXTS = ['.webp', '.avif', '.jpg', '.jpeg', '.png'];

const map = {};
if (existsSync(SCENE_DIR)) {
  const files = readdirSync(SCENE_DIR).filter(f => EXTS.some(e => f.toLowerCase().endsWith(e)));
  for (const key of KEYS) {
    const hit = EXTS.map(e => key + e).find(n => files.includes(n))
      || files.find(f => f.toLowerCase().startsWith(key + '.'));
    if (hit) map[key] = 'assets/scenes/' + hit;
  }
}

const body = Object.keys(map).length
  ? JSON.stringify(map, null, 2)
  : '{}';

writeFileSync(OUT,
  '/* 场景素材清单 —— 由 `npm run assets` 自动生成，请勿手改。\n' +
  ' * 将 webp/jpg/png/avif 放入 public/assets/scenes/ 并以场景 key 命名\n' +
  ' * （如 banner.webp、court.webp），脚本会自动登记；未登记的场景直接渲染内置 SVG。\n' +
  ' */\n' +
  'export const SCENE_ASSETS = ' + body + ';\n', 'utf8');

console.log('[scene-assets] 已登记 ' + Object.keys(map).length + ' 张场景图 -> src/scene-assets.js');
