export type PendingBookingRequest = { fingerprint: string; key: string };

export function nextBookingRequestKey(
  previous: PendingBookingRequest | null,
  fingerprint: string,
): PendingBookingRequest {
  return previous?.fingerprint === fingerprint
    ? previous
    : { fingerprint, key: crypto.randomUUID() };
}
