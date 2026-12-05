import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { FsLike } from '../../plugins/park/src/core/store.js';

/** The core's FsLike over node:fs/promises. */
export function createNodeFs(): FsLike {
  return {
    read: (path) => readFile(path, 'utf8'),
    async write(path, text) {
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, text, 'utf8');
    },
    async list(path) {
      const names = await readdir(path); // rejects when missing
      const entries = await Promise.all(
        names.map(async (name) => {
          try {
            const s = await stat(join(path, name));
            return { name, size: s.size, mtimeMs: s.mtimeMs };
          } catch {
            return { name, size: 0, mtimeMs: 0 }; // vanished between readdir and stat
          }
        }),
      );
      return entries;
    },
    async exists(path) {
      try {
        await stat(path);
        return true;
      } catch {
        return false;
      }
    },
  };
}
