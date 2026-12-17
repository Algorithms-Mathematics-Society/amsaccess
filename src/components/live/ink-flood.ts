import { engineFor, inkPace, rgb, texture, WET } from "@/lib/ink-shader";
import { INK_EDGE, INK_LEAD, inkField } from "@/lib/ink-spread";
import { Remains } from "./remains";

// A band of wet ink that runs across every floating piece and moves with it.
// A copy of each piece in its old theme lies on top of the real one, which has
// already changed. The copy is cut away under the band, where the cut is never
// seen, so the old look meets the ink on one side and the new one on the other.

const engine = engineFor(`#version 300 es
precision highp float;
uniform sampler2D arrival;
uniform vec4 place;
uniform vec3 ink;
uniform float front;
uniform float lead;
uniform float edge;
in vec2 uv;
out vec4 colour;
${WET}
void main() {
  float age = front - texture(arrival, place.xy + uv * place.zw).r;
  float amount = wetness(age, edge) * (1.0 - smoothstep(0.0, edge * 6.0, age - lead));
  colour = vec4(ink * amount, amount);
}`);

const GRID = { width: 400, height: 250 };
const DURATION = 1600;
const BEGIN = -INK_EDGE * 5;
const END = 1 + INK_LEAD + INK_EDGE * 7;
const INK = { dark: "#15121c", light: "#e8e2f4" };
export type Theme = keyof typeof INK;

type Cover = {
  element: HTMLElement;
  ghost: HTMLElement;
  remains: Remains;
  surface: HTMLCanvasElement;
  target: CanvasRenderingContext2D;
  place: [number, number, number, number];
};

/** The piece as it looks now: inert, silent, and not animating. */
function ghostOf(element: HTMLElement, theme: Theme): HTMLElement {
  const ghost = element.cloneNode(true) as HTMLElement;
  for (const name of ["data-piece", "role", "aria-label", "style"]) ghost.removeAttribute(name);
  ghost.dataset.ghost = "";
  ghost.dataset.theme = theme;
  ghost.inert = true;
  ghost.setAttribute("aria-hidden", "true");
  for (const marked of ghost.querySelectorAll("[id]:not(svg [id])")) marked.removeAttribute("id");
  for (const live of ghost.querySelectorAll("[aria-live]")) live.removeAttribute("aria-live");
  // A copy starts with fresh form values and at the top of its scroll areas.
  const fields = element.querySelectorAll<HTMLSelectElement | HTMLTextAreaElement>("select, textarea");
  ghost.querySelectorAll<HTMLSelectElement | HTMLTextAreaElement>("select, textarea").forEach((field, i) => {
    field.value = fields[i].value;
  });
  return ghost;
}
function matchScroll(element: HTMLElement, ghost: HTMLElement) {
  const copies = ghost.querySelectorAll<HTMLElement>("*");
  element.querySelectorAll<HTMLElement>("*").forEach((node, i) => {
    if (node.scrollTop || node.scrollLeft) copies[i]?.scrollTo(node.scrollLeft, node.scrollTop);
  });
}

export class InkFlood {
  private frame = 0;
  private last = 0;
  private share = 0;
  private direction: 1 | -1 = 1;

  private constructor(
    private covers: Cover[],
    private field: WebGLTexture,
    private to: Theme,
    private done: (landed: Theme) => void,
  ) {}

  /** Compiles the shader ahead of the first press. */
  static warm() {
    engine();
  }

  /** `origin` is a point in the scene, in its own layout pixels. Null without WebGL 2. */
  static start(scene: HTMLElement, origin: { x: number; y: number }, to: Theme, done: (landed: Theme) => void): InkFlood | null {
    const shared = engine();
    if (!shared) return null;
    const from: Theme = to === "dark" ? "light" : "dark";
    const width = scene.offsetWidth, height = scene.offsetHeight;
    const field = inkField(GRID.width, GRID.height, origin.x / width, origin.y / height);
    const zoom = scene.getBoundingClientRect().width / width || 1;
    const sharpness = Math.min((window.devicePixelRatio || 1) * Math.min(1, zoom), 1.5);
    // Measure everything first, then change the page once.
    const covers = [...scene.querySelectorAll<HTMLElement>("[data-piece]")].map((element): Cover => {
      const box = { x: element.offsetLeft, y: element.offsetTop, width: element.offsetWidth, height: element.offsetHeight };
      const surface = document.createElement("canvas");
      surface.width = Math.round(box.width * sharpness);
      surface.height = Math.round(box.height * sharpness);
      surface.setAttribute("aria-hidden", "true");
      surface.dataset.ink = "";
      return {
        element,
        ghost: ghostOf(element, from),
        remains: new Remains(field, box, { width, height }),
        surface,
        target: surface.getContext("2d")!,
        place: [box.x / width, box.y / height, box.width / width, box.height / height],
      };
    });
    for (const { element, ghost, surface } of covers) {
      element.dataset.theme = from;
      const real = [...element.children];
      element.append(ghost, surface);
      if (real.length) matchScroll(element, ghost);
    }
    const { gl } = shared;
    const uploaded = texture(gl, 0, () =>
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.width, field.height, 0, gl.RED, gl.FLOAT, field.arrival));
    const flood = new InkFlood(covers, uploaded, to, done);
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
      cover.ghost.remove();
      delete cover.element.dataset.theme;
    }
  }

  private step = (now: number) => {
    // The real pieces change under their copies, one per frame, nearest first.
    const waiting = this.covers.find((cover) => cover.element.dataset.theme !== this.to);
    if (waiting) waiting.element.dataset.theme = this.to;

    // A long frame slows the ink down instead of making it jump.
    const elapsed = this.last ? Math.min(now - this.last, 50) : 0;
    this.last = now;
    this.share += (this.direction * elapsed) / DURATION;
    if ((this.share >= 1 && !waiting) || this.share < 0) {
      this.done(this.share >= 1 ? this.to : this.from());
      this.clear();
      return;
    }
    this.frame = requestAnimationFrame(this.step);
    const shared = engine();
    if (!shared) return;
    const { canvas, gl, uniform } = shared;
    const front = BEGIN + inkPace(this.share) * (END - BEGIN);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.field);
    gl.uniform1i(uniform("arrival"), 0);
    gl.uniform3fv(uniform("ink"), rgb(INK[this.to]));
    gl.uniform1f(uniform("edge"), INK_EDGE);
    gl.uniform1f(uniform("lead"), INK_LEAD);
    gl.uniform1f(uniform("front"), front);
    const widest = Math.max(...this.covers.map((cover) => cover.surface.width));
    const tallest = Math.max(...this.covers.map((cover) => cover.surface.height));
    if (canvas.width < widest || canvas.height < tallest)
      Object.assign(canvas, { width: Math.max(canvas.width, widest), height: Math.max(canvas.height, tallest) });

    for (const { surface, target, place, remains, ghost } of this.covers) {
      // Cut the copy in the middle of the band, where the ink is solid.
      const cut = remains.after(front - INK_LEAD * 0.55);
      if (cut !== null) ghost.style.clipPath = cut;
      gl.viewport(0, canvas.height - surface.height, surface.width, surface.height);
      gl.uniform4fv(uniform("place"), place);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      target.globalCompositeOperation = "copy";
      target.drawImage(canvas, 0, 0, surface.width, surface.height, 0, 0, surface.width, surface.height);
    }
  };
}
