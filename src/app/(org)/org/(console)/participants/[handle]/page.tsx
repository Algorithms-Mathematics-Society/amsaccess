import { ParticipantProfile } from "@/components/org/ParticipantProfile";

/** A page gets the name as it stands in the address, still encoded. */
function plain(handle: string): string {
  try {
    return decodeURIComponent(handle);
  } catch {
    return handle;
  }
}

export const metadata = { title: "Participant · AMS Access" };

export default async function ParticipantPage({
  params,
}: {
  params: Promise<{ handle: string }>;
}) {
  const { handle } = await params;
  // No PageHeader: the profile leads with the participant's own identity card,
  // and OrgShell's NAV highlights Participants by prefix for this page anyway.
  return <ParticipantProfile handle={plain(handle)} />;
}
