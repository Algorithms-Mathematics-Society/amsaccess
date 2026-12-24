"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";
import { clearApiCache } from "@/lib/client/useApiQuery";
import {
  confirmLeaving,
  stopLeaveWarnings,
} from "@/lib/client/useUnsavedCredentials";

export function SignOutButton({ className }: { className: string }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  async function signOut() {
    if (!confirmLeaving()) return;
    setState("busy");
    try {
      const res = await fetch("/api/auth/logout", { method: "POST" });
      if (!res.ok) throw new Error();
    } catch {
      setState("failed");
      return;
    }
    stopLeaveWarnings();
    clearApiCache();
    // A full load, so nothing of this account stays in memory.
    window.location.assign("/org/login");
  }

  return (
    <>
      <button
        type="button"
        onClick={signOut}
        disabled={state === "busy"}
        className={className}
      >
        <LogOut aria-hidden="true" className="h-4 w-4" />
        {state === "busy" ? "Signing out..." : "Sign out"}
      </button>
      {state === "failed" && (
        <p role="alert" className="px-3 text-xs text-red-700">
          Could not sign out. You are still signed in. Try again.
        </p>
      )}
    </>
  );
}
