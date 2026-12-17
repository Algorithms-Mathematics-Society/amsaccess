// The motion behind the floating workspace. One frame loop moves every piece,
// and it only writes transforms and opacity, so nothing is laid out or painted
// again while the pieces drift.

export type Flight = {
  /** Where the piece sits in the air, relative to its place in the window. */
  x: number;
  y: number;
  z: number;
  /** Larger pieces move less, so they feel heavier. */
  weight: number;
  /** Order of arrival. */
  order: number;
};

type Spring = { at: number; speed: number };
type Piece = { element: HTMLElement; flight: Flight; phase: number; held: Spring; kick: Spring; apart: Spring; heldTo: number };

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
  private paused = false;
  private eyes: ((x: number, y: number) => void) | null = null;

  constructor(private scene: HTMLElement, private still: boolean) {}

  add(id: string, element: HTMLElement, flight: Flight) {
    this.pieces.set(id, {
      element, flight, phase: flight.order * 1.7, held: spring(), kick: spring(), apart: spring(), heldTo: 0,
    });
  }
  remove(id: string) {
    this.pieces.delete(id);
  }

  start() {
    if (this.frame || this.paused || !this.visible) return;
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
  /** Holds every piece where it is, while the theme spreads across the scene. */
  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) this.stop();
    else this.start();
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
      const { flight, phase } = piece;
      pull(piece.held, piece.heldTo, 90, 15, dt);
      pull(piece.kick, 0, 120, 9, dt);
      // Pieces leave the window one after another, and settle back the same way.
      if (t - this.apartSince > flight.order * 0.07) pull(piece.apart, this.apartTo, 34, 9.5, dt);
      const air = piece.apart.at;
      loose += air / this.pieces.size;
      const drift = air * (1 - Math.min(1, piece.held.at));
      const sway = 9 / flight.weight;
      const near = flight.z / 60;
      const x = flight.x * air + Math.cos(t * 0.43 + phase) * sway * 0.45 * drift + px * near * 9 * air;
      const y = flight.y * air + Math.sin(t * 0.61 + phase) * sway * drift + py * near * 6 * air;
      const z = flight.z * air + piece.held.at * 26 * air + piece.kick.at * air;
      const rx = Math.sin(t * 0.5 + phase * 1.3) * 0.55 * drift;
      const ry = Math.cos(t * 0.37 + phase) * 0.7 * drift;
      piece.element.style.transform =
        `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,${z.toFixed(2)}px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg)`;
    }
    this.scene.style.transform = `rotateX(${(-py * 3.2 * loose).toFixed(3)}deg) rotateY(${(px * 4.2 * loose).toFixed(3)}deg)`;
  };
}
