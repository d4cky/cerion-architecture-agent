import { composedLutBytes, curveToLut } from "./curve";
import { HSL_BANDS, HSL_BAND_HUES } from "./types";
import type { Adjustments, Curves, EditRecipe, HslShifts } from "./types";

// WebGL preview/flatten pipeline. One fragment shader applies, in order:
//   exposure -> temperature/tint -> contrast -> tone (hi/sh/wh/bl)
//   -> global hue -> per-band HSL -> vibrance/saturation -> per-channel curves.
// When a mask texture is bound the adjusted result is blended back over the
// original by the mask's alpha (so edits apply only inside the selection).

const VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_img;
uniform sampler2D u_lut;     // 256x1 RGBA, per-channel composed curve
uniform sampler2D u_mask;    // 256-ignored; alpha selection
uniform bool u_hasMask;
uniform bool u_invertMask;

uniform float u_exposure;
uniform float u_temperature;
uniform float u_tint;
uniform float u_contrast;
uniform float u_highlights;
uniform float u_shadows;
uniform float u_whites;
uniform float u_blacks;
uniform float u_vibrance;
uniform float u_saturation;
uniform float u_hue;          // radians

uniform float u_bandH[8];     // hue shift per band (-1..1)
uniform float u_bandS[8];
uniform float u_bandL[8];
uniform float u_bandHue[8];   // band center hue (0..1)

vec3 rgb2hsl(vec3 c) {
  float maxc = max(max(c.r, c.g), c.b);
  float minc = min(min(c.r, c.g), c.b);
  float l = (maxc + minc) * 0.5;
  float h = 0.0, s = 0.0;
  float d = maxc - minc;
  if (d > 0.00001) {
    s = l > 0.5 ? d / (2.0 - maxc - minc) : d / (maxc + minc);
    if (maxc == c.r) h = (c.g - c.b) / d + (c.g < c.b ? 6.0 : 0.0);
    else if (maxc == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h /= 6.0;
  }
  return vec3(h, s, l);
}
float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0/6.0) return p + (q - p) * 6.0 * t;
  if (t < 1.0/2.0) return q;
  if (t < 2.0/3.0) return p + (q - p) * (2.0/3.0 - t) * 6.0;
  return p;
}
vec3 hsl2rgb(vec3 hsl) {
  float h = hsl.x, s = hsl.y, l = hsl.z;
  if (s < 0.00001) return vec3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return vec3(hue2rgb(p, q, h + 1.0/3.0), hue2rgb(p, q, h), hue2rgb(p, q, h - 1.0/3.0));
}

