"use client";

import { useRef, useState } from "react";
import type { ProductMediaKey } from "@/app/(marketing)/product/product-media";
import { ProductShot } from "./ProductShot";
import styles from "./ScreenTabs.module.css";

export type ScreenTab = { id: string; label: string; body: string; media: ProductMediaKey };

/** A vertical list of steps that swaps one large screen. Arrow keys, Home and End work. */
export function ScreenTabs({ label, tabs }: { label: string; tabs: ScreenTab[] }) {
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const current = tabs[active];
  return (
    <div className={styles.root} data-screen-tabs>
      <div role="tablist" aria-label={label} aria-orientation="vertical" className={styles.list}>
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            ref={(node) => { buttons.current[index] = node; }}
            id={`screen-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={index === active}
            aria-controls="screen-tabs-panel"
            tabIndex={index === active ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => {
              const last = tabs.length - 1;
              const next =
                event.key === "ArrowDown" || event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
                : event.key === "ArrowUp" || event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
                : event.key === "Home" ? 0
                : event.key === "End" ? last
                : null;
              if (next === null) return;
              event.preventDefault();
              setActive(next);
              buttons.current[next]?.focus();
            }}
          >
            <span className={styles.label}>{tab.label}</span>
            <span className={styles.body}>{tab.body}</span>
          </button>
        ))}
      </div>
      <div id="screen-tabs-panel" role="tabpanel" aria-labelledby={`screen-tab-${current.id}`} className={styles.panel}>
        <ProductShot
          key={current.media}
          name={current.media}
          sizes="(max-width: 900px) calc(100vw - 48px), (max-width: 1280px) 62vw, 780px"
        />
      </div>
    </div>
  );
}
