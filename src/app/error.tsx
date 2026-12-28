"use client";

import "@/styles/access-theme.css";
import { RefreshCcw } from "lucide-react";
import button from "@/components/MainButton.module.css";
import styles from "@/components/MessagePage.module.css";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className={`light ${styles.page}`} data-access-marketing data-access-theme>
      <div className={styles.card} role="alert">
        <h1>Something went wrong.</h1>
        <p>{error.message || "Please retry the request."}</p>
        <button type="button" onClick={reset} className={button.main}>
          <RefreshCcw size={16} aria-hidden="true" />
          Retry
        </button>
      </div>
    </main>
  );
}
