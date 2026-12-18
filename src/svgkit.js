/* 御极录 · 程序化 SVG 绘制工具（本仓库原创）
 * 一组极简几何原语，供 scenes.js 组合出明亮朱红风格的场景。
 */
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const K = {
  svg(w, h, body) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h +
      '" width="100%" height="100%" preserveAspectRatio="xMidYMid slice" role="img">' + body + '</svg>';
  },
  rect(x, y, w, h, fill, extra) {
    return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h +
      '" fill="' + fill + '"' + (extra || '') + '/>';
  },
  poly(points, fill, extra) {
    return '<polygon points="' + points + '" fill="' + fill + '"' + (extra || '') + '/>';
  },
  circle(cx, cy, r, fill, extra) {
    return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + fill + '"' + (extra || '') + '/>';
  },
  roof(cx, top, w, h, fill) {
    const half = w / 2;
    return '<polygon points="' + (cx - half) + ',' + (top + h) + ' ' + cx + ',' + top + ' ' +
      (cx + half) + ',' + (top + h) + '" fill="' + fill + '"/>' +
      '<rect x="' + (cx - half - 8) + '" y="' + (top + h) + '" width="' + (w + 16) +
      '" height="7" fill="' + fill + '"/>';
  },
  pillar(x, y, h, fill) {
    return '<rect x="' + x + '" y="' + y + '" width="12" height="' + h + '" fill="' + fill + '"/>' +
      '<rect x="' + (x - 3) + '" y="' + (y + h - 6) + '" width="18" height="6" fill="#e8c875"/>';
  },
  cloud(x, y, scale, opacity) {
    const s = scale || 1;
    return '<g opacity="' + (opacity || 0.55) + '" transform="translate(' + x + ',' + y + ') scale(' + s + ')">' +
      '<ellipse cx="0" cy="0" rx="34" ry="11" fill="#fdf3d6"/>' +
      '<ellipse cx="22" cy="-6" rx="24" ry="10" fill="#fdf3d6"/>' +
      '<ellipse cx="-20" cy="-4" rx="20" ry="9" fill="#fdf3d6"/></g>';
  },
  pine(x, y, scale, fill) {
    const s = scale || 1;
    return '<g transform="translate(' + x + ',' + y + ') scale(' + s + ')">' +
      '<rect x="-3" y="0" width="6" height="30" fill="#7a4a2c"/>' +
      '<polygon points="-22,2 0,-30 22,2" fill="' + fill + '"/>' +
      '<polygon points="-17,-14 0,-40 17,-14" fill="' + fill + '"/></g>';
  },
  lantern(x, y, fill) {
    return '<g transform="translate(' + x + ',' + y + ')">' +
      '<rect x="-1" y="-18" width="2" height="12" fill="#8a5a2c"/>' +
      '<ellipse cx="0" cy="0" rx="9" ry="12" fill="' + fill + '"/>' +
      '<rect x="-9" y="-2" width="18" height="2" fill="#f5d77a"/>' +
      '<rect x="-2" y="11" width="4" height="7" fill="#d4a017"/></g>';
  },
  text(x, y, str, cls, size) {
    return '<text class="' + cls + '" x="' + x + '" y="' + y + '" font-size="' + (size || 16) +
      '" text-anchor="middle">' + esc(str) + '</text>';
  }
};
