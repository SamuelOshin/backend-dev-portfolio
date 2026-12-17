// One retry for a provider 429. Free OpenRouter endpoints often reject the
// second call of a tool-using answer when it follows the first too closely.

import { ProviderRateLimitError } from "@/lib/ask/providers/types";

export const RATE_LIMIT_RETRY_DELAY_MS = 1500;

/**
 * Runs `attempt`, and once more after `delayMs` if it throws ProviderRateLimitError
 * before any text reached `onText` (so a retry never duplicates streamed text).
 */
export async function retryOnRateLimit<T>(
  attempt: (onText: (t: string) => void) => Promise<T>,
  onText: (t: string) => void,
  delayMs: number
): Promise<T> {
  let streamed = false;
  const forward = (t: string) => {
    streamed = true;
    onText(t);
  };
  try {
    return await attempt(forward);
  } catch (e) {
    if (!(e instanceof ProviderRateLimitError) || streamed) throw e;
    console.info("[ask] retry after 429");
    await new Promise((r) => setTimeout(r, delayMs));
    return attempt(forward);
  }
}
