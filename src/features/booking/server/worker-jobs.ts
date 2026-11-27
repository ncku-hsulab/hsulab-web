/**
 * Schedules the booking worker's jobs. Each job has its own interval, and a failure is
 * logged and retried on that job's own schedule without stopping the others.
 */
export type WorkerJob = {
  name: string;
  everyMs: number;
  /** Wait after a failure before the next attempt (defaults to everyMs). */
  retryMs?: number;
  /** Logged on failure; kept stable for existing alerts and log searches. */
  failureEvent: string;
  /** Skipped by `--once`. */
  inOnce?: boolean;
  /** Whether a failing run makes the worker unhealthy. */
  affectsHealth?: boolean;
  /** Returns a log line for this run, or null when there is nothing to report. */
  run: () => Promise<Record<string, unknown> | null>;
};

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

export function createJobScheduler(jobs: readonly WorkerJob[]) {
  const nextAt = new Map<string, number>();
  const failing = new Set<string>();
  return {
    /**
     * Runs the jobs that are due, in order. Returns whether the worker counts as healthy and
     * the log lines, so the caller can record its heartbeat before reporting the tick.
     */
    async tick(options: { once?: boolean; now?: () => number } = {}) {
      const now = options.now ?? Date.now;
      const failed: string[] = [];
      const lines: WorkerLogLine[] = [];
      for (const job of jobs) {
        if (options.once ? job.inOnce === false : now() < (nextAt.get(job.name) ?? 0)) continue;
        try {
          const line = await job.run();
          failing.delete(job.name);
          nextAt.set(job.name, now() + job.everyMs);
          if (line) lines.push({ stream: "out", line });
        } catch (error) {
          failing.add(job.name);
          failed.push(job.name);
          nextAt.set(job.name, now() + (job.retryMs ?? job.everyMs));
          lines.push({
            stream: "err",
            line: { event: job.failureEvent, ...safeErrorFields(error) },
          });
        }
      }
      const healthy = jobs.every((job) => job.affectsHealth === false || !failing.has(job.name));
      return { healthy, failed, lines };
    },
  };
}
