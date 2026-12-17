// Shared by the screenshots and the live workspace, so both use the same ink.

export const VERTEX = `#version 300 es
in vec2 corner;
out vec2 uv;
void main() {
  uv = vec2(corner.x, 1.0 - corner.y);
  gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
}`;

/** How much ink there is at a point the front reached `age` ago.
 * The body has a crisp edge. Ahead of it, paper draws a thin wash of ink. */
export const WET = `
float wetness(float age, float edge) {
  float body = smoothstep(0.0, edge, age);
  float wash = smoothstep(-edge * 4.5, edge, age) * 0.16;
  return max(body, wash * wash * 6.0);
}`;

export type Engine = {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  uniform: (name: string) => WebGLUniformLocation | null;
};

/** Browsers allow only a few live contexts per page, so each shader gets one
 * canvas for the whole page and its frames are copied to where they belong. */
export function engineFor(fragment: string): () => Engine | null {
  let shared: Engine | null = null;
  return () => {
    if (shared && !shared.gl.isContextLost()) return shared;
    shared = null;
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { premultipliedAlpha: true, antialias: false, depth: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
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
    const places = new Map<string, WebGLUniformLocation | null>();
    const uniform = (name: string) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
      return places.get(name)!;
    };
    shared = { canvas, gl, uniform };
    return shared;
  };
}

export function texture(gl: WebGL2RenderingContext, unit: number, upload: () => void): WebGLTexture {
  const created = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, created);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  upload();
  return created;
}

export function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
}

/** Time along the spread for a given share of its duration: the drop lands
 * softly, runs, then creeps to the corners without ever stopping dead. */
export function inkPace(share: number): number {
  const p = Math.min(1, Math.max(0, share));
  const run = 1 - (1 - p) ** 1.9;
  const land = Math.min(1, p / 0.14);
  return run * (0.35 + 0.65 * land * land * (3 - 2 * land));
}
