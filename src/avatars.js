/* 御极录 · 人物头像（生图版）
 *
 * 头像来自生图模型的 3×3 九宫格：一张图出九个人，再由
 * design-preview/slice-portraits.cjs 切成 256px 方图存进
 * public/assets/portraits/faces/。
 *
 * 为什么按位次占坑而不是按人名散列：
 *   名单里同屏会出现 8 位官员、十几位妃嫔，纯散列下「撞脸」几乎是必然
 *   （8 人抽 18 张，一个都不重复的概率只有三成）。这里让每个人在首次
 *   出现时占一个池位，占位从散列位置往后找第一个空位；同一排的人
 *   因此必定不同脸，池子用尽才开始复用。
 *
 * 刷新后脸会不会变：占位表是模块级的，刷新按出现顺序重建。朝会八席
 * 顺序固定（丞相→工部），所以多数人刷新后还是同一张脸；后加入的人
 * 才可能换脸。要彻底钉死得把池位写进存档，暂不做。
 *
 * 兜底：URL 带 ?avsvg=1 时退回旧的手绘 SVG（avatars-svg.js），
 * 图片缺失或断网时也能看清谁是谁。
 */
import { avatar as avatarSVG } from './avatars-svg.js';

const BASE = 'assets/portraits/faces/';
const sheet = (prefix, n) => Array.from({ length: n }, (_, i) => BASE + prefix + '-' + (i + 1) + '.jpg');

const POOLS = {
  /* 18 位文官：朝会 8 席 + 科举放榜 5 人 + 候补卡片，同屏最多 8 张 */
  official: [...sheet('official-a', 9), ...sheet('official-b', 9)],
  /* 9 位武将：中央将军常年只有一席，够用 */
  general: sheet('general-a', 9),
  /* 18 位女眷：后宫会越纳越多，池子小了名册里会重复 */
  woman: [...sheet('woman-a', 9), ...sheet('woman-b', 9)]
};

const USE_SVG = typeof location !== 'undefined' && /[?&]avsvg=1/.test(location.search);

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < String(s).length; i++) {
    h ^= String(s).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* 姓名 → 池位 的占位表 */
const FACE = new Map();
const TAKEN = { official: new Set(), general: new Set(), woman: new Set() };

function faceOf(kind, name) {
  const key = kind + '|' + name;
  const hit = FACE.get(key);
  if (hit != null) return hit;
  const pool = POOLS[kind] || POOLS.official;
  const n = pool.length;
  let idx = hashStr(name) % n;
  for (let k = 0; k < n; k++) {
    const cand = (idx + k) % n;
    if (!TAKEN[kind].has(cand)) { idx = cand; break; }
  }
  TAKEN[kind].add(idx);
  FACE.set(key, idx);
  return idx;
}

/* 新开一局时清空占位表，免得旧局的人名把池位占住 */
export function resetFaces() {
  FACE.clear();
  TAKEN.official.clear(); TAKEN.general.clear(); TAKEN.woman.clear();
}

/* avatar(姓名, 'official'|'general'|'woman', 边长px, salt)
 * salt 是历史参数（原来用来错开袍色），生图头像用不上，保留只为调用点不必改。 */
export function avatar(name, kind, size, salt) {
  const k = POOLS[kind] ? kind : 'official';
  if (USE_SVG) return avatarSVG(name, k, size, salt);
  const s = Math.round(Number(size) || 44);
  const src = POOLS[k][faceOf(k, name)];
  return '<img class="av-img" src="' + src + '" width="' + s + '" height="' + s + '"' +
    ' alt="' + esc(name || '无名') + '" decoding="async">';
}
