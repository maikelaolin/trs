/* 御极录 · 扩展系统注册表
 * 每个模块遵循统一契约：meta / init(s) / tick(s) / panel(s) / handle(s, action, payload)
 * 主 agent 在此登记；新增系统只要放进 SYSTEMS 即自动接入开局、月结与面板。
 */
import * as cards from './cards.js';
import * as events from './events.js';
import * as factions from './factions.js';
import * as children from './children.js';
import * as exams from './exams.js';
import * as warfare from './warfare.js';
import * as diplomacy from './diplomacy.js';
import * as goals from './goals.js';
import * as treasury from './treasury.js';

/* 面板顺序：卡牌 → 贡举 → 军府 → 邦交 → 东厂 → 皇嗣 → 内府 → 鸿业 → 纪事
 * 新增模块只要放进 SYSTEMS 即自动接入开局 init / 月结 tick / 万象面板 / data-sys 路由。
 */
export const SYSTEMS = [cards, exams, warfare, diplomacy, factions, children, treasury, goals, events];

export function findSystem(id) {
  return SYSTEMS.find(m => m.meta && m.meta.id === id) || null;
}
