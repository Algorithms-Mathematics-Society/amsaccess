import { callAmsApi } from "./amsApi";
import { getEligible, isAnyEligible } from "./interviewStore";
import { getFinalist } from "./finalsSession";

export type FinalistAccess = {
  /** How the slot booking keys this person's state. */
  key: string;
  /** What to call them on screen. */
  label: string;
  eligible: boolean;
  listEmpty: boolean;
};

/** Who is asking, and may they book.
 *
 *  Two kinds of caller reach these pages. A finalist signs in with the
 *  credential from their slip and is known by login id; staff sign in
 *  through Cognito and are known by email. Either is matched against the
 *  allowlist, which fails closed when it is empty.
 */
export async function getAccess(staffSubject: string | null): Promise<FinalistAccess | null> {
  const list = await getEligible();
  const listEmpty = list.length === 0;

  const finalist = await getFinalist();
  if (finalist) {
    return {
      key: `participant:${finalist.uid}`,
      label: finalist.displayName || finalist.loginId,
      eligible: await isAnyEligible([finalist.loginId]),
      listEmpty,
    };
  }

  if (!staffSubject) return null;

  const res = await callAmsApi<{ email?: string }>("GET", "/auth/me", null, staffSubject);
  const email = (res.ok ? res.data.email : null)?.trim().toLowerCase() ?? null;
  return {
    key: `subject:${staffSubject}`,
    label: email ?? "an unknown account",
    eligible: await isAnyEligible([email]),
    listEmpty,
  };
}

/** Kept for callers that only need the old email-shaped answer. */
export async function getFinalistAccess(subject: string) {
  const res = await callAmsApi<{ email?: string }>("GET", "/auth/me", null, subject);
  const email = (res.ok ? res.data.email : null)?.trim().toLowerCase() ?? null;
  const list = await getEligible();
  return { email, eligible: !!email && list.includes(email), listEmpty: list.length === 0 };
}
