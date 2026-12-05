import { resolveLanguage } from '../../plugins/park/src/core/i18n.js';

/** The delivery mode the mod stores in `~/.claude/settings.json`; a missing value is the mod's default, `box`. */
export function deliveryFrom(settingsJsonText: string | null): 'box' | 'send' | null {
  if (settingsJsonText === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(settingsJsonText.replace(/^﻿/, ''));
  } catch {
    return null;
  }
  const configs = (parsed as { pluginConfigs?: unknown } | null)?.pluginConfigs;
  if (configs === null || typeof configs !== 'object') return 'box';
  const map = configs as Record<string, { options?: { delivery?: unknown } } | null>;
  // The installed plugin is `park@claude-park`; `--plugin-dir` uses `park` or `park@inline`.
  const key = 'park@claude-park' in map ? 'park@claude-park' : Object.keys(map).find((k) => k === 'park' || k.startsWith('park@'));
  return key !== undefined && map[key]?.options?.delivery === 'send' ? 'send' : 'box';
}

/** The setting `park.language` (auto/en/es); `auto` follows the VS Code display language. */
export function languageFrom(setting: string, vscodeLanguage: string): 'en' | 'es' {
  return resolveLanguage(setting === 'en' || setting === 'es' ? setting : 'auto', [vscodeLanguage]);
}
