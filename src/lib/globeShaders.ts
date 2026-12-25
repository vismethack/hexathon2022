/**
 * The WebGL2 shaders of the globe (handoff v9, engine.js, with the smooth edges, sheen and bevels of handoff v14). One
 * instanced hexagonal prism: 18 vertices for the top, 36 for the sides, and 36 more for the real bevel of the larger
 * hexagons (levels 2 to 5). The smallest ones are a few pixels wide; their bevel is drawn by the light alone.
 *
 * The top follows the rule of v9: a hexagon that touches a larger one takes the soft minimum of a list of surfaces, its
 * own first, then every surface above it; with the same softness everywhere it can never pass the larger one. All
 * surfaces are compared where they really are: a flat top stands higher at its rim than in its middle. The lists are in
 * the texture "hang" (globeHang.ts builds them). globeTop.ts repeats the arithmetic in TypeScript for the tests. A coming
 * cell that waits below a leaving larger one (mode 4) stays hidden for the first fifth of a change.
 */

/** The softness of the minimum, the same everywhere (README section 1 of v9; smaller since v14). */
export const SOFT = 0.0008;
/** The gap between hexagons: this share of the cell, and never wider than GROOVE (half of the gap, share of the radius). */
export const RIM = 0.95;
export const GROOVE = 0.0008;
/** Vertices per hexagon without and with a real bevel. */
export const FLAT_VERTS = 54;
export const BEVEL_VERTS = 90;
/** After those: the ring around the selected hexagon. */
export const RING_VERTS = 36;