void main() {
  vec4 src = texture2D(u_img, v_uv);
  vec3 col = src.rgb;

  // Exposure (stops-ish).
  col *= pow(2.0, u_exposure);

  // White balance: temperature warms R / cools B; tint shifts G<->magenta.
  col.r += u_temperature;
  col.b -= u_temperature;
  col.g -= u_tint;
  col = clamp(col, 0.0, 1.0);

  // Contrast around mid-gray.
  col = clamp((col - 0.5) * (1.0 + u_contrast) + 0.5, 0.0, 1.0);

  // Tonal regions by luminance.
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col += u_highlights * smoothstep(0.5, 1.0, lum);
  col += u_shadows * (1.0 - smoothstep(0.0, 0.5, lum));
  col += u_whites * smoothstep(0.7, 1.0, lum);
  col += u_blacks * (1.0 - smoothstep(0.0, 0.3, lum));
  col = clamp(col, 0.0, 1.0);

  vec3 hsl = rgb2hsl(col);

  // Global hue rotate.
  hsl.x = fract(hsl.x + u_hue / 6.2831853);

  // Per-band HSL: weight each band by hue proximity.
  float hueDeg = hsl.x;
  for (int i = 0; i < 8; i++) {
    float dist = abs(hueDeg - u_bandHue[i]);
    dist = min(dist, 1.0 - dist);             // wrap-around
    float w = max(0.0, 1.0 - dist / 0.0833);  // ~30deg falloff
    w *= hsl.y;                                // only affect saturated pixels
    hsl.x = fract(hsl.x + u_bandH[i] * 0.083 * w);
    hsl.y = clamp(hsl.y + u_bandS[i] * w, 0.0, 1.0);
    hsl.z = clamp(hsl.z + u_bandL[i] * w, 0.0, 1.0);
  }

  // Saturation + vibrance (vibrance protects already-saturated pixels).
  hsl.y = clamp(hsl.y * (1.0 + u_saturation), 0.0, 1.0);
  hsl.y = clamp(hsl.y + u_vibrance * (1.0 - hsl.y), 0.0, 1.0);

  col = hsl2rgb(hsl);

  // Per-channel curves via LUT.
  col.r = texture2D(u_lut, vec2(col.r, 0.5)).r;
  col.g = texture2D(u_lut, vec2(col.g, 0.5)).g;
  col.b = texture2D(u_lut, vec2(col.b, 0.5)).b;

  // Mask blend.
  if (u_hasMask) {
    float m = texture2D(u_mask, v_uv).a;
    if (u_invertMask) m = 1.0 - m;
    col = mix(src.rgb, col, m);
  }

  gl_FragColor = vec4(col, src.a);
}`;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error("shader compile failed: " + log);
  }
  return sh;
}

/** Build the 256x1 RGBA LUT texture bytes from the curve set. */
function buildLutBytes(curves: Curves): Uint8Array {
  const rgb = curveToLut(curves.rgb);
  const r = composedLutBytes(rgb, curveToLut(curves.r));
  const g = composedLutBytes(rgb, curveToLut(curves.g));
  const b = composedLutBytes(rgb, curveToLut(curves.b));
  const out = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    out[i * 4] = r[i];
    out[i * 4 + 1] = g[i];
    out[i * 4 + 2] = b[i];
    out[i * 4 + 3] = 255;
  }
  return out;
}

// Normalize slider value into shader range.
const n100 = (v: number) => v / 100;

export class EditorRenderer {
  private gl: WebGLRenderingContext;
  private prog: WebGLProgram;
  private imgTex: WebGLTexture;
  private lutTex: WebGLTexture;
  private maskTex: WebGLTexture | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  readonly width: number;
  readonly height: number;

  constructor(public canvas: HTMLCanvasElement, source: TexImageSource, width: number, height: number) {
    this.width = width;
    this.height = height;
    canvas.width = width;
    canvas.height = height;
    const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, premultipliedAlpha: false });
    if (!gl) throw new Error("WebGL unavailable");
    this.gl = gl;

    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error("program link failed: " + gl.getProgramInfoLog(prog));
    }
    this.prog = prog;
    gl.useProgram(prog);

    // Fullscreen triangle pair.
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    this.imgTex = this.makeTex();
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    this.lutTex = this.makeTex();

    const names = [
      "u_img", "u_lut", "u_mask", "u_hasMask", "u_invertMask",
      "u_exposure", "u_temperature", "u_tint", "u_contrast",
      "u_highlights", "u_shadows", "u_whites", "u_blacks",
      "u_vibrance", "u_saturation", "u_hue",
      "u_bandH", "u_bandS", "u_bandL", "u_bandHue",
    ];
    for (const nm of names) this.uniforms[nm] = gl.getUniformLocation(prog, nm);
  }

  private makeTex(): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  /** Upload (or replace) the mask selection texture. */
  setMask(source: TexImageSource | null) {
    const gl = this.gl;
    if (!source) {
      this.maskTex = null;
      return;
    }
    if (!this.maskTex) this.maskTex = this.makeTex();
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }

  render(recipe: EditRecipe) {
    const gl = this.gl;
    const a: Adjustments = recipe.adjustments;
    gl.useProgram(this.prog);

    // LUT texture.
    const lutBytes = buildLutBytes(recipe.curves);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, lutBytes);
    gl.uniform1i(this.uniforms.u_lut, 1);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.imgTex);
    gl.uniform1i(this.uniforms.u_img, 0);

    const hasMask = !!(this.maskTex && recipe.mask);
    gl.uniform1i(this.uniforms.u_hasMask, hasMask ? 1 : 0);
    gl.uniform1i(this.uniforms.u_invertMask, recipe.mask?.invert ? 1 : 0);
    if (hasMask) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
      gl.uniform1i(this.uniforms.u_mask, 2);
    }

    gl.uniform1f(this.uniforms.u_exposure, n100(a.exposure));
    gl.uniform1f(this.uniforms.u_temperature, n100(a.temperature) * 0.4);
    gl.uniform1f(this.uniforms.u_tint, n100(a.tint) * 0.4);
    gl.uniform1f(this.uniforms.u_contrast, n100(a.contrast));
    gl.uniform1f(this.uniforms.u_highlights, n100(a.highlights) * 0.3);
    gl.uniform1f(this.uniforms.u_shadows, n100(a.shadows) * 0.3);
    gl.uniform1f(this.uniforms.u_whites, n100(a.whites) * 0.3);
    gl.uniform1f(this.uniforms.u_blacks, n100(a.blacks) * 0.3);
    gl.uniform1f(this.uniforms.u_vibrance, n100(a.vibrance));
    gl.uniform1f(this.uniforms.u_saturation, n100(a.saturation));
    gl.uniform1f(this.uniforms.u_hue, (a.hue * Math.PI) / 180);

    const hsl: HslShifts = recipe.hsl;
    const H: number[] = [], S: number[] = [], L: number[] = [], C: number[] = [];
    for (const band of HSL_BANDS) {
      H.push(n100(hsl[band].h));
      S.push(n100(hsl[band].s));
      L.push(n100(hsl[band].l));
      C.push(HSL_BAND_HUES[band] / 360);
    }
    gl.uniform1fv(this.uniforms.u_bandH, H);
    gl.uniform1fv(this.uniforms.u_bandS, S);
    gl.uniform1fv(this.uniforms.u_bandL, L);
    gl.uniform1fv(this.uniforms.u_bandHue, C);

    gl.viewport(0, 0, this.width, this.height);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Snapshot the current canvas to a data URL (for before/after compare). */
  toDataURL(type = "image/png"): string {
    return this.canvas.toDataURL(type);
  }

  /** Flatten the current canvas to a PNG blob. */
  toBlob(type = "image/png", quality?: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      this.canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
        type,
        quality,
      );
    });
  }

  dispose() {
    const gl = this.gl;
    gl.deleteTexture(this.imgTex);
    gl.deleteTexture(this.lutTex);
    if (this.maskTex) gl.deleteTexture(this.maskTex);
    gl.deleteProgram(this.prog);
  }
}
