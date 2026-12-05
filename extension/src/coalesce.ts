const ignore = (): void => undefined;

/**
 * Runs `job` one run at a time. A request while a run is in flight cannot be answered by that run (it may have read
 * the data before the request), so it waits for the next run, which every request made during the current run shares
 * and which is forced if any of them asked for it. With nothing running, a request starts a run at once. A run's
 * failure rejects its own callers only: the next run still happens.
 */
export function coalesce(job: (force: boolean) => Promise<void>): (force?: boolean) => Promise<void> {
  let running: Promise<void> | null = null;
  let next: { force: boolean; done: Promise<void> } | null = null;

  const run = (force: boolean): Promise<void> => {
    // A synchronous throw becomes a rejection.
    const current: Promise<void> = new Promise<void>((resolve) => resolve(job(force))).finally(() => {
      // With a queued run, `running` stays set until that run replaces it: nothing may start in between.
      if (running === current && next === null) running = null;
    });
    running = current;
    return current;
  };

  return (force = false) => {
    if (running === null) return run(force);
    if (next === null) {
      const queued: { force: boolean; done: Promise<void> } = { force, done: Promise.resolve() };
      queued.done = running.then(ignore, ignore).then(() => {
        next = null;
        return run(queued.force);
      });
      next = queued;
      return queued.done;
    }
    next.force ||= force;
    return next.done;
  };
}
