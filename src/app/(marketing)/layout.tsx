import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@/styles/access-theme.css";
import { VisitCounter } from "@/components/VisitCounter";
import { SITE_URL } from "@/lib/product-links";

// Public pages supply their own complete title; avoid appending the app shell brand twice.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Access by AMS", template: "%s" },
  // Each page is the original of itself, whichever host served it.
  alternates: { canonical: "./" },
  // Titles and descriptions come from each page.
  openGraph: {
    type: "website",
    siteName: "Access by AMS",
    locale: "en",
    url: "./",
    images: [{
      url: "/share-card.png",
      width: 1200,
      height: 630,
      alt: "The Access candidate workspace in floating pieces: problems, statement, code editor and test results.",
    }],
  },
  twitter: { card: "summary_large_image" },
};

export default function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <div
      id="page-top"
      tabIndex={-1}
      className="light"
      data-access-marketing
      data-access-theme
    >
      <VisitCounter />
      {children}
    </div>
  );
}
