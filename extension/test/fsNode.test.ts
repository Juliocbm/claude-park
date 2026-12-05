import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createNodeFs } from '../src/fsNode.ts';

async function withTmp(fn: (dir: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'park-fs-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('write creates missing folders and read returns the text', async () => {
  await withTmp(async (dir) => {
    const fs = createNodeFs();
    const file = join(dir, 'a', 'b', 'x.jsonl');
    await fs.write(file, 'héllo\n');
    assert.equal(await fs.read(file), 'héllo\n');
    await fs.write(file, 'new');
    assert.equal(await fs.read(file), 'new');
  });
});

test('list returns name, size and mtimeMs; rejects when missing', async () => {
  await withTmp(async (dir) => {
    const fs = createNodeFs();
    await writeFile(join(dir, 'one.jsonl'), 'abc');
    const entries = await fs.list(dir);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].name, 'one.jsonl');
    assert.equal(entries[0].size, 3);
    assert.ok(Number.isFinite(entries[0].mtimeMs) && (entries[0].mtimeMs as number) > 0);
    await assert.rejects(fs.list(join(dir, 'nope')));
  });
});

test('read of a missing path rejects; exists tells', async () => {
  await withTmp(async (dir) => {
    const fs = createNodeFs();
    await assert.rejects(fs.read(join(dir, 'nope.jsonl')));
    assert.equal(await fs.exists(join(dir, 'nope.jsonl')), false);
    await writeFile(join(dir, 'y'), '');
    assert.equal(await fs.exists(join(dir, 'y')), true);
  });
});
