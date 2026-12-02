/** Cookie names and options, shared by the server code and the proxy (no server-only imports here). */
export const SESSION_COOKIE = "me_session";
export const DEVICE_COOKIE = "me_device";

export const SESSION_MAX_AGE = 30 * 24 * 60 * 60; // seconds, mirrors SESSION_TTL_MS
export const DEVICE_MAX_AGE = 5 * 365 * 24 * 60 * 60;

export const baseCookie = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

/** Only same-site relative paths are accepted as post-login destinations (no open redirect). */
export function safeNext(next: string | null | undefined, fallback = "/"): string {
  // Control characters (tab, newline…) and backslashes are dropped or turned into « / » by browsers:
  // « /\t/evil.com » would become « //evil.com », another site (audit 2026-12-01).
  if (!next || !next.startsWith("/") || /[\x00-\x1f\x7f\\]/.test(next)) return fallback;
  try {
    const u = new URL(next, "http://local.invalid");
    if (u.origin !== "http://local.invalid") return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}

/**
 * Requests really coming through Cloudflare (audit 2026-12-01). With `ORIGIN_SECRET` set, a Cloudflare
 * Transform Rule adds the header `x-origin-secret: <ORIGIN_SECRET>` to every request: only then are
 * Cloudflare's client-IP headers trusted, and the proxy refuses requests without it (someone calling
 * the onrender.com address directly could otherwise fake their IP and dodge the rate limits).
 * Without `ORIGIN_SECRET` (development) the headers are trusted as before.
 */
export function viaCloudflare(h: Headers): boolean {
  const want = process.env.ORIGIN_SECRET;
  if (!want) return true;
  const got = h.get("x-origin-secret") ?? "";
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}