export const VS = `#version 300 es
#define SOFT .0008
#define GROOVE .0008
precision highp float; precision highp int; precision highp sampler2D;
layout(location=0) in uvec4 id; layout(location=1) in uint paintBy; uniform sampler2D corners, a, b, dirs, tint, mid, hang; uniform mat3 rot; uniform vec4 view; uniform float mixAB, time, motion, rock, base; uniform vec2 pan; uniform ivec3 triAt; uniform vec3 ring;
out vec3 vP; out float vE, vS, vD, vL; flat out vec3 vC, vN, vO; flat out float vSea, vB;
vec4 cell(sampler2D s, int i){ return texelFetch(s, ivec2(i & 255, i >> 8), 0); }
vec4 corner(int i){ return texelFetch(corners, ivec2(i & 1023, i >> 10), 0); }
/* Corner j of 6 of the cell at address g. A triangle has each of its three twice. triAt: where the triangles start, where the smallest ones do (sixths of a hexagon: its middle and two corners), and where the smallest hexagons are. */
vec4 cornerOf(int g, int j){ if (g < triAt.x) return corner(g + j); j >>= 1; if (g < triAt.y) return corner(g + j); int h = g - triAt.y; return j == 0 ? vec4(cell(mid, h / 6).xyz, 0.) : corner(triAt.z + h / 6 * 6 + (h % 6 + j - 1) % 6); }
/* A triangle's flat top: the waves at its point i, or for the small ones a third of the way to the point j beside it, where its middle n is. */
float surfTri(int i, int j, float s, vec3 e, vec3 n){ vec4 A = mix(cell(a, i), cell(a, j), s), B = mix(cell(b, i), cell(b, j), s); float am = mix(A.w, B.w, mixAB) * motion, w = mix(A.y, B.y, mixAB) - time, r = 1. + mix(A.x, B.x, mixAB) + am * sin(w); if (rock > 0.) r += rock * am * am / .036 * cos(w) * 28. * dot(e - n, cell(dirs, i).xyz); return r / dot(e, n); }
/* Height of one cell's surface in the direction e. */
float surf(int i, vec3 e){ vec4 A = cell(a, i), B = cell(b, i); float am = mix(A.w, B.w, mixAB) * motion, w = mix(A.y, B.y, mixAB) - time, r = 1. + mix(A.x, B.x, mixAB) + am * sin(w); if (rock > 0.) r += rock * am * am / .036 * cos(w) * 28. * dot(e - cell(mid, i).xyz, cell(dirs, i).xyz); return r; }
/* A cell that touches no larger one: its own flat top (its middle looks along n). One that does: a soft minimum of its own top and of the tops above it.
   The low 4 bits of h say how many surfaces, the rest where they are listed. */
float sunk;
float low(uint h, vec3 e, vec3 n){ int c = int(h & 15u), p = int(h >> 4); sunk = 0.; if (c == 0) return surf(p, e) / dot(e, n); float v[12], m = 9., lip = 9.; for (int j = 0; j < c; j++) { vec4 q = texelFetch(hang, ivec2((p + j) & 1023, (p + j) >> 10), 0); int i = int(q.x); v[j] = surf(i, e) / dot(e, cell(mid, i).xyz) - q.y; m = min(m, v[j]); if (j > 0) lip = min(lip, v[j]); } float s = 0.; for (int j = 0; j < c; j++) s += exp((m - v[j]) / SOFT); float t = m - SOFT * log(s); sunk = lip - t; return t; }
void main(){ int g = int(id.x & 1048575u), mode = int(id.x >> 20 & 7u), v = gl_VertexID; vec4 C = cell(tint, int(paintBy)); float m = mixAB, turn = smoothstep(.2, .7, m); float keep = mode == 1 ? 1. - turn : mode == 2 ? turn : mode == 3 ? 1. - step(.72, m) : mode == 4 ? step(.2, m) : 1.;
  /* t: the edge this triangle belongs to; k: the corner; top: 1 on the top, 0 at the foot; out1: 1 at the outer end of the bevel. */
  int k, t; float top = 1., rim = 1., out1 = 0.; bool side = v >= 18 && v < 54, mark = v >= 90, bev = v >= 54 && !mark;
  if (v < 18) { t = v / 3; int q = v % 3; rim = q == 0 ? 0. : 1.; k = q == 2 ? (t + 1) % 6 : t; } else { t = (v - 18) / 6 % 6; int q = (v - 18) % 6; k = (q == 1 || q == 2 || q == 4) ? (t + 1) % 6 : t; float foot = (q == 2 || q == 4 || q == 5) ? 0. : 1.; if (mark) rim = foot; else if (bev) out1 = foot; else { top = foot; out1 = 1.; } }
  vec3 n = vec3(0.); for (int j = 0; j < 6; j++) n += cornerOf(g, j).xyz; n = normalize(n); vec4 c4 = cornerOf(g, k); vec3 c = c4.xyz; bool tri = g >= triAt.x; float R = length(c - n), wide = c4.w * keep;
  float full = (C.a > .5 ? .985 : tri ? max(.9, 1. - 2. * GROOVE / R) : max(.95, 1. - GROOVE / R)) * keep, inner = full - wide / (R * (tri ? .5 : .866)); vec3 p = rim > .5 ? n + (c - n) * (out1 > .5 ? full : inner) : n; /* The ring lies outside the edge, from ring.x (rim 0) to ring.y (rim 1), and a little above the top; the factor makes it as wide along the edges as at the corners. */ if (mark) p = n + (c - n) * (full + mix(ring.x, ring.y, rim) / R * (tri ? 2. : 1.15) * step(.01, keep)); vec3 e = normalize(p), nn = tri ? n : cell(mid, int(paintBy)).xyz; float r = base, dk = 0.;
  if (top > .5) { if (tri) { float s = smoothstep(0., .2, m); r = surfTri(int(paintBy), int(id.y >> 4), c4.w > 0. ? 0. : 1. / 3., e, nn); if (m < 1.) r -= mode == 2 ? .045 * (1. - s) : mode == 3 ? .03 * s : mode == 4 ? .03 * (1. - smoothstep(.7, 1., m)) : 0.; } else if (m >= 1.) { r = low(id.z, e, nn); dk = sunk; } else { float U = low(id.w, e, nn); dk = sunk; float x = mode == 2 || mode == 4 ? U - .045 * (1. - smoothstep(0., .2, m)) : mix(low(id.y, e, nn), U, smoothstep(0., .2, m)); r = mode == 1 || mode == 3 ? x : mix(x, low(id.z, e, nn), smoothstep(.7, 1., m)); } r -= out1 * wide; if (mark) r += ring.z; }
  vec3 ed = normalize(cornerOf(g, t).xyz + cornerOf(g, (t + 1) % 6).xyz); vec3 o = ed - nn * dot(ed, nn);
  vec3 q = rot * (e * r); vP = q; vN = rot * nn; vO = rot * (o / max(1e-6, length(o))); vC = C.rgb; vE = rim; vS = side ? top : 2.; vB = mark ? 3. : bev ? 2. : c4.w > 0. ? 0. : 1.; vSea = 1. - step(.5, C.a); vD = dk; vec4 wa = cell(a, int(paintBy)), wb = cell(b, int(paintBy)); vL = vSea * .5 * sqrt(max(0., mix(wa.w, wb.w, m)) / .0304) * motion * sin(mix(wa.y, wb.y, m) - time); float z = view.z; gl_Position = vec4((q.x * z / view.x + pan.x), (q.y * z / view.y + pan.y), -q.z * .4, 1.); }`;

