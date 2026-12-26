const SUPABASE_REQUEST_TIMEOUT_MS = 10_000;
const CLOCK_SKEW_RETRY_DELAYS_MS = [250, 750, 1500] as const;

function waitForRetry(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function isPostgrestClockSkew(response: Response): Promise<boolean> {
  if (response.status !== 401) return false;
  try {
    const body = await response.clone().json();
    return body?.code === "PGRST303" &&
      body?.message === "JWT issued at future";
  } catch {
    return false;
  }
}

/**
 * Bound the entire request (including retries) to ten seconds.
 * Affected hosted PostgREST versions can reject otherwise valid JWTs
 * intermittently. Retry only read-only REST requests on that exact error;
 * never replay writes, RPC POSTs, auth refreshes, or other failures.
 */
export const fetchWithSupabaseTimeout: typeof fetch = async (
  input,
  init,
) => {
  const controller = new AbortController();
  const upstreamSignal = init?.signal ??
    (input instanceof Request ? input.signal : undefined);
  const abortFromUpstream = () => controller.abort(upstreamSignal?.reason);
  const timeoutId = setTimeout(
    () => controller.abort(),
    SUPABASE_REQUEST_TIMEOUT_MS,
  );

  if (upstreamSignal) {
    if (upstreamSignal.aborted) {
      abortFromUpstream();
    } else {
      upstreamSignal.addEventListener(
        "abort",
        abortFromUpstream,
        { once: true },
      );
    }
  }

  try {
    const method = (init?.method ??
      (input instanceof Request ? input.method : "GET")).toUpperCase();
    const url = new URL(input instanceof Request ? input.url : String(input));
    const canRetry = (method === "GET" || method === "HEAD") &&
      url.pathname.startsWith("/rest/v1/");
    const requestInit = { ...init, signal: controller.signal };
    let response = await fetch(input, requestInit);
    if (!canRetry) return response;

    for (const delay of CLOCK_SKEW_RETRY_DELAYS_MS) {
      if (controller.signal.aborted || !(await isPostgrestClockSkew(response))) {
        break;
      }
      await waitForRetry(delay, controller.signal);
      response = await fetch(input, requestInit);
    }
    return response;
  } finally {
    clearTimeout(timeoutId);
    upstreamSignal?.removeEventListener(
      "abort",
      abortFromUpstream,
    );
  }
};
