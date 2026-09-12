// Database Webhook functions (on-booking-created, on-booking-updated) are
// meant to be called only by the DB trigger, but `verify_jwt = true` in
// config.toml only proves the caller presented *some* validly-signed project
// JWT — and the public anon key is exactly that. Confirmed live against
// jottem-staging (see securityTest.md, H1): an anon-key call reached the
// function body and could forge booking status transitions. This checks a
// shared secret set independently of any JWT, known only to the real
// trigger (staging: baked into the pg_net.http_post call; prod: added as a
// custom header on the Database Webhook definition in the dashboard).
export function verifyWebhookSecret(req: Request): boolean {
  const expected = Deno.env.get("WEBHOOK_SECRET");
  if (!expected) return false; // fail closed — never treat a missing secret as "not configured, allow"
  const provided = req.headers.get("x-webhook-secret");
  return provided === expected;
}
