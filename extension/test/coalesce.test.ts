import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coalesce } from '../src/coalesce.ts';

/**
 * A job whose runs end only when the test says so. Each run records its force flag and the value of `source` it read
 * when it started (the pile as of that run), and the gate tracks how many runs are active at once.
 */
function gated() {
  const runs: { force: boolean; read: number; finish: () => void; fail: (e: unknown) => void }[] = [];
  const source = { value: 0 };
  let active = 0;
  let maxActive = 0;
  const job = (force: boolean) =>
    new Promise<void>((resolve, reject) => {
      active++;
      maxActive = Math.max(maxActive, active);
      runs.push({
        force,
        read: source.value,
        finish: () => {
          active--;
          resolve();
        },
        fail: (e) => {
          active--;
          reject(e);
        },
      });
    });
  return { runs, source, job, maxActive: () => maxActive };
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test('with nothing running, a request starts a run at once and resolves when it ends', async () => {
  const g = gated();
  const refresh = coalesce(g.job);
  let done = false;
  const p = refresh(true).then(() => (done = true));
  assert.equal(g.runs.length, 1);
  assert.equal(g.runs[0].force, true);
  await settle();
  assert.equal(done, false);
  g.runs[0].finish();
  await p;
  assert.equal(done, true);
});

test('E2: a request during a run resolves only after a later run, which reads the data as of the request', async () => {
  const g = gated();
  const refresh = coalesce(g.job);
  const first = refresh(false);
  g.source.value = 1; // the pile changes after the running refresh read it
  let seen: number | null = null;
  const second = refresh(false).then(() => (seen = g.runs[g.runs.length - 1].read));
  await settle();
  assert.equal(seen, null, 'not answered by the run that started before the request');
  g.runs[0].finish();
  await first;
  await settle();
  assert.equal(seen, null);
  assert.equal(g.runs.length, 2);
  assert.equal(g.runs[1].read, 1);
  g.runs[1].finish();
  await second;
  assert.equal(seen, 1);
  assert.equal(g.maxActive(), 1);
});

test('requests during one run share one next run, forced if any of them was; the flag does not carry over', async () => {
  const g = gated();
  const refresh = coalesce(g.job);
  const a = refresh(false);
  const waiting = [refresh(false), refresh(true), refresh(false)];
  assert.equal(g.runs.length, 1);
  g.runs[0].finish();
  await a;
  await settle();
  assert.equal(g.runs.length, 2);
  assert.equal(g.runs[1].force, true);
  const later = refresh(false); // during run 2: a new batch, not forced
  g.runs[1].finish();
  await Promise.all(waiting);
  await settle();
  assert.equal(g.runs.length, 3);
  assert.equal(g.runs[2].force, false);
  g.runs[2].finish();
  await later;
  assert.equal(g.runs.length, 3);
  assert.equal(g.maxActive(), 1);
});

test('runs never overlap, even for a request made as a run ends', async () => {
  const g = gated();
  const refresh = coalesce(g.job);
  const first = refresh(false);
  const queued = refresh(false);
  let late: Promise<unknown> | undefined;
  // reacts to the end of run 1 before the queued run has started
  void first.then(() => (late = refresh(false)));
  g.runs[0].finish();
  await first;
  await settle();
  assert.equal(g.runs.length, 2);
  assert.equal(g.maxActive(), 1);
  g.runs[1].finish();
  await queued;
  await late;
  assert.equal(g.runs.length, 2, 'the late request joined the queued run');
  assert.equal(g.maxActive(), 1);
});

test('a failed run rejects its callers; the queued run still happens and nothing stays stuck', async () => {
  const g = gated();
  const refresh = coalesce(g.job);
  const first = refresh(false);
  const second = refresh(false);
  g.runs[0].fail(new Error('boom'));
  await assert.rejects(first, /boom/);
  await settle();
  assert.equal(g.runs.length, 2);
  g.runs[1].finish();
  await second;
  void refresh(false);
  assert.equal(g.runs.length, 3);
});

test('a job that throws synchronously rejects instead of throwing', async () => {
  const refresh = coalesce(() => {
    throw new Error('sync');
  });
  await assert.rejects(refresh(false), /sync/);
});
