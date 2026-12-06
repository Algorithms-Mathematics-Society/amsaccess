import FinalsSignIn from "@/components/finals/FinalsSignIn";
import SlotPicker from "@/components/finals/SlotPicker";
import { getAccess } from "@/lib/server/finalsAccess";
import { getParticipantState } from "@/lib/server/interviewStore";
import { requireSubject } from "@/lib/server/session";

export const dynamic = "force-dynamic";

export default async function InterviewSlotsPage() {
  const subject = await requireSubject();
  const access = await getAccess(subject);
  return (
    <main className="min-h-screen bg-ams-bg px-6 py-16 text-ams-ink">
      <div className="mx-auto w-full max-w-xl">
        <h1 className="text-3xl font-bold tracking-tight text-ams-heading">Finals interview slots</h1>
        {access && !access.eligible ? (
          <p className="mt-2 text-ams-muted">
            {access.listEmpty
              ? "The finalist interview list has not been published yet. Check back later."
              : `You are signed in as ${access.label}, but you are not on the finalist interview list. Contact the organizers if this is a mistake.`}
          </p>
        ) : access ? (
          <>
            <p className="mt-2 text-ams-muted">
              Signed in as {access.label}. Pick one 15-minute slot. You can move to another open slot any time.
            </p>
            <SlotPicker initial={await getParticipantState(access.key)} />
          </>
        ) : (
          <>
            <p className="mt-2 text-ams-muted">
              Sign in with the login id and password from your contest slip, the same ones you used for the round.
            </p>
            <FinalsSignIn endpoint="/api/finals/interviews/login" userField="login_id" />
          </>
        )}
      </div>
    </main>
  );
}
