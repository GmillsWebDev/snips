import { init as sentryInit, captureException, flush } from "npm:@sentry/deno@^8";

let initialized = false;

const init = () => {
  if (initialized) return;
  const dsn = Deno.env.get("SENTRY_DSN");
  if (!dsn) return;
  // defaultIntegrations disabled: the Sentry Deno SDK doesn't instrument
  // Deno.serve, so a warm/reused isolate has no per-request scope isolation.
  // Context is passed directly to captureError() below instead of relying
  // on global scope, to avoid leaking one request's data into another's event.
  sentryInit({
    dsn,
    environment: Deno.env.get("SENTRY_ENVIRONMENT") ?? "production",
    defaultIntegrations: false,
    tracesSampleRate: 0,
  });
  initialized = true;
};

export const captureError = async (err: unknown, context: Record<string, unknown>) => {
  init();
  if (!Deno.env.get("SENTRY_DSN")) return;
  captureException(err, { extra: context });
  // Edge function isolates can be torn down immediately after the response
  // is returned, so the send must be awaited here rather than fire-and-forget.
  await flush(2000);
};
