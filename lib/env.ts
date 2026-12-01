// Typed access to configuration. Secrets only come from the environment, never from code.

export const isProduction = () => process.env.NODE_ENV === "production";

/** A Netlify deploy. next.config.ts inlines EXITS_ON_NETLIFY at build time; build scripts see NETLIFY. */
export const onNetlify = () => process.env.EXITS_ON_NETLIFY === "1" || process.env.NETLIFY === "true";

/**
 * Local production-mode e2e runs (EXITS_E2E=1): plain-http cookies, dev secret, verification links
 * returned to the caller. Never honored on Netlify, so a stray variable can't weaken the live site.
 */
export const e2eMode = () => process.env.EXITS_E2E === "1" && !onNetlify();

/** HMAC key for session and unlock cookies and share links. Required in production. */
export function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (isProduction() && !e2eMode()) throw new Error("SESSION_SECRET (16+ chars) is required in production");
  return "dev-only-secret-change-me";
}

export function siteUrl(): string {
  return (process.env.SITE_URL ?? process.env.URL ?? "http://localhost:3000").replace(/\/$/, "");
}

/**
 * Synthetic test profiles (spec §19 Phase 3) are never shown in production.
 * Dev and tests include them unless EXITS_INCLUDE_SYNTHETIC=0; a local production build only with
 * EXITS_INCLUDE_SYNTHETIC=1 (e2e); a Netlify deploy never.
 */
export function includeSynthetic(): boolean {
  if (onNetlify()) return false;
  if (process.env.EXITS_INCLUDE_SYNTHETIC === "1") return true;
  if (process.env.EXITS_INCLUDE_SYNTHETIC === "0") return false;
  return !isProduction();
}

export function llmConfig(): { baseUrl: string; model: string; apiKey?: string } | null {
  const baseUrl = process.env.LLM_BASE_URL;
  const model = process.env.LLM_MODEL;
  if (!baseUrl || !model) return null;
  return { baseUrl: baseUrl.replace(/\/$/, ""), model, apiKey: process.env.LLM_API_KEY };
}
