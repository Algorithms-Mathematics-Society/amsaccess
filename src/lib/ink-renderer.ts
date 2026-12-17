import { INK_EDGE, INK_LEAD, type InkField } from "./ink-spread";

// One shared WebGL canvas draws every stain, because browsers allow only a
// few live contexts per page. Each frame is copied to the screen's own canvas.

const VERTEX = `#version 300 es
in vec2 corner;
out vec2 uv;
void main() {
  uv = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D arrival;
uniform sampler2D picture;
uniform vec3 ink;
uniform float front;
uniform float lead;
uniform float edge;
in vec2 uv;
out vec4 colour;
void main() {
  float reached = front - texture(arrival, uv).r;
  float wet = smoothstep(0.0, edge, reached);
  float developed = smoothstep(0.0, edge * 2.2, reached - lead);
  colour = vec4(mix(ink, texture(picture, uv).rgb, developed) * wet, wet);
}`;

type Shared = { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; uniform: (name: string) => WebGLUniformLocation | null };
let shared: Shared | null = null;

function context(): Shared | null {
  if (shared && !shared.gl.isContextLost()) return shared;
  shared = null;
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, "corner");
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  shared = { canvas, gl, uniform: (name) => gl.getUniformLocation(program, name) };
  return shared;
}

export type InkRenderer = { draw: (time: number) => void; dispose: () => void };

/** Prepares everything up front, so a frame is one draw call. Null without WebGL 2. */
export function inkRenderer(surface: HTMLCanvasElement, image: HTMLImageElement, field: InkField, ink: string): InkRenderer | null {
  const target = surface.getContext("2d");
  const engine = context();
  if (!target || !engine) return null;
  const { canvas, gl, uniform } = engine;
  const { width, height } = surface;

  // The browser scales the picture, so the last ink frame matches the real image.
  const scaled = Object.assign(document.createElement("canvas"), { width, height });
  const scaler = scaled.getContext("2d")!;
  scaler.imageSmoothingQuality = "high";
  scaler.drawImage(image, 0, 0, width, height);

  const texture = (unit: number, upload: () => void) => {
    const created = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, created);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    upload();
    return created;
  };
  const textures = [
    texture(0, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, field.width, field.height, 0, gl.RED, gl.FLOAT, field.arrival)),
    texture(1, () => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scaled)),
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
    gl.uniform3fv(uniform("ink"), [1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16) / 255));
    gl.uniform1f(uniform("lead"), INK_LEAD);
    gl.uniform1f(uniform("edge"), INK_EDGE);
    gl.uniform1f(uniform("front"), time * (1 + INK_LEAD + INK_EDGE * 2.2));
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    target.globalCompositeOperation = "copy";
    target.drawImage(canvas, 0, 0);
  };
  return { draw, dispose: () => textures.forEach((item) => gl.deleteTexture(item)) };
}
