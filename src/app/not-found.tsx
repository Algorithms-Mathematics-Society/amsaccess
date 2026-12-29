import type { Metadata } from "next";
import "@/styles/access-theme.css";
import { MarketingHeader } from "@/components/MarketingHeader";
import { MarketingFooter } from "@/components/MarketingFooter";
import styles from "@/components/MessagePage.module.css";

export const metadata: Metadata = {
  title: { absolute: "404: This page could not be found." },
};

/** An unknown address, in the look of the public pages. */
export default function NotFound() {
  return (
    <div id="page-top" tabIndex={-1} className="light" data-access-marketing data-access-theme>
      <MarketingHeader />
      <main className={styles.page}>
        <div>
          <h1>404</h1>
          <h2>This page could not be found.</h2>
        </div>
      </main>
      <MarketingFooter />
    </div>
  );
}
