/**
 * Email transport for booking notifications. Production calls the shared Cloudflare
 * mail Worker with this site's own token (WEBSITE_TOKEN on the Worker); local development
 * posts to Mailpit's HTTP API. Unconfigured means "skip", so a missing setup never
 * piles up a backlog. Acceptance only: neither proves inbox delivery.
 */
export type MailOutcome =
  | { state: "sent" }
  | { state: "retry"; code: string }
  | { state: "failed"; code: string };

export function mailConfigured(): boolean {
  return Boolean(
    (process.env.MAIL_WORKER_URL && /^[a-f0-9]{64}$/.test(process.env.MAIL_WORKER_TOKEN ?? "")) ||
    process.env.MAILPIT_URL,
  );
}

export async function sendMail(to: string, subject: string, text: string): Promise<MailOutcome> {
  const worker = process.env.MAIL_WORKER_URL;
  const token = process.env.MAIL_WORKER_TOKEN ?? "";
  try {
    if (worker && /^[a-f0-9]{64}$/.test(token)) {
      const response = await fetch(worker, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ to, subject, text }),
        signal: AbortSignal.timeout(10_000),
        redirect: "error",
      });
      await response.body?.cancel();
      if (response.status === 202) return { state: "sent" };
      // Recipients outside the Worker's verified allowlist, or suppressed, never succeed.
      if ([400, 403, 413, 415, 422].includes(response.status))
        return { state: "failed", code: `worker_${response.status}` };
      return { state: "retry", code: `worker_${response.status}` };
    }
    const mailpit = process.env.MAILPIT_URL;
    if (mailpit) {
      const response = await fetch(new URL("/api/v1/send", mailpit), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          From: { Email: "noreply@hsulab.net", Name: "HsuLab" },
          To: [{ Email: to }],
          Subject: subject,
          Text: text,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      await response.body?.cancel();
      return response.ok
        ? { state: "sent" }
        : { state: "retry", code: `mailpit_${response.status}` };
    }
    return { state: "failed", code: "not_configured" };
  } catch {
    return { state: "retry", code: "network" };
  }
}
