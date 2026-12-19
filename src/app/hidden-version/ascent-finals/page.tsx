import type { Metadata } from "next";
import FinalsDesk from "@/components/finals/FinalsDesk";
import FinalsDeskSignIn from "@/components/finals/FinalsDeskSignIn";
import { isFinalsDeskAuthenticated, isFinalsDeskReady } from "@/lib/server/finalsDesk";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ascent '26 · the door",
  // Hidden means hidden: nothing here should turn up in a search result.
  robots: { index: false, follow: false, nocache: true },
};

export default async function AscentFinalsDeskPage() {
  const ready = isFinalsDeskReady();
  const authed = ready && (await isFinalsDeskAuthenticated());

  return (
    <main className="min-h-screen bg-ascent-surface text-ascent-ink">
      {!ready ? (
        <div className="mx-auto w-full max-w-sm px-4 py-16">
          <h1 className="font-display text-2xl text-ascent-ink">Not configured</h1>
          <p className="mt-2 text-sm text-ascent-muted">
            This deployment is missing the finals desk settings. Set{" "}
            <code className="font-mono text-xs">FINALS_DESK_USER</code>,{" "}
            <code className="font-mono text-xs">FINALS_DESK_PASSWORD</code> and{" "}
            <code className="font-mono text-xs">FINALS_DESK_SUBJECT</code>, then redeploy.
          </p>
        </div>
      ) : authed ? (
        <FinalsDesk />
      ) : (
        <FinalsDeskSignIn />
      )}
    </main>
  );
}
