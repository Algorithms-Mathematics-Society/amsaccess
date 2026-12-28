"use client";

import "@/styles/access-theme.css";
import button from "@/components/MainButton.module.css";
import styles from "@/components/MessagePage.module.css";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <main className={`light ${styles.page}`} data-access-marketing data-access-theme>
          <div className={styles.card} role="alert">
            <h1>The app could not load.</h1>
            <p>Please retry in a moment.</p>
            <button type="button" onClick={reset} className={button.main}>
              Retry
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
