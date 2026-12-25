import type { Action } from "@/lib/visit-names";

/** Adds one to a public total. Sends the name and nothing about the visitor. */
export function count(name: Action | `/${string}`) {
  const { doNotTrack, webdriver } = navigator;
  const { globalPrivacyControl } = navigator as { globalPrivacyControl?: boolean };
  if (doNotTrack === "1" || globalPrivacyControl || webdriver) return;
  // A beacon still leaves when the click opens another page.
  navigator.sendBeacon?.("/api/count", JSON.stringify({ name }));
}
