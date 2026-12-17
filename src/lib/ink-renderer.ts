import { INK_EDGE, INK_LEAD, type InkField } from "./ink-spread";
import { engineFor, rgb, texture, WET } from "./ink-shader";

const engine = engineFor(`#version 300 es
precision highp float;
uniform sampler2D arrival;
uniform sampler2D picture;
uniform vec3 ink;
uniform float front;
uniform float lead;
uniform float edge;
in vec2 uv;
out vec4 colour;
${WET}
void main() {
  float age = front - texture(arrival, uv).r;
  float wet = wetness(age, edge);
  // The picture develops softly inside the ink, darkest parts last.
  float developed = smoothstep(0.0, edge * 5.0, age - lead);
  colour = vec4(mix(ink, texture(picture, uv).rgb, developed) * wet, wet);
}`);

export type InkRenderer = { draw: (time: number) => void; dispose: () => void };

/** Compiles the shader ahead of the first press. */
export function warmInk(): void {
  engine();
}

/** Prepares everything up front, so a frame is one draw call. Null without WebGL 2. */
export function inkRenderer(surface: HTMLCanvasElement, image: HTMLImageElement, field: InkField, ink: string): InkRenderer | null {
  const target = surface.getContext("2d");
  const shared = engine();
  if (!target || !shared) return null;
  const { canvas, gl, uniform } = shared;
  const { width, height } = surface;

  // The browser scales the picture, so the last ink frame matches the real image.
  const scaled = Object.assign(document.createElement("canvas"), { width, height });
  const scaler = scaled.getContext("2d")!;
  scaler.imageSmoothingQuality = "high";
  scaler.drawImage(image, 0, 0, width, height);

  const textures = [
    texture(gl, 0, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.width, field.height, 0, gl.RED, gl.FLOAT, field.arrival)),
    texture(gl, 1, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scaled)),
  ];

  const draw = (time: number) => {
    if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
    gl.viewport(0, 0, width, height);
    // Another screen may have used the shared context since the last frame.
    textures.forEach((item, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, item);
    });
    gl.uniform1i(uniform("arrival"), 0);
    gl.uniform1i(uniform("picture"), 1);
    gl.uniform3fv(uniform("ink"), rgb(ink));
    gl.uniform1f(uniform("lead"), INK_LEAD);
    gl.uniform1f(uniform("edge"), INK_EDGE);
    // Starts before the wash and ends once the last corner has fully developed.
    gl.uniform1f(uniform("front"), -INK_EDGE * 5 + time * (1 + INK_LEAD + INK_EDGE * 10));
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    target.globalCompositeOperation = "copy";
    target.drawImage(canvas, 0, 0);
  };
  return { draw, dispose: () => textures.forEach((item) => gl.deleteTexture(item)) };
}
