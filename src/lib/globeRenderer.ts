/**
 * Drawing the globe with WebGL2 (handoff v7, engine.js: the GL part of HexGlobe). No libraries. It knows textures, the
 * instance list and the view; it does not know where the waves come from.
 */
import { BEVEL_VERTS, FB, FLAT_VERTS, FS, RING_VERTS, VB, VS } from './globeShaders';
import { BASE } from './globeCurves';
import { ROW, ROWS } from './globeTextures';
import { ENTRY } from './globeHang';
import type { GlobeShared } from '../types/GlobeShared';
import type { DrawInput } from '../types/GlobeDrawInput';

interface Prog {
  p: WebGLProgram;
  u: Record<string, WebGLUniformLocation | null>;
}


/** Numbers per drawn instance, and entries per row of the list texture. */
const PER = 5;
const HANG_ROW = 1024;
/** The ring around the selected hexagon: a white line with a dark edge, so it reads on sea, snow and orange alike. */
const RING = [
  { from: -1, to: 4, ink: [0.07, 0.07, 0.07, 0.8] },
  { from: 0, to: 2.75, ink: [0.957, 0.973, 0.984, 1] },
] as const;

export class GlobeRenderer {
  private gl: WebGL2RenderingContext;
  private p: Prog;
  private pb: Prog;
  private tex: Record<'corners' | 'a' | 'b' | 'dirs' | 'tint' | 'mid' | 'hang', WebGLTexture>;
  private vao: WebGLVertexArrayObject;
  private empty: WebGLVertexArrayObject;
  private buf: WebGLBuffer;
  /** Per instance: the four words of id (slot and mode, lists before, after, both) and the colour cell. */
  private ids = new Uint32Array(PER * 80000);
  private list: Uint32Array = new Uint32Array(0);
  /** Cells drawn in the last frame. */
  count = 0;
  /** How many of them have a real bevel (levels 2 to 5). */
  bevelled = 0;
  /** Size of the globe on screen in CSS pixels, for dragging and picking. */
  geo = { s: 1, vw: 1, vh: 1 };

