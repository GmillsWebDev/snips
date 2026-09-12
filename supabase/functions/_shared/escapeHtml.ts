// Escapes text that gets interpolated into email HTML. Names (customer,
// shop, service) can originate from free-text form input — a guest booking's
// first/last name in particular is fully attacker-controlled — and every
// email template/inline alert builds its HTML via plain template-literal
// interpolation, not a templating engine that auto-escapes. Without this, an
// attacker can inject markup (most notably arbitrary links) into emails the
// shop owner receives and trusts, e.g. the "new booking request" alert.
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
