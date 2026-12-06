/**
 * Schedules the booking worker's jobs. Each job runs when its work is due: on its own
 * fallback interval, at the next due time it reports (an invitation's deadline, a reminder's
 * alert), or at once when the database announces new work (`wake`). A failure is logged and
 * retried on that job's own schedule without stopping the others. With a lease, one worker
 * runs each job at a time, even while a rollout briefly runs two.
 */
export type WorkerJob = {
  name: string;
  /** The longest wait between runs (the fallback when no wake or due time comes sooner). */
  everyMs: number;
  /** Wait after a failure before the next attempt (defaults to everyMs). */
  retryMs?: number;
  /** Logged on failure; kept stable for existing alerts and log searches. */
  failureEvent: string;
  /** Skipped by `--once`. */
  inOnce?: boolean;
  /** Whether a failing run makes the worker unhealthy. */
  affectsHealth?: boolean;
  /** Woken by the database (see `wake`) and after the wake listener reconnects. */
  wakeable?: boolean;
  /** How long one run may hold the job's lease (defaults to 5 minutes). */
  leaseMs?: number;
  run: () => Promise<JobRun>;
};

export type JobRun = {
  /** A log line for this run, or null when there is nothing to report. */
  log: Record<string, unknown> | null;
  /** When the job's next piece of work is due (epoch ms), if it knows; never later than everyMs. */
  nextDueAt?: number | null;
};

/** A job is run by one worker at a time: whoever holds its lease. */
export interface JobLease {
  /** True when this worker now holds `name` for `ms` (or already did). */
  acquire(name: string, ms: number): Promise<boolean>;
  release(name: string): Promise<void>;
}

const safeCode = /^[A-Za-z0-9_.-]{1,40}$/;

/**
 * The error's class and code (Prisma `P1001`, Node `ECONNREFUSED`) only: messages can hold
 * connection strings, queries or recipients and are never logged.
 */
export function safeErrorFields(error: unknown): { error: string; code?: string } {
  if (!(error instanceof Error)) return { error: typeof error };
  const name = safeCode.test(error.name) ? error.name : "Error";
  const code = codeOf(error) ?? (error.cause instanceof Error ? codeOf(error.cause) : undefined);
  return code ? { error: name, code } : { error: name };
}

// Prisma uses `code` for query errors and `errorCode` for connection errors.
function codeOf(error: Error): string | undefined {
  for (const key of ["code", "errorCode"]) {
    const value: unknown = key in error ? Reflect.get(error, key) : undefined;
    if (typeof value === "string" && safeCode.test(value)) return value;
  }
  return undefined;
}

export type WorkerLogLine = { stream: "out" | "err"; line: Record<string, unknown> };

type SchedulerOptions = {
  lease?: JobLease;
  /** A reported due time never reruns a job sooner than this after its last run. */
  minGapMs?: number;
  now?: () => number;
};

const defaultLeaseMs = 5 * 60_000;

export function createJobScheduler(jobs: readonly WorkerJob[], options: SchedulerOptions = {}) {
  const clock = options.now ?? Date.now;
  const minGapMs = options.minGapMs ?? 1_000;
  const nextAt = new Map<string, number>();
  const failing = new Set<string>();
  let wakeWaiter: (() => void) | null = null;

  const wakeUp = () => {
    const resolve = wakeWaiter;
    wakeWaiter = null;
    resolve?.();
  };

  /** When the job runs next: the reported due time, kept within [now + minGap, now + everyMs]. */
  const schedule = (job: WorkerJob, ranAt: number, dueAt: number | null | undefined) => {
    const latest = ranAt + job.everyMs;
    nextAt.set(
      job.name,
      typeof dueAt === "number" && Number.isFinite(dueAt)
        ? Math.min(latest, Math.max(ranAt + minGapMs, dueAt))
        : latest,
    );
  };

  return {
    /**
     * Runs the jobs that are due, in order. Returns whether the worker counts as healthy and
     * the log lines, so the caller can record its heartbeat before reporting the tick.
     */
    async tick(tickOptions: { once?: boolean; now?: () => number } = {}) {
      const now = tickOptions.now ?? clock;
      const failed: string[] = [];
      const lines: WorkerLogLine[] = [];
      for (const job of jobs) {
        if (tickOptions.once ? job.inOnce === false : now() < (nextAt.get(job.name) ?? 0)) continue;
        // Cleared before the run: a wake that arrives meanwhile runs the job again after it.
        nextAt.set(job.name, Number.POSITIVE_INFINITY);
        let leased = false;
        try {
          if (options.lease) {
            leased = await options.lease.acquire(job.name, job.leaseMs ?? defaultLeaseMs);
            if (!leased) {
              // Another worker is running it and hears the same wakes; check back later.
              failing.delete(job.name);
              if (nextAt.get(job.name) === Number.POSITIVE_INFINITY) schedule(job, now(), null);
              continue;
            }
          }
          const result = await job.run();
          failing.delete(job.name);
          if (nextAt.get(job.name) === Number.POSITIVE_INFINITY)
            schedule(job, now(), result.nextDueAt);
          if (result.log) lines.push({ stream: "out", line: result.log });
        } catch (error) {
          failing.add(job.name);
          failed.push(job.name);
          nextAt.set(job.name, now() + (job.retryMs ?? job.everyMs));
          lines.push({
            stream: "err",
            line: { event: job.failureEvent, ...safeErrorFields(error) },
          });
        } finally {
          if (leased) await options.lease!.release(job.name).catch(() => undefined);
        }
      }
      const healthy = jobs.every((job) => job.affectsHealth === false || !failing.has(job.name));
      return { healthy, failed, lines };
    },

    /** The database announced work for `name`: run it on the next tick (unknown names ignored). */
    wake(name: string): void {
      const job = jobs.find((item) => item.name === name && item.wakeable);
      if (!job) return;
      nextAt.set(job.name, 0);
      wakeUp();
    },

    /** Wakes may have been missed (the listener reconnected): run every wakeable job. */
    wakeAll(): void {
      for (const job of jobs) if (job.wakeable) nextAt.set(job.name, 0);
      wakeUp();
    },

    /** How long until the next job is due (0 when one already is). */
    msUntilNext(): number {
      const now = clock();
      let soonest = Number.POSITIVE_INFINITY;
      for (const job of jobs) soonest = Math.min(soonest, nextAt.get(job.name) ?? 0);
      return Math.max(0, soonest - now);
    },

    /** Sleeps until the next job is due, a wake, `maxMs`, or the abort, whichever comes first. */
    async wait(maxMs: number, signal?: AbortSignal): Promise<void> {
      const ms = Math.min(maxMs, this.msUntilNext());
      if (ms <= 0 || signal?.aborted) return;
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          signal?.removeEventListener("abort", done);
          if (wakeWaiter === done) wakeWaiter = null;
          resolve();
        };
        const timer = setTimeout(done, ms);
        wakeWaiter = done;
        signal?.addEventListener("abort", done, { once: true });
      });
    },
  };
}
