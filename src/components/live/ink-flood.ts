import { engineFor, inkPace, rgb, texture, WET } from "@/lib/ink-shader";
import { INK_EDGE, inkField, type InkField } from "@/lib/ink-spread";

// Ink that lands on every floating piece on its own, and moves with it. A piece
// changes theme at the moment it is completely covered, so the change itself is
// never seen, and the rest of the scene keeps floating throughout.

const engine = engineFor(`#version 300 es
precision highp float;
uniform sampler2D arrival;
uniform vec4 place;
uniform vec3 ink;
uniform float front;
uniform float lag;
uniform float edge;
in vec2 uv;
out vec4 colour;
${WET}
void main() {
  float age = front - texture(arrival, place.xy + uv * place.zw).r;
  float wet = wetness(age, edge);
  float dry = smoothstep(0.0, edge * 5.0, age - lag);
  float amount = wet * (1.0 - dry);
  colour = vec4(ink * amount, amount);
}`);

const GRID = { width: 400, height: 250 };
const DURATION = 1750;
const INK = { dark: "#15121c", light: "#e8e2f4" };
export type Theme = keyof typeof INK;

type Cover = {
  element: HTMLElement;
  surface: HTMLCanvasElement;
  target: CanvasRenderingContext2D;
  place: [number, number, number, number];
  box: { x: number; y: number; width: number; height: number };
  /** When the last point of this piece is covered, and how long it stays so. */
  covered: number;
  lag: number;
};

function reach(field: InkField, [x, y, w, h]: Cover["place"]): [number, number] {
  let first = 1, last = 0;
  const x1 = Math.min(field.width - 1, Math.ceil((x + w) * field.width)), y1 = Math.min(field.height - 1, Math.ceil((y + h) * field.height));
  for (let j = Math.max(0, Math.floor(y * field.height)); j <= y1; j++)
    for (let i = Math.max(0, Math.floor(x * field.width)); i <= x1; i++) {
      const value = field.arrival[j * field.width + i];
      if (value < first) first = value;
      if (value > last) last = value;
    }
  return [first, last];
}

export class InkFlood {
  private frame = 0;
  private last = 0;
  private share = 0;
  private direction: 1 | -1 = 1;
  private end: number;

  private constructor(
    private covers: Cover[],
    private field: WebGLTexture,
    private to: Theme,
    private done: (landed: Theme) => void,
  ) {
    this.end = Math.max(...covers.map((cover) => 1 + cover.lag)) + INK_EDGE * 6;
  }

  /** Compiles the shader ahead of the first press. */
  static warm() {
    engine();
  }

  /** `origin` is a point in the scene, in its own layout pixels. Null without WebGL 2. */
  static start(scene: HTMLElement, origin: { x: number; y: number }, to: Theme, done: (landed: Theme) => void): InkFlood | null {
    const shared = engine();
    if (!shared) return null;
    const width = scene.offsetWidth, height = scene.offsetHeight;
    const field = inkField(GRID.width, GRID.height, origin.x / width, origin.y / height);
    const zoom = scene.getBoundingClientRect().width / width || 1;
    const sharpness = Math.min((window.devicePixelRatio || 1) * Math.min(1, zoom), 1.5);
    const covers: Cover[] = [];
    for (const element of scene.querySelectorAll<HTMLElement>("[data-piece]")) {
      const surface = document.createElement("canvas");
      const target = surface.getContext("2d");
      if (!target) return null;
      const box = { x: element.offsetLeft, y: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight };
      surface.width = Math.round(box.width * sharpness);
      surface.height = Math.round(box.height * sharpness);
      surface.setAttribute("aria-hidden", "true");
      surface.dataset.ink = "";
      const place: Cover["place"] = [box.x / width, box.y / height, box.width / width, box.height / height];
      const [first, last] = reach(field, place);
      covers.push({ element, surface, target, place, box, covered: last + INK_EDGE, lag: last - first + INK_EDGE * 2 });
      element.append(surface);
    }
    const { gl } = shared;
    const uploaded = texture(gl, 0, () =>
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.width, field.height, 0, gl.RED, gl.FLOAT, field.arrival));
    const flood = new InkFlood(covers, uploaded, to, done);
    for (const cover of covers) cover.element.dataset.theme = to === "dark" ? "light" : "dark";
    flood.frame = requestAnimationFrame(flood.step);
    return flood;
  }

  /** Pressed again mid-way: the ink flows back the way it came. */
  turn(): Theme {
    this.direction = this.direction === 1 ? -1 : 1;
    return this.direction === 1 ? this.to : this.from();
  }
  cancel() {
    cancelAnimationFrame(this.frame);
    this.clear();
  }

  private from(): Theme {
    return this.to === "dark" ? "light" : "dark";
  }
  private clear() {
    engine()?.gl.deleteTexture(this.field);
    for (const cover of this.covers) {
      cover.surface.remove();
      delete cover.element.dataset.theme;
    }
  }

  private step = (now: number) => {
    // A long frame slows the ink down instead of making it jump.
    const elapsed = this.last ? Math.min(now - this.last, 50) : 0;
    this.last = now;
    this.share += (this.direction * elapsed) / DURATION;
    if (this.share >= 1 || this.share < 0) {
      const landed = this.share >= 1 ? this.to : this.from();
      this.done(landed);
      this.clear();
      return;
    }
    this.frame = requestAnimationFrame(this.step);
    const shared = engine();
    if (!shared) return;
    const { canvas, gl, uniform } = shared;
    const front = -INK_EDGE * 5 + inkPace(this.share) * (this.end + INK_EDGE * 5);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.uniform1i(uniform("arrival"), 0);
    gl.uniform3fv(uniform("ink"), rgb(INK[this.to]));
    gl.uniform1f(uniform("edge"), INK_EDGE);
    gl.uniform1f(uniform("front"), front);
    const widest = Math.max(...this.covers.map((cover) => cover.surface.width));
    const tallest = Math.max(...this.covers.map((cover) => cover.surface.height));
    if (canvas.width < widest || canvas.height < tallest)
      Object.assign(canvas, { width: Math.max(canvas.width, widest), height: Math.max(canvas.height, tallest) });

    let changed = false;
    for (const cover of this.covers) {
      const { surface, target, element } = cover;
      // At most one piece changes theme per frame, which spreads out the work.
      const theme = front >= cover.covered ? this.to : this.from();
      if (element.dataset.theme !== theme && !changed) {
        element.dataset.theme = theme;
        changed = true;
      }
      gl.viewport(0, canvas.height - surface.height, surface.width, surface.height);
      gl.uniform4fv(uniform("place"), cover.place);
      gl.uniform1f(uniform("lag"), cover.lag);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      target.globalCompositeOperation = "copy";
      target.drawImage(canvas, 0, 0, surface.width, surface.height, 0, 0, surface.width, surface.height);
    }
  };
}
