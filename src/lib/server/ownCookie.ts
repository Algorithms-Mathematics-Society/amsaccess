import { cookies, headers } from "next/headers";
import { fromAnotherSite } from "@/lib/server/otherSite";

/** A cookie of the person who is at this site's own pages. */
export async function readOwnCookie(name: string): Promise<string | undefined> {
  const value = (await cookies()).get(name)?.value;
  return value && !fromAnotherSite(await headers()) ? value : undefined;
}
