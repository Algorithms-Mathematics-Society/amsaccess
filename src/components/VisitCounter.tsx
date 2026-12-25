"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { count } from "@/lib/client/count";
import { pageName, type Action } from "@/lib/visit-names";

/** Counts the page, and every click on something that has `data-count`. */
export function VisitCounter() {
  const pathname = usePathname();
  useEffect(() => {
    const page = pageName(pathname, window.location.hostname);
    if (page) count(page as `/${string}`);
  }, [pathname]);
  useEffect(() => {
    const clicked = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const name = target?.closest<HTMLElement>("[data-count]")?.dataset.count;
      if (name) count(name as Action);
    };
    document.addEventListener("click", clicked);
    return () => document.removeEventListener("click", clicked);
  }, []);
  return null;
}
