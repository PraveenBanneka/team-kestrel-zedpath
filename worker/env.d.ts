// Secrets and vars that `wrangler types` cannot see (they are set with `wrangler secret put`, not in .dev.vars).
// `declare global` because TypeScript treats every file as a module, so a bare interface here would not merge.
export {};
declare global {
  interface Env {
    /** Anthropic key (Claude Haiku 5.5 writes every Ask answer; Gemini was removed 2026-11-28), set by Praveen with
     *  `wrangler secret put ANTHROPIC_API_KEY`. Never sent to the browser. The old GEMINI_API_KEY secret is no longer read. */
    ANTHROPIC_API_KEY?: string;
    /** Owner alerts for Ask's daily spend (worker/ask.ts alertOwner). ALERT_EMAIL is a `send_email` binding added to
     *  wrangler.jsonc once nowwhat.lk is on Cloudflare with Email Routing; ALERT_TO is Praveen's verified address, kept as a
     *  secret so it never appears in this public repo. Until both exist, alerts go only to the Worker's logs. */
    ALERT_EMAIL?: SendEmail;
    ALERT_TO?: string;
    /** Local-only switch for developer tools (corpus embedding). Set in .dev.vars; never set in production. */
    DEV_TOOLS?: string;
  }
}
