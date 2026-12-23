"use client";

import { useCallback, useMemo, useState } from "react";
import { programCalls } from "@/lib/client/issuesInbox";
import { useOrgNotifications } from "@/lib/client/useOrgNotifications";
import type { OrgNotification } from "@/lib/client/orgNotifications";
import { OrgNotificationDrawer } from "./OrgNotificationDrawer";
import { ParticipantModal, preloadParticipantProfile } from "./ParticipantModal";

const NO_PROGRAMS: ReadonlyMap<string, readonly string[]> = new Map();

/** Keep feed updates inside the drawer, rather than rendering the active
 * contest panel again whenever a poll or decision changes notification state. */
export function ContestNotifications({ contestUid, enabled, onNavigate }: {
  contestUid: string;
  enabled: boolean;
  onNavigate: (tab: "invigilation") => void;
}) {
  const notifications = useOrgNotifications(contestUid, enabled);
  const [participant, setParticipant] = useState<string | null>(null);
  // Before the sessions are read nobody knows whose exam is over.
  const programs = useMemo(
    () => notifications.loading ? NO_PROGRAMS : programCalls(notifications.raw),
    [notifications.loading, notifications.raw],
  );
  const closeParticipant = useCallback(() => setParticipant(null), []);
  const review = useCallback((item: OrgNotification) => {
    const session = notifications.raw.sessions.find(row => row.uid === item.targetUid);
    const handle = session?.user_uid || session?.login_id || item.loginId;
    if (handle) {
      preloadParticipantProfile();
      setParticipant(handle);
    } else onNavigate("invigilation");
  }, [notifications.raw.sessions, onNavigate]);

  return <>
    {enabled && <OrgNotificationDrawer
      items={notifications.items}
      programs={programs}
      loading={notifications.loading}
      updatedAt={notifications.updatedAt}
      errors={notifications.errors}
      busyIds={notifications.busyIds}
      actionErrors={notifications.actionErrors}
      onAction={notifications.act}
      onRefresh={notifications.refresh}
      onReview={review}
      onReviewIntent={preloadParticipantProfile}
    />}
    <ParticipantModal handle={participant} onClose={closeParticipant} contest={{ uid: contestUid, live: enabled }} />
  </>;
}
