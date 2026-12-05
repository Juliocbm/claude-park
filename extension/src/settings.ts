import { resolveLanguage } from '../../plugins/park/src/core/i18n.js';

/** The delivery mode the mod stores in `~/.claude/settings.json`; a missing value is the mod's default, `box`. */
export function deliveryFrom(settingsJsonText: string | null): 'box' | 'send' | null {
  if (settingsJsonText === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(settingsJsonText);
  } catch {
    return null;
  }
  const value = (parsed as { pluginConfigs?: { park?: { options?: { delivery?: unknown } } } } | null)?.pluginConfigs?.park
    ?.options?.delivery;
  return value === 'send' ? 'send' : 'box';
}

/** The setting `park.language` (auto/en/es); `auto` follows the VS Code display language. */
export function languageFrom(setting: string, vscodeLanguage: string): 'en' | 'es' {
  return resolveLanguage(setting === 'en' || setting === 'es' ? setting : 'auto', [vscodeLanguage]);
}
