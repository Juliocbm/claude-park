import { t } from '../../plugins/park/src/core/i18n.js';

type Lang = 'en' | 'es';

/** The ext.* keys the page needs, resolved once per language by the host and sent with the model. */
const KEYS = [
  'ext.title', 'ext.placeholder', 'ext.add', 'ext.empty', 'ext.run', 'ext.edit', 'ext.remove', 'ext.now',
  'ext.cancel', 'ext.repark', 'ext.save', 'ext.discard', 'ext.sent', 'ext.delivery.box', 'ext.delivery.send',
  'ext.confirmRemove',
] as const;

export function buildStrings(lang: Lang): Record<string, string> {
  // Templates keep their {param} placeholders: the page interpolates them.
  return Object.fromEntries(KEYS.map((k) => [k, rawTemplate(lang, k)]));
}

function rawTemplate(lang: Lang, key: string): string {
  const params: Record<string, string> = {};
  // Re-insert each placeholder verbatim so t() leaves it untouched.
  for (const m of t(lang, key, {}).matchAll(/\{(\w+)\}/g)) params[m[1]] = m[0];
  return t(lang, key, params);
}
