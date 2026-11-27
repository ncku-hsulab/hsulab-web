import { websiteDb } from "@/server/db.server";
import { sendMail } from "./mail.server";
import { sendPush, type PushPayload } from "./web-push.server";

/**
 * Outside channels behind one interface (NOTIFICATIONS-DESIGN.md §4). The delivery worker
 * only understands the outcome: sent, retry later, gone (nothing to deliver to: skipped)
 * or failed for good. Codes are stable identifiers, never addresses or provider messages.
 */
export type DeliveryOutcome =
  | { status: "sent" }
  | { status: "retry"; code: string }
  | { status: "gone"; code: string }
  | { status: "failed"; code: string };

export type OutgoingMessage = {
  title: string;
  body: string;
  /** Email body text. */
  text: string;
  /** Site-relative deep link (push). */
  path: string;
  /** Absolute deep link (email). */
  url: string;
  tag: string;
};

export type Recipient = {
  id: string;
  email: string | null;
  devices: { id: string; endpoint: string; p256dh: string; auth: string }[];
};

export type ChannelAdapter = {
  /** Quiet hours delay this channel (push lights up a phone; email waits in the inbox). */
  respectsQuietHours: boolean;
  send: (
    recipient: Recipient,
    message: OutgoingMessage,
    extras: { actions?: PushPayload["actions"]; token?: string },
  ) => Promise<DeliveryOutcome>;
};

export const emailChannel: ChannelAdapter = {
  respectsQuietHours: false,
  async send(recipient, message) {
    if (!recipient.email) return { status: "gone", code: "no_address" };
    const outcome = await sendMail(
      recipient.email,
      `[HsuLab] ${message.title}`.slice(0, 160),
      message.text,
    );
    if (outcome.state === "sent") return { status: "sent" };
    // Unconfigured means skip, so a missing setup never piles up a backlog.
    if (outcome.code === "not_configured") return { status: "gone", code: outcome.code };
    return { status: outcome.state, code: outcome.code };
  },
};

export const pushChannel: ChannelAdapter = {
  respectsQuietHours: true,
  async send(recipient, message, extras) {
    if (!recipient.devices.length) return { status: "gone", code: "no_device" };
    const payload: PushPayload = {
      title: message.title,
      body: message.body,
      url: message.path,
      tag: message.tag,
      ...(extras.actions?.length && extras.token
        ? { actions: extras.actions, token: extras.token }
        : {}),
    };
    const db = websiteDb();
    const now = new Date();
    const results = await Promise.all(
      recipient.devices.map(async (device) => {
        const result = await sendPush(device, payload);
        if (result === "gone") await db.pushSubscription.deleteMany({ where: { id: device.id } });
        else
          await db.pushSubscription.updateMany({
            where: { id: device.id },
            data:
              result === "sent"
                ? { lastSuccessAt: now, failures: 0 }
                : { failures: { increment: 1 } },
          });
        return result;
      }),
    );
    if (results.includes("sent")) return { status: "sent" };
    if (results.includes("retry")) return { status: "retry", code: "push_retry" };
    if (results.every((result) => result === "gone")) return { status: "gone", code: "push_gone" };
    return { status: "failed", code: "push_rejected" };
  },
};

export const adapters = { EMAIL: emailChannel, PUSH: pushChannel } as const;
