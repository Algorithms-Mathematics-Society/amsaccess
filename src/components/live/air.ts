// The motion behind the floating workspace. One frame loop moves every piece,
// and it only writes transforms and opacity, so nothing is laid out or painted
// again while the pieces drift.

import { pose, TILT, type Flight } from "./flight";

type Spring = { at: number; speed: number };
type Piece = { element: HTMLElement; flight: Flight; held: Spring; kick: Spring; apart: Spring; heldTo: number };

const spring = (at = 0): Spring => ({ at, speed: 0 });
function pull(s: Spring, to: number, stiffness: number, damping: number, dt: number) {
  s.speed += ((to - s.at) * stiffness - s.speed * damping) * dt;
  s.at += s.speed * dt;
}

export class Air {
  private pieces = new Map<string, Piece>();
  private frame = 0;
  private last = 0;
  private clock = 0;
  private pointer = { x: 0, y: 0 };
  private tilt = { x: spring(), y: spring() };
  private apartTo = 0;
  private apartSince = 0;
  private visible = true;
  private eyes: ((x: number, y: number) => void) | null = null;

  constructor(private scene: HTMLElement, private still: boolean) {}

  add(id: string, element: HTMLElement, flight: Flight) {
    this.pieces.set(id, {
      element, flight, held: spring(), kick: spring(), apart: spring(), heldTo: 0,
    });
  }
  remove(id: string) {
    this.pieces.delete(id);
  }

  start() {
    if (this.frame || !this.visible) return;
    this.last = 0;
    this.frame = requestAnimationFrame(this.step);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }
  setVisible(visible: boolean) {
    this.visible = visible;
    if (visible) this.start();
    else this.stop();
  }
  setApart(apart: boolean) {
    this.apartTo = apart && !this.still ? 1 : 0;
    this.apartSince = this.clock;
    this.start();
  }
  point(x: number, y: number) {
    this.pointer = { x, y };
  }
  watch(eyes: ((x: number, y: number) => void) | null) {
    this.eyes = eyes;
  }
  /** A held piece stops drifting and comes forward, so its controls stay put. */
  hold(id: string | null) {
    for (const [key, piece] of this.pieces) piece.heldTo = key === id ? 1 : 0;
  }
  /** Sends a push outward from one piece, like a drop landing in water. */
  ripple(from: string, strength = 1) {
    if (this.still) return;
    const centre = (element: HTMLElement) => ({
      x: element.offsetLeft + element.offsetWidth / 2,
      y: element.offsetTop + element.offsetHeight / 2,
    });
    const source = this.pieces.get(from);
    if (!source) return;
    const origin = centre(source.element);
    for (const piece of this.pieces.values()) {
      const here = centre(piece.element);
      const distance = Math.hypot(here.x - origin.x, here.y - origin.y);
      setTimeout(() => {
        piece.kick.speed -= (strength * 420) / piece.flight.weight;
      }, distance * 0.42);
    }
  }

  private step = (now: number) => {
    this.frame = requestAnimationFrame(this.step);
    const dt = this.last ? Math.min((now - this.last) / 1000, 1 / 30) : 1 / 60;
    this.last = now;
    this.clock += dt;
    const t = this.clock;
    pull(this.tilt.x, this.pointer.x, 30, 11, dt);
    pull(this.tilt.y, this.pointer.y, 30, 11, dt);
    let loose = 0;
    const px = this.tilt.x.at, py = this.tilt.y.at;
    this.eyes?.(px, py);

    for (const piece of this.pieces.values()) {
      const { flight } = piece;
      pull(piece.held, piece.heldTo, 90, 15, dt);
      pull(piece.kick, 0, 120, 9, dt);
      // Pieces leave the window one after another, and settle back the same way.
      const turn = this.apartTo ? flight.leave : 2 - flight.leave;
      if (t - this.apartSince > turn * 0.07) pull(piece.apart, this.apartTo, 34, 9.5, dt);
      const air = piece.apart.at;
      loose += air / this.pieces.size;
      const { x, y, z, rx, ry } = pose(flight, { time: t, air, held: piece.held.at, kick: piece.kick.at, px, py });
      piece.element.style.transform =
        `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,${z.toFixed(2)}px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)`;
    }
    // The whole workspace turns as one, so a tilt never pulls it apart.
    this.scene.style.transform = `rotateX(${(-py * TILT.x * loose).toFixed(3)}deg) rotateY(${(px * TILT.y * loose).toFixed(3)}deg)`;
  };
}
