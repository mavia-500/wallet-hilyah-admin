/** Authorize Vercel Cron (or manual cron) calls. */
export function cronAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    // Allow Vercel Cron header when CRON_SECRET is not set yet.
    return req.headers.get("x-vercel-cron") === "1";
  }

  const auth = req.headers.get("authorization") || "";
  if (auth === `Bearer ${secret}`) return true;

  // Vercel Cron also sends this header on scheduled invocations.
  if (req.headers.get("x-vercel-cron") === "1") return true;

  return false;
}

export function appOrigin() {
  const explicit = process.env.CRON_SELF_URL?.trim().replace(/\/$/, "");
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/^https?:\/\//, "")}`;
  return "http://127.0.0.1:3001";
}