  static create(cv: HTMLCanvasElement, shared: GlobeShared): GlobeRenderer | null {
    const gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: false });
    return gl ? new GlobeRenderer(cv, gl, shared) : null;
  }

  private constructor(
    private cv: HTMLCanvasElement,
    gl: WebGL2RenderingContext,
    private shared: GlobeShared,
  ) {
    this.gl = gl;
    const sh = (t: number, s: string) => {
      const x = gl.createShader(t)!;
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) ?? 'shader');
      return x;
    };
    const prog = (a: string, b: string): Prog => {
      const p = gl.createProgram()!;
      gl.attachShader(p, sh(gl.VERTEX_SHADER, a));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, b));
      gl.linkProgram(p);
      const u: Prog['u'] = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
        const n = gl.getActiveUniform(p, i)!.name;
        u[n] = gl.getUniformLocation(p, n);
      }
      return { p, u };
    };
    this.p = prog(VS, FS);
    this.pb = prog(VB, FB);
    const tex = (w: number, h: number, d: Float32Array | null) => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, d);
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      return t;
    };
    const c = shared.corners;
    this.tex = {
      corners: tex(c.width, c.height, c.data),
      a: tex(ROW, ROWS, null),
      b: tex(ROW, ROWS, null),
      dirs: tex(ROW, ROWS, null),
      tint: tex(ROW, ROWS, null),
      mid: tex(ROW, ROWS, shared.mid),
      hang: tex(HANG_ROW, 1, null),
    };
    this.vao = gl.createVertexArray()!;
    gl.bindVertexArray(this.vao);
    this.buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    for (const k of [0, 1]) {
      gl.enableVertexAttribArray(k);
      gl.vertexAttribDivisor(k, 1);
    }
    this.from(0);
    this.empty = gl.createVertexArray()!;
  }

  /** The next drawing starts at this instance (the buffer must be bound). */
  private from(first: number): void {
    for (const k of [0, 1]) this.gl.vertexAttribIPointer(k, k ? 1 : 4, this.gl.UNSIGNED_INT, PER * 4, first * PER * 4 + k * 16);
  }

  /** Uploads one of the per-cell textures. */
  send(which: 'a' | 'b' | 'dirs' | 'tint', d: Float32Array): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.tex[which]);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, ROWS, gl.RGBA, gl.FLOAT, d);
  }

  setList(list: Uint32Array): void {
    this.list = list;
    if (this.ids.length < (list.length / ENTRY) * PER) this.ids = new Uint32Array((list.length / ENTRY) * PER + 8000);
  }

  /** Uploads the surface lists: 1,024 entries of four numbers per row. */
  setHang(lists: Float32Array): void {
    const gl = this.gl;
    const h = Math.max(1, Math.ceil(lists.length / (HANG_ROW * 4)));
    const d = new Float32Array(h * HANG_ROW * 4);
    d.set(lists);
    gl.bindTexture(gl.TEXTURE_2D, this.tex.hang);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, HANG_ROW, h, 0, gl.RGBA, gl.FLOAT, d);
  }

  /** The turn of the globe as a 3 x 3 matrix (columns). */
  static rot(lon: number, lat: number): number[] {
    const a = (-lon * Math.PI) / 180 - Math.PI / 2;
    const b = (lat * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    return [ca, sb * sa, -cb * sa, 0, cb, sb, sa, -sb * ca, cb * ca];
  }

  /** Draws one frame. Returns false while the canvas has no real width. */
  draw(d: DrawInput): boolean {
    const gl = this.gl, cv = this.cv;
    const w0 = cv.clientWidth, h0 = cv.clientHeight;
    if (w0 < 40) return false;
    const W = Math.round(w0 * d.ratio), H = Math.round(h0 * d.ratio);
    if (cv.width !== W || cv.height !== H) {
      cv.width = W;
      cv.height = H;
    }
    const M = GlobeRenderer.rot(d.view.lon, d.view.lat);
    const P = this.shared.P, m = this.list, I = this.ids;
    // The larger hexagons first (with a real bevel), then the smallest ones, the land and the triangles.
    const small = this.shared.slots.level[6] * 6;
    const { tri, triAt } = this.shared.slots;
    let n = 0;
    const zx = M[2]!, zy = M[5]!, zz = M[8]!;
    for (const big of [true, false]) {
      for (let i = 0; i < m.length; i += ENTRY) {
        const w0 = m[i + 1]!, md = (w0 >>> 20) & 7, at = w0 & 1048575;
        if ((at < small || (at >= tri * 6 && at < triAt[1]!)) !== big || (d.mix >= 1 && (md === 1 || md === 3))) continue;
        const v = m[i]! * 3;
        if (P[v]! * zx + P[v + 1]! * zy + P[v + 2]! * zz > d.cull) {
          for (let k = 0; k < PER; k++) I[n * PER + k] = m[i + 1 + k]!;
          n++;
        }
      }
      if (big) this.bevelled = n;
    }
    this.count = n;
    // The marked hexagons once more at the end, for their rings; not on the far side of the globe.
    let rings = 0;
    for (const i of d.marks) {
      const v = m[i]! * 3, md = (m[i + 1]! >>> 20) & 7;
      if ((d.mix >= 1 && (md === 1 || md === 3)) || P[v]! * zx + P[v + 1]! * zy + P[v + 2]! * zz < 0.02) continue;
      for (let k = 0; k < PER; k++) I[(n + rings) * PER + k] = m[i + 1 + k]!;
      rings++;
    }
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    const s = Math.min(w0, h0 * (d.view.fit || 1)), vw = w0 / s, vh = h0 / s;
    this.geo = { s, vw, vh };
    const pan = [d.view.cx, d.view.cy] as const;
    gl.useProgram(this.pb.p);
    gl.bindVertexArray(this.empty);
    gl.uniform4f(this.pb.u.view!, vw, vh, d.view.zoom, 0);
    gl.uniform2f(this.pb.u.pan!, pan[0], pan[1]);
    gl.uniform2f(this.pb.u.px!, W, H);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const u = this.p.u;
    gl.useProgram(this.p.p);
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, I.subarray(0, (n + rings) * PER), gl.DYNAMIC_DRAW);
    (['corners', 'a', 'b', 'dirs', 'tint', 'mid', 'hang'] as const).forEach((k, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, this.tex[k]);
      gl.uniform1i(u[k]!, i);
    });
    gl.activeTexture(gl.TEXTURE0);
    gl.uniformMatrix3fv(u.rot!, false, M);
    gl.uniform4f(u.view!, vw, vh, d.view.zoom, 0);
    gl.uniform2f(u.pan!, pan[0], pan[1]);
    gl.uniform1f(u.mixAB!, d.mix);
    gl.uniform1f(u.time!, d.time);
    gl.uniform1f(u.motion!, d.motion ? 1 : 0);
    gl.uniform1f(u.rock!, d.rock);
    gl.uniform1f(u.tilt!, d.rock ? 1 : 0);
    gl.uniform1f(u.base!, BASE);
    const L = Math.hypot(-0.45, 0.62, 0.62);
    gl.uniform3f(u.sun!, -0.45 / L, 0.62 / L, 0.62 / L);
    gl.uniform3i(u.triAt!, tri * 6, triAt[0]!, small);
    this.from(0);
    if (this.bevelled) gl.drawArraysInstanced(gl.TRIANGLES, 0, BEVEL_VERTS, this.bevelled);
    this.from(this.bevelled);
    if (n > this.bevelled) gl.drawArraysInstanced(gl.TRIANGLES, 0, FLAT_VERTS, n - this.bevelled);
    if (rings) this.rings(n, rings, 2 / (s * d.view.zoom));
    return true;
  }

  /** The rings: solid where they can be seen, faint where a higher hexagon stands in front. `px`: one CSS pixel. */
  private rings(first: number, count: number, px: number): void {
    const gl = this.gl, u = this.p.u;
    this.from(first);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const hidden of [true, false]) {
      gl.depthFunc(hidden ? gl.GREATER : gl.LEQUAL);
      for (const { from, to, ink } of RING) {
        gl.uniform3f(u.ring!, from * px, to * px, 0.002);
        gl.uniform4f(u.ink!, ink[0], ink[1], ink[2], ink[3] * (hidden ? 0.3 : 1));
        gl.drawArraysInstanced(gl.TRIANGLES, BEVEL_VERTS, RING_VERTS, count);
      }
    }
    gl.depthMask(true);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
