import { normalizeRoot, workspaceSlug } from '../../plugins/park/src/core/workspace.js';

export interface Place {
  root: string;
  slug: string;
  base: string;
}

/** Where this workspace's data lives: `<home>/.park` and the workspace slug. Null without a folder. */
export function placeFor(folderPath: string | undefined, home: string, platform: string): Place | null {
  if (!folderPath) return null;
  const root = normalizeRoot(folderPath, platform === 'win32');
  const base = `${home.replace(/\\/g, '/').replace(/(.)\/+$/, '$1')}/.park`;
  return { root, slug: workspaceSlug(root), base };
}

/** A writer id for this window: `x-` plus 8 base-36 characters. */
export function newWriter(random: () => number = Math.random): string {
  let id = '';
  for (let i = 0; i < 8; i++) id += Math.floor(random() * 36).toString(36);
  return `x-${id}`;
}