export const FS = `#version 300 es
precision highp float; in vec3 vP; in float vE, vS, vD, vL; flat in vec3 vC, vN, vO; flat in float vSea, vB; out vec4 o; uniform vec3 sun; uniform float tilt; uniform vec4 ink;
void main(){ if (vB > 2.5) { o = ink; return; } float side = 1. - step(1.5, vS); vec3 f = normalize(cross(dFdx(vP), dFdy(vP))); if (f.z < 0.) f = -f; vec3 up = normalize(vP);
  /* The light follows the round sea, not the flat face: so a large hexagon has the same sheen as the many small ones it stands for. A boat's tilt stays. */
  vec3 top = tilt < .5 || vB > 1.5 ? vN : f; if (vSea > .5) top = normalize(top + (up - vN) * .92);
  /* The bevel: a real face (vB 2), or for the smallest ones the outer 15 percent of the top, drawn by the light. */
  float aa = max(fwidth(vE), 1e-4), bv = vB > 1.5 ? 1. : vB * smoothstep(.85 - aa * .5, .85 + aa * .5, vE) * min(1., .07 / aa); vec3 n = side > .5 ? f : normalize(top + vO * bv);
  float d = max(0., dot(n, sun)); vec3 v = vec3(0., 0., 1.), h = normalize(sun + v);
  vec3 lit = vC * (.22 + .98 * d); if (side > .5) lit *= mix(.25, .78, vS); lit *= 1. + vL * (1. - side); /* crests lighter, troughs darker: seen from straight above, height alone does not show */ lit *= 1. - .2 * smoothstep(.002, .022, vD) * (1. - side);
  float sp = pow(max(0., dot(n, h)), vSea > .5 ? 60. : 12.); lit += (vSea > .5 ? vec3(.5, .62, .7) * .42 : vec3(.05)) * sp * (1. - side); lit += (vSea > .5 ? vec3(.03, .046, .056) : vC * .2) * bv * d * (1. - side);
  float r = pow(1. - max(0., (vSea > .5 ? up : vN).z), 3.); lit += vec3(.10, .17, .22) * r * (.3 + d);
  o = vec4(pow(lit, vec3(.4545)), 1.); }`;

/** The dark core behind the cells. */
export const VB = `#version 300 es
void main(){ vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1.; gl_Position = vec4(p, 0., 1.); }`;

export const FB = `#version 300 es
precision highp float; uniform vec4 view; uniform vec2 pan, px; out vec4 o; void main(){ vec2 p = (gl_FragCoord.xy / px * 2. - 1. - pan) * view.xy / view.z; float r = length(p) / .885; if (r > 1.) discard; float z = sqrt(1. - r * r); o = vec4(vec3(.012, .045, .075) * (.6 + .8 * z), 1.); gl_FragDepth = .5 - z * .885 * .2; }`;
