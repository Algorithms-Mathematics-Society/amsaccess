"use client";

import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { productMedia, type ProductMediaKey } from "@/app/(marketing)/product/product-media";
import { inkRenderer, warmInk, type InkRenderer } from "@/lib/ink-renderer";
import { inkPace } from "@/lib/ink-shader";
import { inkField } from "@/lib/ink-spread";
import { ProductImage } from "./ProductImage";
import styles from "./ProductShot.module.css";

type Theme = "light" | "dark";
const INK: Record<Theme, string> = { dark: "#16131d", light: "#e8e2f4" };
const DURATION = 1500;
const MAX_PIXELS = 1740;
const GRID = { width: 400, height: 250 };
/** Where the sun button sits on the candidate home screen, as a share of its width and height. */
const THEME_BUTTON = { x: 0.906, y: 0.032 };
const other = (theme: Theme): Theme => (theme === "dark" ? "light" : "dark");

/** One spread in progress. `direction` flips when the visitor changes their mind. */
type Run = { to: Theme; direction: 1 | -1; progress: number; last: number; frame: number; renderer?: InkRenderer };

async function ready(image: HTMLImageElement) {
  if (!image.complete) {
    await new Promise<void>((resolve, reject) => {
      image.addEventListener("load", () => resolve(), { once: true });
      image.addEventListener("error", () => reject(new Error("image")), { once: true });
    });
  }
  await image.decode().catch(() => undefined);
  if (!image.naturalWidth) throw new Error("image");
}

/** One framed 16:10 product screen. App screens also have a dark version, which
 * spreads over the light one like ink. */
export function ProductShot({ name, sizes, priority = false, caption = true, themes = true, spreadOnView = false }: {
  name: ProductMediaKey;
  sizes: string;
  priority?: boolean;
  caption?: boolean;
  /** Show the light and dark switch when a dark version exists. */
  themes?: boolean;
  /** Spread to dark once, from the app’s own theme button, after the screen has been in view for a moment. */
  spreadOnView?: boolean;
}) {
  const media = productMedia[name];
  const dark = themes ? media.dark : undefined;
  const [shown, setShown] = useState<Theme>("light");
  const [target, setTarget] = useState<Theme>("light");
  const [armed, setArmed] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const darkImage = useRef<HTMLImageElement>(null);
  const run = useRef<Run | null>(null);
  const touched = useRef(false);

  // The new picture and the cleared ink land in the same paint, so the
  // hand-off from canvas to image cannot flash.
  useLayoutEffect(() => {
    const surface = canvas.current;
    surface?.getContext("2d")?.clearRect(0, 0, surface.width, surface.height);
  }, [shown]);

  useEffect(() => () => {
    if (run.current) cancelAnimationFrame(run.current.frame);
    run.current?.renderer?.dispose();
    run.current = null;
  }, []);

  const spread = useCallback((from: { x: number; y: number }) => {
    const active = run.current;
    if (active) {
      // Pressed again mid-spread: the ink flows back the way it came.
      active.direction = active.direction === 1 ? -1 : 1;
      setTarget(active.direction === 1 ? active.to : other(active.to));
      return;
    }
    const to = other(shown);
    const current: Run = { to, direction: 1, progress: 0, last: 0, frame: 0 };
    run.current = current;
    flushSync(() => {
      setArmed(true);
      setTarget(to);
    });

    const end = (landed: boolean) => {
      current.renderer?.dispose();
      run.current = null;
      if (landed) setShown(to);
      else {
        const surface = canvas.current;
        surface?.getContext("2d")?.clearRect(0, 0, surface.width, surface.height);
        setTarget(other(to));
      }
    };
    (async () => {
      const surface = canvas.current;
      const incoming = to === "dark"
        ? darkImage.current
        : frame.current?.querySelector<HTMLImageElement>("img[data-light-screen]");
      if (!surface || !incoming) return end(false);
      try {
        await ready(incoming);
      } catch {
        // A missing picture must never blank the screen: stay where we are.
        return end(false);
      }
      if (run.current !== current) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return end(current.direction === 1);
      const bounds = surface.getBoundingClientRect();
      const scale = Math.min(devicePixelRatio || 1, MAX_PIXELS / bounds.width);
      surface.width = Math.round(bounds.width * scale);
      surface.height = Math.round(bounds.height * scale);
      const renderer = inkRenderer(surface, incoming, inkField(GRID.width, GRID.height, from.x, from.y), INK[to]);
      // Without WebGL the theme still changes, just without the ink.
      if (!renderer) return end(current.direction === 1);
      current.renderer = renderer;

      const draw = (now: number) => {
        if (run.current !== current) return;
        // A long frame (a busy tab) slows the ink down instead of making it jump.
        const elapsed = current.last ? Math.min(now - current.last, 50) : 0;
        current.last = now;
        current.progress += (current.direction * elapsed) / DURATION;
        if (current.progress >= 1) return end(true);
        if (current.progress < 0) return end(false);
        renderer.draw(inkPace(current.progress));
        current.frame = requestAnimationFrame(draw);
      };
      current.frame = requestAnimationFrame(draw);
    })();
  }, [shown]);

  useEffect(() => {
    const element = frame.current;
    if (!spreadOnView || !dark || !element || touched.current) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let wait = 0;
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(wait);
      if (entry.intersectionRatio < 0.7) return;
      // Long enough to see the light screen first. Scrolling past cancels it.
      wait = window.setTimeout(() => {
        observer.disconnect();
        if (touched.current) return;
        touched.current = true;
        spread(THEME_BUTTON);
      }, 900);
    }, { threshold: [0, 0.7] });
    observer.observe(element);
    return () => { clearTimeout(wait); observer.disconnect(); };
  }, [dark, spread, spreadOnView]);

  // Loads the other picture and readies the ink while the pointer is on its way.
  const arm = () => {
    setArmed(true);
    warmInk();
  };
  const next = other(target);
  return (
    <figure className={styles.shot} data-product-media={name} data-shown-theme={shown}>
      <div className={styles.frame} ref={frame}>
        <ProductImage {...media} fullSrc={shown === "dark" ? dark : undefined} sizes={sizes} priority={priority}>
          {dark && armed && (
            <Image
              ref={darkImage}
              src={dark}
              alt=""
              width={media.width}
              height={media.height}
              sizes={sizes}
              quality={90}
              loading="eager"
              className={styles.dark}
              data-visible={shown === "dark"}
            />
          )}
          {dark && <canvas ref={canvas} className={styles.ink} aria-hidden="true" />}
        </ProductImage>
      </div>
      {(caption || dark) && (
        <div className={styles.foot} data-centered={!caption}>
          {caption && <figcaption>{media.caption}</figcaption>}
          {dark && (
            <button
              type="button"
              className={styles.theme}
              aria-label={`See it in ${next}: ${media.title.toLowerCase()}`}
              onPointerEnter={arm}
              onFocus={arm}
              onClick={(event) => {
                touched.current = true;
                const button = event.currentTarget.getBoundingClientRect();
                const area = frame.current!.getBoundingClientRect();
                spread({
                  x: Math.min(0.97, Math.max(0.03, (button.left + button.width / 2 - area.left) / area.width)),
                  y: 0.97,
                });
              }}
            >
              {next === "dark" ? <Moon size={15} aria-hidden="true" /> : <Sun size={15} aria-hidden="true" />}
              {next === "dark" ? "See it in dark" : "See it in light"}
            </button>
          )}
        </div>
      )}
    </figure>
  );
}
