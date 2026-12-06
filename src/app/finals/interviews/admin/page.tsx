import EligibleEditor from "@/components/finals/EligibleEditor";
import FinalsSignIn from "@/components/finals/FinalsSignIn";
import MeetLinkEditor from "@/components/finals/MeetLinkEditor";
import { isAmsAdminAuthenticated } from "@/lib/server/amsAdmin";
import { getMeetLinks } from "@/lib/server/interviewStore";

export const dynamic = "force-dynamic";

export default async function InterviewAdminPage() {
  const authed = await isAmsAdminAuthenticated();
  return (
    <main className="min-h-screen bg-ams-bg px-6 py-16 text-ams-ink">
      <div className="mx-auto w-full max-w-xl">
        <h1 className="text-3xl font-bold tracking-tight text-ams-heading">Interview Meet links</h1>
        {authed ? (
          <>
            <MeetLinkEditor initial={await getMeetLinks()} />
            <h2 className="mt-12 text-2xl font-bold tracking-tight text-ams-heading">Eligible finalists</h2>
            <EligibleEditor />
          </>
        ) : (
          <FinalsSignIn endpoint="/api/finals/interviews/admin/login" userField="user" />
        )}
      </div>
    </main>
  );
}
