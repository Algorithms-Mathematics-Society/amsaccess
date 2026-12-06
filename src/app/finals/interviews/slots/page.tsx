import FinalsSignIn from "@/components/finals/FinalsSignIn";
import SlotPicker from "@/components/finals/SlotPicker";
import { getParticipantState } from "@/lib/server/interviewStore";
import { requireSubject } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export default async function InterviewSlotsPage() {
  const subject = await requireSubject();
  return (
    <main className="min-h-screen bg-ams-bg px-6 py-16 text-ams-ink">
      <div className="mx-auto w-full max-w-xl">
        <h1 className="text-3xl font-bold tracking-tight text-ams-heading">Finals interview slots</h1>
        {subject ? (
          <>
            <p className="mt-2 text-ams-muted">Pick one 15-minute slot. You can move to another open slot any time.</p>
            <SlotPicker initial={await getParticipantState(subject)} />
          </>
        ) : (
          <>
            <p className="mt-2 text-ams-muted">Sign in with your AMS Access account to book a slot.</p>
            <FinalsSignIn endpoint="/api/auth/login" userField="email" />
          </>
        )}
      </div>
    </main>
  );
}
