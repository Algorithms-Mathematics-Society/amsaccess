import { notFound } from "next/navigation";

// The firm sign-in is closed: every /firms address answers "not found".
// To open it again, return <FirmsPortalMount /> here and bring back its links
// in MobileNav and on the download page. The portal's code is still in src/firms.
export const dynamic = "force-dynamic";

export default function FirmsPage() {
  notFound();
}
