"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { productLoops, type ProductLoopKey } from "@/app/(marketing)/product/product-loops";
import styles from "./ProductLoop.module.css";

/** The films that are in view and not paused, in the order they arrived. Two side by side take turns. */
const inView: HTMLVideoElement[] = [];

function start(video: HTMLVideoElement) {
  for (const other of inView) if (other !== video) other.pause();
  // A refused play (battery saver, for example) leaves the still picture in place.
  video.play().catch(() => undefined);
}
function enter(video: HTMLVideoElement) {
  if (!inView.includes(video)) inView.push(video);
  if (inView.every((other) => other.paused)) start(video);
}
function leave(video: HTMLVideoElement) {
  const index = inView.indexOf(video);
  if (index >= 0) inView.splice(index, 1);
  const wasPlaying = !video.paused;
  video.pause();
  if (wasPlaying && inView[0]) start(inView[0]);
}
function next(video: HTMLVideoElement) {
  const index = inView.indexOf(video);
  if (index >= 0) start(inView[(index + 1) % inView.length]);
}

/** One drawn 16:10 scene. It plays without sound while it is in view, shows its
 * first picture until then, and stays still when the visitor asks for less motion. */
export function ProductLoop({ name, sizes, priority = false, caption = true }: {
  name: ProductLoopKey;
  sizes: string;
  priority?: boolean;
  caption?: boolean;
}) {
  const { alt, caption: words, still, file = name } = productLoops[name];
  const video = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [moves, setMoves] = useState(false);
  const [paused, setPaused] = useState(false);
  const [shown, setShown] = useState(false);
  const frame = useRef<HTMLDivElement>(null);

  // The film is only requested when its place is close to the screen.
  useEffect(() => {
    const element = frame.current;
    if (still || !element) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setMoves(!calm.matches);
    change();
    calm.addEventListener("change", change);
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: "400px 0px" });
    observer.observe(element);
    return () => { calm.removeEventListener("change", change); observer.disconnect(); };
  }, [still]);

  const active = near && moves;
  useEffect(() => {
    const film = video.current;
    if (!active || !film || paused) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= 0.5) enter(film);
      else leave(film);
    }, { threshold: [0, 0.5] });
    observer.observe(film);
    return () => { observer.disconnect(); leave(film); };
  }, [active, paused]);

  return (
    <figure className={styles.shot} data-product-loop={name} data-moves={!still}>
      <div className={styles.stage}>
        <div className={styles.frame} ref={frame}>
          <Image src={`/product/loops/${file}.png`} alt={alt} width={2880} height={1800} sizes={sizes} quality={90} priority={priority} className={styles.image} />
          {active && (
            <video ref={video} src={`/product/loops/${file}.mp4`} className={styles.film} data-shown={shown} muted playsInline preload="auto" aria-hidden="true" tabIndex={-1}
              onPlaying={() => setShown(true)} onEnded={(event) => next(event.currentTarget)} />
          )}
        </div>
        {active && (
          <button type="button" className={styles.pause} aria-label={paused ? "Play this animation" : "Pause this animation"} onClick={() => setPaused(!paused)}>
            {paused ? <Play size={15} aria-hidden="true" /> : <Pause size={15} aria-hidden="true" />}
          </button>
        )}
      </div>
      {caption && <figcaption>{words}</figcaption>}
    </figure>
  );
}
