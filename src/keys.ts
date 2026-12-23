// 快捷鍵用實體鍵位（KeyboardEvent.code）：中文輸入法開著時 e.key 只會給 "Process"。
import { data } from './store.ts';
import { t } from './i18n.ts';

export const DEFAULTS = {
  left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', in: 'Equal', out: 'Minus',
  prev: 'KeyA', next: 'KeyD', fire: 'Space', hint: 'KeyH', volley: 'KeyQ', reverse: 'KeyE', view: 'Digit0', restart: 'KeyR', mute: 'KeyM',
} as const;
export type Action = keyof typeof DEFAULTS;
export const ACTIONS = Object.keys(DEFAULTS) as Action[];
export const keyOf = (a: Action): string => data.settings.keys[a] ?? DEFAULTS[a];
export const actionOf = (code: string): Action | undefined => ACTIONS.find(a => keyOf(a) === code);

/** 保留給瀏覽器與面板操作的鍵不能綁 */
export const bindable = (code: string) => !!code && !/^(Escape|Tab|Enter|NumpadEnter|F\d+|(Shift|Control|Alt|Meta)(Left|Right)|CapsLock|ContextMenu|Unidentified)$/.test(code);

/** 綁定；若新鍵已被別的動作使用就對調，回傳被對調的動作 */
export function bind(a: Action, code: string): Action | undefined {
  const other = actionOf(code), old = keyOf(a);
  if (other === a) return undefined;
  if (other) data.settings.keys[other] = old;
  data.settings.keys[a] = code;
  return other;
}
const NAMES: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Equal: '=', Minus: '-', BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\' };
export const label = (code: string) => (code === 'Space' ? t('space') : NAMES[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num '));
