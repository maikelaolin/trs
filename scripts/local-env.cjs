/* 本地环境引导：把 Node/子进程的临时目录与缓存全部指向当前工作区。
 * 用法：在 .cjs 脚本第一行加 require('../scripts/local-env.cjs')。
 * 任何写临时文件的 Node 工具（os.tmpdir / child_process）都会落到 E 盘。 */
const fs = require('fs');
const path = require('path');

const ROOT = 'E:\\codex\\chuanqi\\.local';
const DIRS = ['tmp', 'npm-cache', 'chrome-crash', 'chrome-profiles', 'logs'];
for (const d of DIRS) fs.mkdirSync(path.join(ROOT, d), { recursive: true });

const at = d => path.join(ROOT, d);

process.env.TEMP = at('tmp');
process.env.TMP = at('tmp');
process.env.TMPDIR = at('tmp');
process.env.npm_config_cache = at('npm-cache');
process.env.NPM_CONFIG_CACHE = at('npm-cache');
process.env.CHROME_CRASH_DIR = at('chrome-crash');

module.exports = {
  ROOT,
  tmp: at('tmp'),
  npmCache: at('npm-cache'),
  crash: at('chrome-crash'),
  profiles: at('chrome-profiles'),
  logs: at('logs')
};
