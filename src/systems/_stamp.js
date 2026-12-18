/* 御极录 · 系统日志时间戳（本仓库原创）
 * 各系统原本各写一份 stamp(s)，格式互不相同：
 * 有的写「1月」、有的写「正月」，且都不带时段，
 * 于是起居注里同一月的条目会一半有「清晨」一半空着。
 * 这里收敛成一处，与引擎 note() 的写法保持一致：
 *   元熙1年 正月 清晨
 * 只依赖传入的 state 字段，不 import 引擎与 UI。
 */
const MONTHS = ['正月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '冬月', '腊月'];
const PERIODS = ['清晨', '晌午', '晚上', '深夜'];

export function stampOf(s) {
  const st = (s && typeof s === 'object') ? s : {};
  const m = Math.min(12, Math.max(1, Number(st.month) || 1));
  const p = PERIODS[Number(st.period) || 0] || PERIODS[0];
  return (st.era || '') + (Number(st.year) || 0) + '年 ' + MONTHS[m - 1] + ' ' + p;
}

export default stampOf;
