import { callAmsApi } from "./amsApi";
import { getEligible } from "./interviewStore";

/** Resolves the caller's email via ams-api and checks it against the finalist allowlist (fails closed). */
export async function getFinalistAccess(subject: string) {
  const res = await callAmsApi<{ email?: string }>("GET", "/auth/me", null, subject);
  const email = (res.ok ? res.data.email : null)?.trim().toLowerCase() ?? null;
  const list = await getEligible();
  return { email, eligible: !!email && list.includes(email), listEmpty: list.length === 0 };
}
