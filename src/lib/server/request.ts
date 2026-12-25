/**
 * The address a request came from, as the hosting platform saw it.
 *
 * Vercel writes `x-real-ip` itself, over anything the visitor sends. Every
 * other address header can be made up, so none of them is read: a limit that
 * trusts one gives a new allowance for every value somebody invents.
 */
export function getClientIp(request: Pick<Request, "headers">) {
  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function parsePositiveInt(value: string | null, fallback: number, max: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.floor(parsed), max);
}
