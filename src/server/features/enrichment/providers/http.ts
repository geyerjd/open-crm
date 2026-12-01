// Provider answers are untrusted: callers parse their bodies leniently.

export type Answer =
  | { ok: true; body: unknown; headers: Headers }
  | {
      ok: false;
      status: number;
      body: unknown;
      /** The gateway refused the call itself: the provider isn't set up for this install. */
      refused: boolean;
    };

/** Why a lookup failed, for the member, when the provider gave no better reason. */
export function failureReason(
  name: string,
  answer: Extract<Answer, { ok: false }>,
): string {
  if (answer.refused) {
    return `${name} isn't set up on this Every App gateway.`;
  }
  if (answer.status === 401 || answer.status === 403) {
    return `${name} refused the key the gateway holds.`;
  }
  if (answer.status === 429) {
    return `${name} is limiting requests. Try again in a moment.`;
  }
  if (answer.status === 0) return `${name} did not answer in time.`;
  return `${name} could not complete the lookup (${answer.status}).`;
}
