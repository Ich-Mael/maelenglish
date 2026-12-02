/**
 * Which MongoDB database to use (user decision 2026-12-02): `APP_DB_PROD` in production
 * (`NODE_ENV=production`: Render, `npm start`), `APP_DB` everywhere else (dev server, tests, seed
 * scripts). No fallback from one to the other, so development never writes to the live data and
 * production never runs on the development database. No server-only import: the scripts use it too.
 */
export const DB_VAR = process.env.NODE_ENV === "production" ? "APP_DB_PROD" : "APP_DB";

export function dbUri(): string | undefined {
  return process.env[DB_VAR]?.trim() || undefined;
}
