import { t } from '../../plugins/park/src/core/i18n.js';

type Lang = 'en' | 'es';

/** The ext.* keys the page needs, resolved once per language by the host and sent with the model. */
const KEYS = [
  'ext.title', 'ext.placeholder', 'ext.add', 'ext.empty', 'ext.run', 'ext.edit', 'ext.remove', 'ext.now',
  'ext.cancel', 'ext.repark', 'ext.save', 'ext.discard', 'ext.sent', 'ext.delivery.box', 'ext.delivery.send',
  'ext.confirmRemove', 'ext.nowHint',
] as const;

/** Templates keep their {param} placeholders (t leaves unknown params intact); the page fills them. */
export function buildStrings(lang: Lang): Record<string, string> {
  return Object.fromEntries(KEYS.map((k) => [k, t(lang, k)]));
}
