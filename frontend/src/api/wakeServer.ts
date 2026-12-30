/**
 * The free server goes to sleep after 15 quiet minutes. While it wakes up, requests fail with an
 * error page, which looks just like "server down". So after a quiet time we first ask /health, a
 * request that changes nothing, again and again until it answers. Only then the real one is sent.
 *
 * Simply repeating the real request would be risky: if "add expense" did arrive and only its reply
 * got lost, a second try would add the expense twice.
 */

const MAY_SLEEP_AFTER_MS = 10 * 60 * 1000; // a bit less than the server's 15 minutes
const PAUSE_MS = 3000;
const GIVE_UP_AFTER_MS = 90_000;

let lastReplyAt = -Infinity; // no reply yet
let waking: Promise<void> | null = null;

/** Call this for every reply: it proves that the server is awake. */
export function noteReply(): void {
  lastReplyAt = Date.now();
}

/** For tests: as if the page had just been opened. */
export function forgetReplies(): void {
  lastReplyAt = -Infinity;
}

/** Returns at once if the server was awake lately. Never throws: the real request will tell. */
export async function wakeServer(apiUrl: string): Promise<void> {
  if (Date.now() - lastReplyAt < MAY_SLEEP_AFTER_MS) return;
  // Several requests can start together. They all wait for the same knocking.
  waking ??= knock(apiUrl).finally(() => {
    waking = null;
  });
  await waking;
}

async function knock(apiUrl: string): Promise<void> {
  const giveUpAt = Date.now() + GIVE_UP_AFTER_MS;
  while (Date.now() < giveUpAt) {
    try {
      const reply = await fetch(`${apiUrl}/health`);
      if (reply.ok) {
        noteReply();
        return;
      }
    } catch {
      if (!navigator.onLine) return; // the problem is on this side, so waiting won't help
    }
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}
