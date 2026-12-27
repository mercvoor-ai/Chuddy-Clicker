// Stylised, unbranded F1 car with a removable head protection device.
// Car space, metres: +z is forward (nose), +y is up, +x is the DRIVER'S LEFT. Origin is on the ground between the axles.
// Everything static is baked into a few merged meshes (about 14 draw calls a car), because this renders on a CPU.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import './fast.js';                                                                                  // cheaper shadows and reflections for every material in the page
const KIT = await import('./textures.js').catch(() => null);                                          // PBR textures; the car still works without them

// Relief textures, projected from the sides in car space (no UVs). A flat grey texture stands in when one is missing.
const TEX = {}, relief = name => TEX[name] ||= { value: (() => { try { const t = KIT && KIT.maps(name).normalMap; if (t) return t; } catch { } const d = new T.DataTexture(new Uint8Array([128, 128, 255, 128]), 1, 1); d.needsUpdate = true; return d; })() };
const BOX_V = ['#include <common>\nvarying vec3 vPo, vNo;', '#include <begin_vertex>\nvPo = position; vNo = normal;'];
const BOX_F = `#include <common>
varying vec3 vPo, vNo; uniform mat3 normalMatrix; vec3 bT, bB, bN; vec2 bU;
void box(){ bN = normalize(vNo); vec3 a = abs(bN); if (a.x > a.y && a.x > a.z) { bU = vPo.zy; bT = vec3(0., 0., 1.); bB = vec3(0., 1., 0.); } else if (a.y > a.z) { bU = vPo.xz; bT = vec3(1., 0., 0.); bB = vec3(0., 0., 1.); } else { bU = vPo.xy; bT = vec3(1., 0., 0.); bB = vec3(0., 1., 0.); } }
vec3 bump(vec4 q, float k){ vec3 n = q.xyz * 2. - 1.; return normalize(normalMatrix * (bT * n.x * k + bB * n.y * k + bN * max(n.z, .25))); }`;
const boxed = s => { s.vertexShader = s.vertexShader.replace('#include <common>', BOX_V[0]).replace('#include <begin_vertex>', BOX_V[1]); s.fragmentShader = s.fragmentShader.replace('#include <common>', BOX_F); };

export const DIM = {
  helmet: new T.Vector3(0, .765, .02), helmetR: .14,
  eyeL: new T.Vector3(.0315, .775, .135), eyeR: new T.Vector3(-.0315, .775, .135),   // 63 mm apart
  pillarBase: new T.Vector3(0, .62, .68), pillarTop: new T.Vector3(0, .875, .52),
  haloFront: new T.Vector3(0, .89, .5), haloTopY: .905, tcam: new T.Vector3(0, 1.03, -.36),
  wheels: { fl: [.80, .36, 1.7], fr: [-.80, .36, 1.7], rl: [.76, .36, -1.7], rr: [-.76, .36, -1.7] }, wheelR: .36, frontW: .29, rearW: .38,
  length: 5.3, width: 1.94, height: 1.06,
};

const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const spow = (v, p) => Math.sign(v) * Math.abs(v) ** p, V3 = p => new T.Vector3(...p), PI = Math.PI;

// Smooth body through cross-sections [{z, x, y, w, h, n}]: centre x/y, half width w, half height h, n = squareness (2 = ellipse).
export function loft(secs, { seg = 44, steps = 60, caps = true } = {}) {
  const P = secs.map(s => ({ x: 0, n: 2.6, ...s })), pos = [], idx = [], K = ['z', 'x', 'y', 'w', 'h', 'n'];
  const at = u => { const f = u * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), k = f - i, o = {}; for (const q of K) o[q] = cr(P[Math.max(0, i - 1)][q], P[i][q], P[i + 1][q], P[Math.min(P.length - 1, i + 2)][q], k); return o; };
  for (let i = 0; i <= steps; i++) { const s = at(i / steps); for (let j = 0; j <= seg; j++) { const a = -PI / 2 + j / seg * 2 * PI; pos.push(s.x + Math.max(0, s.w) * spow(Math.cos(a), 2 / s.n), s.y + Math.max(0, s.h) * spow(Math.sin(a), 2 / s.n), s.z); } }
  const fwd = P[0].z < P[P.length - 1].z, tri = (a, b, c) => fwd ? idx.push(a, b, c) : idx.push(a, c, b);
  for (let i = 0; i < steps; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; tri(a, a + 1, b); tri(b, a + 1, b + 1); }
  if (caps) for (const e of [0, steps]) { const s = at(e / steps), c = pos.length / 3; pos.push(s.x, s.y, s.z); for (let j = 0; j <= seg; j++) { const q = (e * (seg + 1) + j) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); } for (let j = 0; j < seg; j++) e === 0 ? tri(c, c + 2 + j, c + 1 + j) : tri(c, c + 1 + j, c + 2 + j); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal, a = new T.Vector3(), b = new T.Vector3(); for (let i = 0; i <= steps; i++) { const p = i * (seg + 1), q = p + seg; a.fromBufferAttribute(n, p).add(b.fromBufferAttribute(n, q)).normalize(); n.setXYZ(p, a.x, a.y, a.z); n.setXYZ(q, a.x, a.y, a.z); }
  return g;
}

// Aerofoil surface along x. secs: [{x, y, z, chord, ang}] with z at the leading edge, chord going backwards (-z), ang in degrees (nose down positive).
export function wing(secs, { thick = .09, camber = .06, steps = 24 } = {}) {
  const prof = []; const N = 9; for (let i = 0; i <= N; i++) { const c = (1 - Math.cos(i / N * PI)) / 2; prof.push([c, thick * 2.6 * (Math.sqrt(c) * .45 - c * .45 + .04 * (1 - c)) - camber * 4 * c * (1 - c)]); }
  for (let i = N - 1; i > 0; i--) { const c = (1 - Math.cos(i / N * PI)) / 2; prof.push([c, -thick * .7 * (Math.sqrt(c) * .45 - c * .45) - camber * 4 * c * (1 - c)]); }
  const n = prof.length, pos = [], idx = [], K = ['x', 'y', 'z', 'chord', 'ang'];
  for (let i = 0; i <= steps; i++) { const f = i / steps * (secs.length - 1), k = Math.min(secs.length - 2, Math.floor(f)), u = f - k, s = {}; for (const q of K) s[q] = cr(secs[Math.max(0, k - 1)][q], secs[k][q], secs[k + 1][q], secs[Math.min(secs.length - 1, k + 2)][q], u);
    const ca = Math.cos(s.ang * PI / 180), sa = Math.sin(s.ang * PI / 180); for (const [c, h] of prof) { const dz = -c * s.chord, dy = h * s.chord; pos.push(s.x, s.y + dy * ca - dz * sa, s.z + dz * ca + dy * sa); } }
  for (let i = 0; i < steps; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Bar along a smooth path whose section stays upright. size(u) -> [half width, half height, lift]; n = squareness.
function sweep(pts, size, { seg = 14, steps = 60, n = 2, closed = false } = {}) {
  const C = new T.CatmullRomCurve3(pts.map(V3), closed, 'centripetal'), pos = [], idx = [], Y = new T.Vector3(0, 1, 0), t = new T.Vector3(), s = new T.Vector3(), up = new T.Vector3(), f = typeof size === 'function' ? size : () => [size, size], R = closed ? steps : steps + 1;
  for (let i = 0; i < R; i++) { const u = i / steps, p = C.getPointAt(u), [w, h, l = 0] = f(u); C.getTangentAt(u, t); s.crossVectors(t, Y).normalize(); up.crossVectors(s, t).normalize(); for (let j = 0; j < seg; j++) { const a = j / seg * 2 * PI, x = w * spow(Math.cos(a), 2 / n), y = h * spow(Math.sin(a), 2 / n) + l; pos.push(p.x + s.x * x + up.x * y, p.y + s.y * x + up.y * y, p.z + s.z * x + up.z * y); } }
  for (let i = 0; i < steps; i++) for (let j = 0; j < seg; j++) { const k = (i + 1) % R, a = i * seg + j, a1 = i * seg + (j + 1) % seg, b = k * seg + j, b1 = k * seg + (j + 1) % seg; idx.push(a, b, a1, a1, b, b1); }
  if (!closed) for (const e of [0, steps]) { const c = pos.length / 3, q = [0, 0, 0]; for (let j = 0; j < seg; j++) for (let k = 0; k < 3; k++) q[k] += pos[(e * seg + j) * 3 + k] / seg; pos.push(...q); for (let j = 0; j < seg; j++) { const a = e * seg + j, b = e * seg + (j + 1) % seg; e ? idx.push(c, b, a) : idx.push(c, a, b); } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
// Straight strut with a flat blade section, chord along the car.
function strut(a, b, chord, thick, seg = 8) {
  const A = V3(a), d = V3(b).sub(A), L = d.length(), y = d.clone().normalize(), x = new T.Vector3(0, 0, 1); x.addScaledVector(y, -x.dot(y)).normalize(); const z = new T.Vector3().crossVectors(x, y);
  return new T.CylinderGeometry(1, 1, 1, seg, 1, true).applyMatrix4(new T.Matrix4().makeBasis(x.multiplyScalar(chord), y.multiplyScalar(L), z.multiplyScalar(thick)).setPosition(A.addScaledVector(d, .5)));
}
const ball = (x, y, z, a, b = a, c = a, seg = 14, rows = 10) => new T.SphereGeometry(1, seg, rows).scale(a, b, c).translate(x, y, z);
const plate = (pts, depth, x) => { const s = new T.Shape(); pts(s); return new T.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 }).rotateY(-PI / 2).translate(x + depth / 2, 0, 0); };

// Matt and lit surfaces are bent to stay below 1.0 (the host blooms everything above), sun glints may pass.
const SOFT = `vec3 lit = totalDiffuse + reflectedLight.indirectSpecular; float pk = max(lit.r, max(lit.g, lit.b)); if (pk > .6) lit *= (.6 + .34 * (1. - exp((.6 - pk) / .34))) / pk; outgoingLight = lit + min(reflectedLight.directSpecular, vec3(4.)) + totalEmissiveRadiance;\n#include <opaque_fragment>`;
const keep = (m, make) => { m.clone = () => { const c = make().copy(m); Object.assign(c.defines, m.defines); return c; }; return m; };   // clone() would lose the shader change

// Glossy two-colour paint. Stripes are cut in car space, so they stay sharp at any distance. Vertex attribute "ink": 0 = livery, 1 = matt black (inlets), 2 = accent, 3 = base.
export function paint({ base = '#f2f4f7', accent = '#ff6a00', line = '#ffffff', dark = '#14161b' } = {}) {
  const m = new T.MeshStandardMaterial({ color: '#fff', metalness: .2, roughness: .26 }), u = { uBase: { value: new T.Color(base) }, uAcc: { value: new T.Color(accent) }, uLine: { value: new T.Color(line) }, uDark: { value: new T.Color(dark) } };
  m.onBeforeCompile = s => { boxed(s); Object.assign(s.uniforms, u, { tFlake: relief('paint') });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ink; varying vec4 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = vec4(position, ink);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vObj; uniform vec3 uBase, uAcc, uLine, uDark; uniform sampler2D tFlake; float inkM, flake;\nfloat cut(float d){ float w = fwidth(d) + 1e-5; return smoothstep(-w, w, d); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float k = -.62 - vObj.z - (vObj.y - .55) * 1.1; vec3 col = mix(uBase, uLine, cut(k + .05)); col = mix(col, uAcc, cut(k));
        float nose = vObj.z - 1.98 - abs(vObj.x) * 1.6; col = mix(col, uLine, cut(nose + .035)); col = mix(col, uAcc, cut(nose));
        col = mix(col, uDark, cut(.27 - vObj.y - max(0., vObj.z - 1.2) * .3)); col = vObj.w > 2.5 ? uBase : vObj.w > 1.5 ? uAcc : mix(col, vec3(.006), vObj.w); inkM = step(vObj.w, 1.5) * vObj.w; diffuseColor.rgb *= col;
        box(); vec3 fl = texture2D(tFlake, bU * 11.).xyz * 2. - 1.; vec3 fv = normalize(vViewPosition); flake = clamp(dot(fl.xy, vec2(fv.x + .35, fv.y + .55)) * .55, -.03, .22) * (1. - inkM);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, 1., inkM);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * (1. - inkM);').replace('#include <opaque_fragment>', SOFT.replace('outgoingLight = lit', 'lit *= 1. + flake; outgoingLight = lit')); };
  m.userData.colors = u; return keep(m, () => paint({ base, accent, line, dark }));
}

// One material for all small parts: colour, roughness, metalness and glow are stored per vertex.
const INK = new T.Color('#15171c'), RO = .8, ME = .25;
const skin = () => { const m = new T.MeshStandardMaterial({ color: INK, vertexColors: true, roughness: RO, metalness: ME });
  m.onBeforeCompile = s => { boxed(s); Object.assign(s.uniforms, { tC: relief('carbon'), tR: relief('rubber') }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 fin; varying vec4 vFin;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFin = fin;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFin; uniform sampler2D tC, tR;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * vFin.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vFin.y;').replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (vFin.w > .5) { box(); if (vFin.w > 1.5) normal = bump(texture2D(tR, bU * 3.4), 1.1); else { vec4 q = texture2D(tC, bU * 10.); normal = bump(q, .8); vec3 cF = normalize(normalMatrix * mix(bT, bB, q.a)), cV = normalize(vViewPosition), cN = normalize(cV - cF * dot(cV, cF)); normal = normalize(mix(normal, cN, .55 * abs(q.a * 2. - 1.))); } }`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vFin.z;').replace('#include <opaque_fragment>', SOFT); }; return keep(m, skin); };
let SKIN = null; const shared = () => SKIN ||= skin();

export const MAT = {
  carbon: () => new T.MeshStandardMaterial({ color: '#15171c', metalness: .35, roughness: .5 }),
  tyre: () => new T.MeshStandardMaterial({ color: '#17181b', roughness: .88, metalness: 0 }),
  titanium: (c = '#2a2d34') => { const m = new T.MeshStandardMaterial({ color: c, metalness: .7, roughness: .27, envMapIntensity: 1.25 });     // soft bright rim along the tube
    m.onBeforeCompile = s => { boxed(s); s.uniforms.tT = relief('titanium'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tT;').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nbox(); if (abs(bT.x) > .5 && (abs(bB.z) > .5 ? abs(vPo.x) > .19 : abs(vPo.x) < .055 && vPo.y < .868)) { bU = bU.yx; vec3 sw = bT; bT = bB; bB = sw; }\nnormal = bump(texture2D(tT, bU * vec2(2.5, 6.)), .42);').replace('#include <opaque_fragment>', 'float rim = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.5); outgoingLight += (diffuseColor.rgb * .9 + .06) * rim * .55;\n#include <opaque_fragment>'); }; return keep(m, () => MAT.titanium(c)); },
  glass: (tint = '#bfe4ff', opacity = .16) => { const m = new T.MeshStandardMaterial({ color: tint, metalness: .1, roughness: .06, transparent: true, opacity, side: T.DoubleSide, forceSinglePass: true, depthWrite: false, envMapIntensity: 1.6 }); m.defines = { ...m.defines, USE_UV: '' };
    m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      float fr = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.), q = vUv.x + vUv.y * .13 - .065, on = smoothstep(.03, .16, vUv.y) * smoothstep(1., .8, vUv.y);
      float st = (smoothstep(.050, .012, abs(q - .335)) * .95 + smoothstep(.016, .004, abs(q - .405)) * .7 + smoothstep(.030, .008, abs(q - .70)) * .55) * on, rim = smoothstep(.90, 1., vUv.y) + .7 * smoothstep(.05, 0., vUv.y) * step(1e-4, vUv.y);
      float sp = clamp(dot(reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(.3)), 0., 1.);
      outgoingLight = mix(outgoingLight, vec3(1.), st * .55 + rim * .25); diffuseColor.a = clamp(diffuseColor.a + fr * .5 + sp * .35 + st * .22 + rim * .22, 0., .92);\n#include <opaque_fragment>`); }; return keep(m, () => MAT.glass(tint, opacity)); },
};

const mesh = (g, m, cast = true) => { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };

// Collects parts with their colour and finish, then becomes one mesh.
class Bin {
  constructor() { this.list = []; }
  add(geo, c = '#888', rough = .5, metal = 0, glow = 0, kind = 0) {                                     // kind: 1 = carbon weave, 2 = rubber
    const n = geo.attributes.position.count, C = new T.Color(c), col = new Float32Array(n * 3), fin = new Float32Array(n * 4), q = new T.BufferGeometry(); for (let i = 0; i < n; i++) { col.set([C.r / INK.r, C.g / INK.g, C.b / INK.b], i * 3); fin.set([rough / RO, metal / ME, glow, kind], i * 4); }
    q.setAttribute('position', geo.attributes.position); q.setAttribute('normal', geo.attributes.normal); q.setAttribute('color', new T.BufferAttribute(col, 3)); q.setAttribute('fin', new T.BufferAttribute(fin, 4)); q.setIndex(geo.index ? geo.index : [...Array(n).keys()]); this.list.push(q); return this;
  }
  geo() { return mergeGeometries(this.list); }
  mesh(mat, cast) { return mesh(this.geo(), mat, cast); }
}
const CACHE = new Map(), once = (key, make) => { if (!CACHE.has(key)) CACHE.set(key, make()); return CACHE.get(key); };       // geometry is shared between cars
const plain = list => mergeGeometries(list.map(g => { const q = new T.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setAttribute('normal', g.attributes.normal); q.setIndex(g.index || [...Array(g.attributes.position.count).keys()]); return q; }));

// ---- the survival cell, with a real cockpit opening ----
const CELL = [{ z: 2.76, y: .20, w: .06, h: .014, n: 2.4 }, { z: 2.68, y: .212, w: .092, h: .032 }, { z: 2.4, y: .262, w: .112, h: .058 }, { z: 2.0, y: .334, w: .136, h: .09 }, { z: 1.6, y: .398, w: .168, h: .126 }, { z: 1.2, y: .436, w: .212, h: .156 }, { z: .8, y: .44, w: .268, h: .18, n: 2.9 }, { z: .5, y: .434, w: .31, h: .192, n: 3.2 }, { z: .1, y: .424, w: .35, h: .206, n: 3.6 }, { z: -.35, y: .42, w: .348, h: .216, n: 3.4 }, { z: -.9, y: .415, w: .27, h: .225, n: 2.8 }, { z: -1.5, y: .395, w: .165, h: .20 }, { z: -2.2, y: .36, w: .07, h: .12 }].map(s => ({ n: 2.6, ...s }));
function cellAt(z) { const P = CELL; let i = 0; while (i < P.length - 2 && z < P[i + 1].z) i++; const a = P[i], b = P[i + 1], d = b.z - a.z, k = Math.min(1, Math.max(0, (z - a.z) / d)), k2 = k * k, k3 = k2 * k, o = { z }, sl = (j, q) => { const u = P[Math.max(0, j - 1)], v = P[Math.min(P.length - 1, j + 1)]; return (v[q] - u[q]) / (v.z - u.z); };
  for (const q of ['y', 'w', 'h', 'n']) o[q] = (2 * k3 - 3 * k2 + 1) * a[q] + (k3 - 2 * k2 + k) * d * sl(i, q) + (3 * k2 - 2 * k3) * b[q] + (k3 - k2) * d * sl(i + 1, q); return o; }
const deck = (x, z) => { const s = cellAt(z), k = Math.min(1, Math.abs(x) / s.w); return s.y + s.h * (1 - k ** s.n) ** (1 / s.n); };       // height of the bodywork at x, z
const HOLE = { z: .10, l: .42, w: .232 }, holeW = z => { const k = (z - HOLE.z) / HOLE.l; return Math.abs(k) > .99999 ? 0 : HOLE.w * (1 - Math.abs(k) ** 2.5) ** (1 / 2.1) * (1 - .14 * Math.max(0, k)); };
function cell(seg = 36) {
  const Z = []; for (let i = 0; i < 22; i++) Z.push(2.76 - 2.24 * (i / 22) ** .92); for (let i = 0; i <= 26; i++) Z.push(HOLE.z + HOLE.l * Math.cos(i / 26 * PI)); for (let i = 1; i <= 13; i++) Z.push(-.32 - 1.88 * i / 13);
  const pos = [], idx = [], m = seg + 1; for (const z of Z) { const s = cellAt(z), a0 = Math.acos(Math.min(1, holeW(z) / s.w) ** (s.n / 2)); for (let j = 0; j <= seg; j++) { const a = a0 - j / seg * (PI + 2 * a0); pos.push(s.w * spow(Math.cos(a), 2 / s.n), s.y + s.h * spow(Math.sin(a), 2 / s.n), z); } }
  for (let i = 0; i < Z.length - 1; i++) for (let j = 0; j < seg; j++) { const a = i * m + j, b = a + m; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  { const c = pos.length / 3, s = cellAt(Z[0]); pos.push(0, s.y, Z[0] + .006); for (let j = 0; j < seg; j++) idx.push(c, j + 1, j); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); const n = g.attributes.normal, a = new T.Vector3(), b = new T.Vector3();
  Z.forEach((z, i) => { if (holeW(z) > 0) return; const p = i * m, q = p + seg; a.fromBufferAttribute(n, p).add(b.fromBufferAttribute(n, q)).normalize(); n.setXYZ(p, a.x, a.y, a.z); n.setXYZ(q, a.x, a.y, a.z); }); return g;
}
const RIM = (() => { const R = []; for (let i = 0; i <= 13; i++) { const z = HOLE.z + HOLE.l * Math.cos(i / 13 * PI), x = holeW(z); R.push([x, deck(x, z), z]); } return [...R, ...R.slice(1, -1).reverse().map(p => [-p[0], p[1], p[2]])]; })();
function well() { const n = RIM.length, pos = [], idx = []; for (const [y, s] of [[0, 1], [-.05, .97], [-.13, .9], [-.27, .72]]) for (const p of RIM) pos.push(p[0] * s, p[1] + y, HOLE.z + (p[2] - HOLE.z) * s); for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { const a = k * n + i, b = k * n + (i + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); } const c = pos.length / 3; pos.push(0, .34, HOLE.z); for (let i = 0; i < n; i++) idx.push(3 * n + i, 3 * n + (i + 1) % n, c);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g; }

// ---- wheels ----
const lathe = (pts, seg) => new T.LatheGeometry(pts.map(a => new T.Vector2(...a)), seg);
const wheelParts = (front, tyre, rim) => once(`wheel ${front} ${new T.Color(tyre).getHexString()} ${new T.Color(rim).getHexString()}`, () => {
  const R = DIM.wheelR, h = (front ? DIM.frontW : DIM.rearW) / 2, Q = new T.Matrix4().makeRotationZ(PI / 2), ty = new Bin(), rm = new Bin(), sp = new Bin(), hot = [], put = (b, geo, ...f) => b.add(geo.applyMatrix4(Q), ...f);
  const side = s => [[.222, s * (h - .034)], [.262, s * (h - .003)], [.30, s * (h + .004)], [.334, s * (h - .010)], [R - .006, s * (h - .042)]];
  put(ty, lathe(side(-1), 48), '#17181b', .70, 0, 0, 2); put(ty, lathe([[R - .006, -h + .042], [R, -h + .075], [R, h - .075], [R - .006, h - .042]], 48), '#26272b', .90, 0, 0, 2); put(ty, lathe(side(1).reverse(), 48), '#17181b', .70, 0, 0, 2);
  for (const s of [1, -1]) {
    const turn = geo => geo.rotateY(s * PI / 2), face = (pts, seg, d) => lathe(pts.slice().reverse(), seg).rotateZ(-s * PI / 2).translate(s * (h - d), 0, 0); for (const o of [0, PI]) rm.add(turn(new T.RingGeometry(.274, .300, 22, 1, o + .33, PI - .66)).translate(s * (h + .0066), 0, 0), tyre, .6, 0);
    const dish = [[.012, .010], [.05, .010], [.075, -.006], [.2, -.022], [.214, -.012]]; rm.add(face(dish, 32, .035), '#0c0d10', .6, .4); sp.add(face(dish, 32, .035), new T.Color(rim).multiplyScalar(.6), .45, .5);
    const disc = [[.072, .002], [.158, .002]]; rm.add(face(disc, 32, .050), '#2b2c30', .55, .5); hot.push(face(disc, 32, .0485));                                                          // brake disc behind the spokes
    const lip = [[.206, -.016], [.214, .004], [.226, .008], [.232, -.004]]; rm.add(face(lip, 40, .028), rim, .3, .8); sp.add(face(lip, 40, .028), rim, .4, .7);
    for (let i = 0; i < 10; i++) { const q = i / 10 * 2 * PI, b = new T.BoxGeometry(.018, .165, .026), p = b.attributes.position; for (let k = 0; k < p.count; k++) if (p.getY(k) > 0) p.setZ(k, p.getZ(k) * .62); rm.add(b.translate(0, .128, 0).rotateX(q).translate(s * (h - .036), 0, 0), rim, .34, .75); }
    const nut = () => new T.CylinderGeometry(.026, .034, .034, 12).rotateZ(-s * PI / 2).translate(s * (h - .012), 0, 0); rm.add(nut(), tyre, .45, .1); sp.add(nut(), tyre, .45, .1);
    sp.add(turn(new T.RingGeometry(.268, .306, 44, 1)).translate(s * (h + .0068), 0, 0), new T.Color(tyre).multiplyScalar(.62).lerp(new T.Color('#141518'), .22), .75, 0);
  }
  return { ty: ty.geo(), rm: rm.geo(), sp: sp.geo(), hot: plain(hot) };
});
// Wheel centred on the origin, axle along x. Spin it with rotation.x (positive = rolling forward). userData.blur(k): 0 = sharp, 1 = spun-out rim and band. userData.brakes(k): 0..1 glowing brake discs.
export function makeWheel({ front = true, tyre = '#ffd32a', rim = '#3a3e47' } = {}) {
  const g = new T.Group(), G = wheelParts(front, tyre, rim), A = mesh(G.ty, shared()), B = mesh(G.rm, shared(), false), S = mesh(G.sp, shared().clone(), false), H = mesh(G.hot, new T.MeshBasicMaterial({ color: '#ff5a14', transparent: true, blending: T.AdditiveBlending, depthWrite: false }), false);
  S.material.transparent = true; S.material.polygonOffset = true; S.material.polygonOffsetFactor = S.material.polygonOffsetUnits = -2; S.visible = H.visible = false; H.renderOrder = 2; g.add(A, B, S, H); const hot = new T.Color('#ff5a14');
  g.userData.blur = k => { k = Math.min(1, Math.max(0, k)); B.visible = k < .999; S.visible = k > .001; S.material.opacity = k; };
  g.userData.brakes = k => { H.visible = k > .004; H.material.color.copy(hot).multiplyScalar(5 * Math.max(0, k)); }; return g;
}

// ---- the three protection devices, in car space. Each is a Group you can also use on its own ----
const HOOP = s => [[0, .888, .5], [s * .075, .891, .485], [s * .165, .897, .39], [s * .235, .903, .22], [s * .272, .905, 0], [s * .276, .895, -.18], [s * .268, .86, -.33], [s * .256, .79, -.44], [s * .247, .70, -.505], [s * .245, .60, -.55]];
export function makeHalo({ color = '#8f9196' } = {}) {
  const g = new T.Group(), m = MAT.titanium(color), path = [...HOOP(1).reverse(), ...HOOP(-1).slice(1)], P = []; g.userData.mat = m;
  const foot = u => Math.max(0, 1 - Math.min(u, 1 - u) / .075), eo = x => x * x * (3 - 2 * x);
  P.push(sweep(path, u => { const f = eo(foot(u)), c = Math.exp(-(((u - .5) / .05) ** 2)); return [.0285 + .013 * f + .002 * c, .0262 + .022 * f + .001 * c]; }, { seg: 18, steps: 110, n: 2.15 }));
  const lip = new Bin().add(sweep(path.slice(4, -4), u => { const e = eo(Math.min(1, Math.min(u, 1 - u) / .12)); return [.0355 * e + .004, .0052 * e + .001, .0215]; }, { seg: 10, steps: 60, n: 2.4 }), '#3b3e45', .34, .7, 0, 1).mesh(skin(), false);            // thin carbon fairing on top
  const post = mesh(sweep([[0, .585, .70], [0, .62, .685], [0, .70, .632], [0, .775, .588], [0, .835, .55], [0, .872, .522], [0, .892, .498]], u => { const b = Math.max(0, 1 - u / .16) ** 2, t = Math.max(0, (u - .74) / .26) ** 2; return [.0118 + .016 * b + .020 * t, .027 + .030 * b - .009 * t]; }, { seg: 18, steps: 30, n: 2.1 }), m);
  for (const s of [1, -1]) { P.push(loft([{ z: -.44, x: s * .246, y: .655, w: .012, h: .02 }, { z: -.475, x: s * .246, y: .65, w: .042, h: .05 }, { z: -.56, x: s * .243, y: .635, w: .05, h: .055 }, { z: -.68, x: s * .23, y: .60, w: .03, h: .03 }], { seg: 16, steps: 14 })); for (const z of [-.50, -.565]) P.push(new T.CylinderGeometry(.009, .009, .01, 6).rotateZ(PI / 2).translate(s * .295, .652, z)); }
  g.add(mesh(plain(P), m), post, lip); g.userData.post = post; return g;
}
// Curved sheet between a lower and an upper edge. bow(k, v) pushes it outwards.
function sheet(lo, hi, bulge, N = 44, M = 12) {
  const A = new T.CatmullRomCurve3(lo.map(V3), false, 'centripetal'), B = new T.CatmullRomCurve3(hi.map(V3), false, 'centripetal'), pos = [], uv = [], idx = [], top = [], bot = [], n = new T.Vector3();
  for (let i = 0; i <= N; i++) { const u = i / N, a = A.getPoint(u), b = B.getPoint(u); n.set(a.x + b.x, 0, a.z + b.z - .1).normalize().multiplyScalar(.55); n.y = .8; for (let j = 0; j <= M; j++) { const v = j / M, k = bulge * 4 * v * (1 - v) * Math.sin(PI * Math.min(1, Math.max(0, u))) ** .5; pos.push(a.x + (b.x - a.x) * v + n.x * k, a.y + (b.y - a.y) * v + n.y * k, a.z + (b.z - a.z) * v + n.z * k); uv.push(u, v); } top.push(b.toArray()); bot.push(a.toArray()); }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return { g, top, bot };
}
const both = half => [...half.slice(1).reverse().map(p => [-p[0], p[1], p[2]]), ...half], on = (x, z, up = .004) => [x, deck(x, z) + up, z];
export function makeShield({ tint = '#9fd8ff', opacity = .17 } = {}) {              // Vettel's one-lap curved screen, 2017: frameless, starts on the nose, sweeps back to the cockpit sides
  const g = new T.Group(), lo = both([on(0, .98), on(.09, .955), on(.165, .85), on(.225, .66), on(.272, .42), on(.305, .15), on(.322, -.12), on(.326, -.36)]), hi = both([[0, .893, .40], [.095, .886, .372], [.18, .861, .285], [.243, .818, .15], [.285, .762, -.01], [.309, .703, -.16], [.321, .648, -.28], [.327, .598, -.375]]);
  const { g: G, top, bot } = sheet(lo, hi, .055), s = mesh(G, MAT.glass(tint, opacity), false); s.renderOrder = 5; g.add(s); g.userData.glass = s;
  g.add(mesh(plain([sweep(top, .0066, { seg: 8, steps: 70 }), sweep(bot, () => [.008, .004], { seg: 8, steps: 60 })]), new T.MeshStandardMaterial({ color: '#dff4ff', roughness: .2, emissive: '#6fb4dc', emissiveIntensity: .55 }), false)); return g;
}
export function makeAeroscreen({ tint = '#cfe9ff', opacity = .17, frame = '#23262d' } = {}) { // framed windscreen, 2016 test design
  const g = new T.Group(), m = MAT.titanium(frame), lo = both([on(0, .74, .012), on(.10, .715, .012), on(.185, .615, .012), on(.25, .45, .012), on(.292, .22, .012), on(.315, -.04, .012), on(.325, -.30, .012)]), hi = both([[0, .888, .49], [.085, .890, .468], [.172, .895, .37], [.236, .90, .215], [.272, .902, .02], [.279, .893, -.16], [.274, .862, -.31]]);
  const { g: G, top, bot } = sheet(lo, hi, .028), s = mesh(G, MAT.glass(tint, opacity), false); s.renderOrder = 5; g.add(s); g.userData.glass = s; const P = [], C = pts => new T.CatmullRomCurve3(pts.map(V3), false, 'centripetal'), H = C(hi), L = C(lo);
  P.push(sweep([[.246, .60, -.52], [.255, .74, -.455], ...hi.slice().reverse(), [-.255, .74, -.455], [-.246, .60, -.52]], u => { const f = Math.max(0, 1 - Math.min(u, 1 - u) / .07); return [.027 + .012 * f, .025 + .014 * f]; }, { seg: 16, steps: 100, n: 2.2 }));      // hoop
  P.push(sweep(bot, u => [.013, .017], { seg: 10, steps: 60, n: 2.6 }));                                                       // base frame on the body
  for (const u of [.5, .285, .715]) { const a = L.getPoint(u), b = H.getPoint(u), mid = a.clone().lerp(b, .5); mid.add(new T.Vector3(mid.x, 0, mid.z - .1).normalize().multiplyScalar(.018)); mid.y += .02; P.push(sweep([a, mid, b].map(p => p.toArray()), k => [u === .5 ? .0085 : .0125, .014], { seg: 10, steps: 12 })); }    // struts
  g.add(mesh(plain(P), m)); return g;
}

// ---- driver ----
const HC = DIM.helmet, SH = { a: .131, b: .143, c: .156 };
// Helmet surface point for azimuth az (0 = front, + = driver's left) and elevation el, pushed out by d metres.
function shell(az, el, d = 0) {
  const ce = Math.cos(el), dir = [Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce], fr = Math.max(0, Math.cos(az)), chin = Math.exp(-(((el + .62) / .34) ** 2)) * fr ** 3, back = Math.exp(-(((el + .35) / .5) ** 2)) * Math.max(0, -Math.cos(az)) ** 2;
  let x = dir[0] * (SH.a + d) * (1 - .05 * Math.max(0, -dir[1])), y = dir[1] * (SH.b + d), z = dir[2] * (SH.c + d) + chin * .024 - back * .006; const lim = -.112; if (y < lim) y = lim - (1 - Math.exp((y - lim) * 14)) * .012; return [HC.x + x, HC.y + y, HC.z + z];
}
const VIS = { a: 1.2, c: .085, h: .315 }, visH = U => VIS.h * (1 - .22 * U * U) * Math.max(0, 1 - Math.abs(U) ** 6) ** .36, visC = U => VIS.c + .05 * U * U;
function helmetPaint(base, stripe) { const m = new T.MeshStandardMaterial({ color: '#fff', roughness: .2, metalness: .06, envMapIntensity: 1.15 }), u = { uB: { value: new T.Color(base) }, uS: { value: new T.Color(stripe) } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform vec3 uB, uS; float hR, hM;
      float cut(float d){ float w = fwidth(d) + 1e-5; return smoothstep(-w, w, d); } float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return r - length(max(q, 0.)) - min(max(q.x, q.y), 0.); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 p = vP - vec3(${HC.x.toFixed(4)}, ${HC.y.toFixed(4)}, ${HC.z.toFixed(4)}); float ax = abs(p.x), az = atan(ax, p.z), el = atan(p.y / ${SH.b}, length(vec2(p.x / ${SH.a}, p.z / ${SH.c}))); hR = 1.; hM = 1.;
        float b = mix(-.42, .30, smoothstep(.95, 2.9, az)); vec3 col = mix(uS, vec3(1.), cut(el - b)); col = mix(col, uB, cut(el - b - .075));                              // chin and back in the second colour
        float top = cut(el - .30) , w = .021 + .010 * smoothstep(.3, 1.5, el); col = mix(col, vec3(1.), top * cut(w + .0065 - ax)); col = mix(col, uS, top * cut(w - ax));     // one stripe over the crown
        float U = az / ${VIS.a.toFixed(3)}, hh = ${VIS.h} * (1. - .22 * U * U) * pow(max(0., 1. - pow(min(1., U), 6.)), .36), ed = min((hh + .045 - abs(el - ${VIS.c} - .05 * U * U)), (1.045 - U) * 1.2); float seal = cut(ed); col = mix(col, vec3(.012), seal);
        float piv = .012 - length(vec2((az - 1.42) * ${SH.c}, (el - .11) * ${SH.b})); col = mix(col, vec3(.03), cut(piv)); col = mix(col, vec3(.5), cut(piv - .0055));
        float v1 = max(box(vec2(az - .30, el + .70 + .10 * (az - .3)), vec2(.13, .045), .04), box(vec2(az - .34, el - .80), vec2(.055, .035), .03)); col = mix(col, vec3(.01), cut(v1)); hR = mix(1., 3.5, max(seal, cut(v1))); diffuseColor.rgb *= col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = min(1., roughness * hR);').replace('#include <opaque_fragment>', SOFT); }; return keep(m, () => helmetPaint(base, stripe)); }
function visorPaint(visor, stripe) { const m = new T.MeshStandardMaterial({ color: visor, metalness: 1, roughness: .07, envMapIntensity: 1.3 }), u = { uS: { value: new T.Color(stripe) } }; m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uS; float sun; float cut(float d){ float w = fwidth(d) + 1e-5; return smoothstep(-w, w, d); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float g = vUv.y; vec3 tint = mix(vec3(.030, .050, .11), mix(vec3(.10, .17, .40), vec3(.42, .20, .34), smoothstep(.45, .85, g)), smoothstep(.05, .6, g)); diffuseColor.rgb = diffuseColor.rgb * .5 + tint; sun = cut(g - .80); diffuseColor.rgb = mix(diffuseColor.rgb, uS, sun);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .35, sun);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(metalness, .1, sun);')
      .replace('#include <opaque_fragment>', `vec3 vd = normalize(vViewPosition), rr = reflect(-vd, normal); float st = smoothstep(.12, .02, abs(rr.y - .42 + .25 * rr.x)) * .32 + smoothstep(.03, .0, abs(rr.y - .20 + .25 * rr.x)) * .16; outgoingLight += (1. - sun) * vec3(.62, .78, 1.) * st + pow(1. - abs(dot(vd, normal)), 3.) * vec3(.10, .14, .22);\n#include <opaque_fragment>`); }; return keep(m, () => visorPaint(visor, stripe)); }

export function makeDriver({ base = '#ffd32a', stripe = '#e4002b', visor = '#11151f' } = {}) {
  const g = new T.Group(), head = new T.Group(), geo = (N, M, f, wrap) => { const pos = [], uv = [], idx = [], m = wrap ? N : N + 1; for (let j = 0; j <= M; j++) for (let i = 0; i < m; i++) { pos.push(...f(i / N, j / M)); uv.push(i / N, j / M); } for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * m + i, b = j * m + (i + 1) % m, c = a + m, d = b + m; idx.push(a, b, c, c, b, d); } const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); G.setIndex(idx); G.computeVertexNormals(); return G; };
  const h = mesh(geo(52, 34, (u, v) => shell((u * 2 - 1) * PI, (v - .5) * PI), true), helmetPaint(base, stripe));
  const v = mesh(geo(40, 12, (u, t) => { const U = -Math.cos(u * PI), H = visH(U); return shell(U * VIS.a, visC(U) + (t * 2 - 1) * H, .0022 + .0022 * Math.sin(PI * t)); }), visorPaint(visor, stripe), false); head.add(h, v); g.add(head); g.userData.visor = v; g.userData.head = head;
  const body = mesh(once('driver ' + new T.Color(stripe).getHexString(), () => { const B = new Bin(), suit = '#2a3040', rub = '#0f1115', glove = stripe;
  B.add(sweep([[.235, .50, -.02], [.19, .562, -.035], [.09, .592, -.05], [0, .60, -.055], [-.09, .592, -.05], [-.19, .562, -.035], [-.235, .50, -.02]], u => [.085, .055], { seg: 14, steps: 26 }), suit, .85); B.add(loft([{ z: .10, y: .47, w: .15, h: .09 }, { z: 0, y: .50, w: .19, h: .10 }, { z: -.12, y: .50, w: .19, h: .10 }], { seg: 18, steps: 6 }), suit, .85); B.add(new T.CylinderGeometry(.078, .10, .12, 16, 1, true).translate(0, .635, 0), '#14161c', .9);
  B.add(sweep([[.085, .60, .085], [.128, .622, .03], [.142, .648, -.05], [.105, .678, -.135], [0, .69, -.17], [-.105, .678, -.135], [-.142, .648, -.05], [-.128, .622, .03], [-.085, .60, .085]], u => [.017, .024 + .012 * Math.sin(PI * u)], { seg: 10, steps: 34, n: 3 }), '#34373d', .34, .7, 0, 1);                      // HANS collar
  for (const s of [1, -1]) {
    B.add(sweep([[s * .098, .69, -.15], [s * .128, .70, -.09], [s * .133, .712, -.035]], u => [.004, .010], { seg: 6, steps: 6 }), '#c9ccd3', .7); B.add(sweep([[s * .092, .655, -.17], [s * .098, .663, -.06], [s * .092, .642, .03], [s * .075, .585, .10], [s * .045, .50, .13]], u => [.024, .0055], { seg: 8, steps: 18, n: 3 }), '#d9dce3', .75);        // tether, shoulder belt
    B.add(sweep([[s * .20, .55, -.02], [s * .215, .515, .09], [s * .205, .515, .22], [s * .165, .545, .33], [s * .138, .578, .385]], u => [.046 - .014 * u, .044 - .012 * u], { seg: 12, steps: 14 }), suit, .85); B.add(sweep([[s * .172, .543, .315], [s * .158, .556, .345]], u => [.036, .034], { seg: 12, steps: 2 }), '#e9ebf0', .8);
    B.add(ball(s * .132, .594, .398, .030, .040, .030, 14, 10), glove, .7); for (let i = 0; i < 4; i++) B.add(ball(s * (.126 - .002 * i), .622 - .0195 * i, .428 + .004 * Math.sin(i), .021, .0098, .015, 10, 7), glove, .7); B.add(ball(s * .105, .618, .392, .022, .0105, .012, 8, 6), glove, .7);
    B.add(sweep([[s * .098, .652, .432], [s * .128, .640, .428], [s * .139, .598, .413], [s * .128, .555, .397], [s * .095, .540, .391]], .0135, { seg: 10, steps: 16 }), rub, .6, .1);       // grips
  }
  const wh = new T.Matrix4().makeRotationX(-.33).setPosition(0, .598, .412), P = (geo, ...f) => B.add(geo.applyMatrix4(wh), ...f); P(loft([{ z: .012, y: 0, w: .098, h: .052, n: 4 }, { z: -.012, y: 0, w: .104, h: .057, n: 4 }], { seg: 28, steps: 2 }), '#181a20', .45, .4); P(new T.BoxGeometry(.078, .044, .004).translate(0, .014, -.0145), '#3fd0ff', .3, 0, 3.6);
  [['#ff3b3b', -.066, .03], ['#35e06f', .066, .03], ['#ffd32a', -.066, -.004], ['#4aa8ff', .066, -.004], ['#ffffff', -.03, -.034], ['#ff9a3c', .03, -.034]].forEach(([c, x, y]) => P(new T.CylinderGeometry(.007, .007, .008, 8).rotateX(PI / 2).translate(x, y, -.015), c, .4, 0, .5)); P(new T.CylinderGeometry(.03, .036, .05, 14).rotateX(PI / 2).translate(0, 0, .03), '#0d0e12', .5, .4);
  return B.geo(); }), shared(), false); g.add(body); g.userData.body = body; return g;
}

// All static parts, the same for every car: hull = painted, trim = everything else.
function carParts() {
  const B = new Bin(), K = ['#3b3e45', .36, .7, 0, 1], pad = ['#23262d', .85, 0], hull = [];
  const shellPart = (g, inkRows = -1, seg = 0, code = 0) => { const n = g.attributes.position.count, ink = new Float32Array(n).fill(code), steps = seg ? (n - 2 * (seg + 2)) / (seg + 1) - 1 : 0; if (inkRows >= 0) for (let i = 0; i < n; i++) ink[i] = i < (inkRows + 1) * (seg + 1) || (i >= (steps + 1) * (seg + 1) && i < (steps + 1) * (seg + 1) + seg + 2) ? 1 : 0; const q = new T.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setAttribute('normal', g.attributes.normal); q.setAttribute('ink', new T.BufferAttribute(ink, 1)); q.setIndex(g.index || [...Array(n).keys()]); hull.push(q); };
  const put = (f, geo) => f ? shellPart(geo, -1, 0, f) : B.add(geo, ...K);                                                         // 0 = carbon, 2 = accent, 3 = base
  shellPart(cell());
  shellPart(loft([{ z: -.34, y: .868, w: .04, h: .05, n: 2.3 }, { z: -.232, y: .875, w: .060, h: .066, n: 2.3 }, { z: -.222, y: .875, w: .069, h: .077, n: 2.3 }, { z: -.262, y: .868, w: .084, h: .096, n: 2.4 }, { z: -.5, y: .825, w: .12, h: .148 }, { z: -.85, y: .755, w: .148, h: .183 }, { z: -1.25, y: .668, w: .126, h: .192 }, { z: -1.7, y: .555, w: .084, h: .172 }, { z: -2.24, y: .445, w: .035, h: .10 }], { seg: 30, steps: 40 }), 6, 30);     // airbox and engine cover
  shellPart(loft([{ z: -.27, y: .68, w: .13, h: .07, n: 3 }, { z: -.38, y: .69, w: .19, h: .095, n: 3 }, { z: -.62, y: .665, w: .225, h: .095, n: 2.8 }, { z: -1.0, y: .60, w: .20, h: .07 }], { seg: 24, steps: 10 }));
  shellPart(plate(s => { s.moveTo(-.85, .90); s.lineTo(-2.06, .815); s.quadraticCurveTo(-2.16, .80, -2.18, .70); s.lineTo(-2.22, .50); s.lineTo(-1.3, .70); }, .012, 0));                                                          // shark fin
  for (const s of [1, -1]) {
    shellPart(loft([{ z: .28, x: s * .50, y: .505, w: .13, h: .045, n: 3.4 }, { z: .485, x: s * .512, y: .508, w: .166, h: .068, n: 3.6 }, { z: .50, x: s * .513, y: .508, w: .178, h: .079, n: 3.6 }, { z: .45, x: s * .516, y: .503, w: .193, h: .096, n: 3.6 }, { z: .2, x: s * .52, y: .478, w: .218, h: .132, n: 3.2 }, { z: -.25, x: s * .505, y: .44, w: .228, h: .162, n: 3 }, { z: -.7, x: s * .452, y: .395, w: .208, h: .165, n: 2.8 }, { z: -1.15, x: s * .365, y: .34, w: .155, h: .135 }, { z: -1.6, x: s * .27, y: .29, w: .095, h: .085 }, { z: -1.95, x: s * .19, y: .255, w: .05, h: .05 }], { seg: 32, steps: 45 }), 5, 32);   // side pod with a real inlet
    B.add(loft([{ z: .607, x: s * .47, y: .716, w: .05, h: .016, n: 2.6 }, { z: .59, x: s * .471, y: .717, w: .078, h: .031, n: 3 }, { z: .535, x: s * .475, y: .718, w: .09, h: .038, n: 3.4 }], { seg: 20, steps: 6 }), ...K); B.add(loft([{ z: .5345, x: s * .475, y: .718, w: .081, h: .030, n: 3.6 }, { z: .5325, x: s * .475, y: .718, w: .08, h: .029, n: 3.6 }], { seg: 20, steps: 1 }), '#9fb4c6', .08, 1);       // mirror
    B.add(strut([s * .262, .575, .60], [s * .425, .694, .566], .017, .0055), ...K); B.add(strut([s * .50, .585, .44], [s * .492, .69, .558], .013, .005), ...K);
    for (const [i, x] of [.30, .40, .50].entries()) B.add(plate(q => { q.moveTo(1.02 - .1 * i, .08); q.lineTo(.62 - .1 * i, .08); q.lineTo(.62 - .1 * i, .24); q.quadraticCurveTo(.92 - .1 * i, .25, 1.02 - .1 * i, .08); }, .007, s * x), ...K);         // floor fences
    shellPart(plate(h => { h.moveTo(2.68, .045); h.lineTo(2.19, .045); h.quadraticCurveTo(2.13, .27, 2.20, .315); h.lineTo(2.36, .305); h.quadraticCurveTo(2.60, .22, 2.68, .045); }, .013, s * .943), -1, 0, 3); B.add(loft([{ z: 2.67, x: s * .925, y: .05, w: .012, h: .006 }, { z: 2.5, x: s * .925, y: .05, w: .04, h: .008 }, { z: 2.18, x: s * .92, y: .055, w: .05, h: .010 }], { seg: 10, steps: 6 }), ...K);
    shellPart(plate(r => { r.moveTo(-2.04, .44); r.lineTo(-1.99, .88); r.quadraticCurveTo(-1.98, .972, -2.09, .975); r.lineTo(-2.44, .975); r.quadraticCurveTo(-2.52, .97, -2.52, .90); r.lineTo(-2.52, .58); r.quadraticCurveTo(-2.42, .30, -2.15, .32); }, .013, s * .5), -1, 0, 3);
    for (const [a, b] of [[[.17, .52, 1.95], [.68, .47, 1.72]], [[.2, .53, 1.4], [.68, .47, 1.68]], [[.14, .27, 1.98], [.68, .25, 1.72]], [[.2, .28, 1.35], [.68, .25, 1.68]], [[.16, .30, 1.7], [.66, .46, 1.72]], [[.17, .40, 1.86], [.67, .38, 1.80]], [[.16, .5, -1.35], [.6, .48, -1.68]], [[.1, .48, -1.98], [.6, .48, -1.74]], [[.16, .26, -1.3], [.6, .25, -1.68]], [[.1, .25, -2.0], [.6, .25, -1.74]], [[.05, .36, -1.7], [.62, .36, -1.7]]]) B.add(strut([s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]], .021, .0078), ...K);
  }
  B.add(sweep(RIM, .0125, { seg: 8, steps: 60, closed: true }), '#0e1014', .55, .2); B.add(well(), '#0b0c10', .95);                                         // cockpit rim and inside
  B.add(sweep([[.238, .640, .34], [.247, .662, .20], [.245, .690, .04], [.232, .715, -.11], [.185, .735, -.225], [.09, .745, -.272], [0, .747, -.28], [-.09, .745, -.272], [-.185, .735, -.225], [-.232, .715, -.11], [-.245, .690, .04], [-.247, .662, .20], [-.238, .640, .34]], u => { const e = Math.min(1, Math.min(u, 1 - u) / .1) ** .6; return [.034 * e + .006, .046 * e + .004]; }, { seg: 12, steps: 48, n: 3 }), ...pad);        // U-shaped headrest
  { const s = new T.Shape(); [[.24, 1.15], [.60, .82], [.76, .2], [.75, -1.0], [.56, -1.28], [.5, -1.8], [-.5, -1.8], [-.56, -1.28], [-.75, -1.0], [-.76, .2], [-.60, .82], [-.24, 1.15]].forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); B.add(new T.ExtrudeGeometry(s, { depth: .035, bevelEnabled: true, bevelSize: .012, bevelThickness: .01, bevelSegments: 1 }).rotateX(PI / 2).translate(0, .1, 0), ...K); }
  B.add(loft([{ z: .98, y: .17, w: .13, h: .09, n: 4 }, { z: .5, y: .17, w: .30, h: .10, n: 4 }, { z: -1.0, y: .17, w: .34, h: .10, n: 4 }, { z: -1.7, y: .17, w: .22, h: .09, n: 4 }], { seg: 16, steps: 8 }), ...K);
  B.add(loft([{ z: -1.7, y: .12, w: .46, h: .06, n: 5 }, { z: -2.25, y: .2, w: .5, h: .1, n: 5 }], { seg: 20, steps: 4 }), ...K);
  { const X = [-1, -.86, -.62, -.36, -.13, 0, .13, .36, .62, .86, 1], e = (f, y, z, c, a, lift) => put(f, wing(X.map(x => { const q = Math.abs(x); return { x: x * .938, y: y + lift * Math.max(0, q - .55) ** 2 * 5 + .012 * Math.cos(Math.min(1, q / .4) * PI) * (q < .4 ? 1 : 0) - (q < .4 ? 0 : .012), z: z - q * .19 + .03 * q * q, chord: c * (1 - .18 * q * q), ang: a * (1 - .25 * q * q) }; }), { steps: 30 }));
    e(0, .080, 2.79, .22, 4, .02); e(3, .112, 2.635, .165, 14, .025); e(3, .150, 2.51, .14, 23, .03); e(2, .196, 2.405, .13, 32, .035); }
  const tri = (o, f, st = 10) => put(f, wing([-1, -.5, 0, .5, 1].map(x => o(x, Math.abs(x))), { steps: st })); tri((x, q) => ({ x: x * .495, y: .872 - .03 * (1 - q * q), z: -2.03, chord: .275, ang: 12 }), 0, 14); tri((x, q) => ({ x: x * .495, y: .93 - .012 * (1 - q * q), z: -2.275, chord: .185, ang: 33 }), 2, 14); tri(x => ({ x: x * .495, y: .46, z: -2.12, chord: .17, ang: 18 }), 0);
  B.add(strut([0, .48, -2.05], [0, .85, -2.12], .05, .011), ...K);
  B.add(ball(0, .996, -.36, .094, .0165, .042, 20, 10), '#ffd32a', .35, .1); B.add(loft([{ z: -.315, y: .968, w: .010, h: .018 }, { z: -.36, y: .972, w: .016, h: .022 }, { z: -.42, y: .966, w: .008, h: .016 }], { seg: 10, steps: 6 }), ...K); for (const s of [1, -1]) B.add(ball(s * .048, .997, -.3235, .013, .010, .008, 10, 6), '#0a0c12', .1, .6);           // TV camera pod
  B.add(loft([{ z: -1.95, y: .39, w: .055, h: .075, n: 3 }, { z: -2.35, y: .40, w: .04, h: .058, n: 3 }], { seg: 16, steps: 4 }), ...K);                                     // rear crash structure, carries the light
  return { hull: mergeGeometries(hull), trim: B.geo() };
}

/* makeCar({ base, accent, line, tyre, helmet:{base,stripe}, guard:'halo'|'shield'|'aeroscreen'|'none', haloColor, number })
   car.userData: wheels {fl,fr,rl,rr}, roll(metres) turns the wheels, steer(rad), blur(0..1) spins the rims out, brakes(0..1) glowing brake discs, setGuard(name), guards {halo,shield,aeroscreen}, driver, light (rain light) */
export function makeCar({ base = '#f2f4f7', accent = '#ff6a00', line = '#ffffff', tyre = '#ffd32a', helmet = {}, guard = 'halo', haloColor = '#8f9196', number = null } = {}) {
  const car = new T.Group(), P = paint({ base, accent, line }), G = once('car', carParts);
  const body = mesh(G.hull, P), trim = mesh(G.trim, shared()); car.add(body, trim);
  const wheels = {}, pivots = {}; for (const [k, p] of Object.entries(DIM.wheels)) { const v = new T.Group(); v.position.set(...p); const w = makeWheel({ front: k[0] === 'f', tyre }); v.add(w); car.add(v); wheels[k] = w; pivots[k] = v; }
  const light = mesh(new T.BoxGeometry(.07, .1, .02), new T.MeshStandardMaterial({ color: '#500', emissive: '#ff1a1a', emissiveIntensity: 4 }), false); light.position.set(0, .4, -2.36); car.add(light);
  if (number !== null && number !== undefined) car.add(numbers(String(number), base, accent));
  const driver = makeDriver(helmet); car.add(driver);
  const guards = { halo: makeHalo({ color: haloColor }), shield: makeShield(), aeroscreen: makeAeroscreen() }; for (const g of Object.values(guards)) car.add(g);
  const setGuard = n => { for (const [k, g] of Object.entries(guards)) g.visible = k === n; }; setGuard(guard);
  car.userData = { wheels, pivots, driver, light, guards, setGuard, paint: P, roll: m => { for (const w of Object.values(wheels)) w.rotation.x = m / DIM.wheelR; }, steer: a => { pivots.fl.rotation.y = pivots.fr.rotation.y = a; }, blur: k => { for (const w of Object.values(wheels)) w.userData.blur(k); }, brakes: k => { for (const w of Object.values(wheels)) w.userData.brakes(k); } };
  return car;
}

// Race number on the nose and on both sides of the fin: one texture, one draw call.
function numbers(txt, base, accent) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'), lum = h => { const q = new T.Color(h); return .3 * q.r + .59 * q.g + .11 * q.b; }; x.font = '210px "Archivo Black", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  [[128, base], [384, accent]].forEach(([cx, on]) => { const m = x.measureText(txt).width, k = Math.min(1, 216 / m), light = lum(on) < .42; x.save(); x.translate(cx, 136); x.scale(k, 1); if (light) { x.strokeStyle = 'rgba(10,11,15,.9)'; x.lineWidth = 16; x.strokeText(txt, 0, 0); } x.fillStyle = light ? '#ffffff' : '#101218'; x.fillText(txt, 0, 0); x.restore(); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; const pos = [], nor = [], uv = [], idx = [], quad = (nu, nv, f, n, u0) => { const o = pos.length / 3; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { pos.push(...f(i / nu, j / nv)); nor.push(...n); uv.push(u0 + i / nu * .5, j / nv); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = o + j * (nu + 1) + i, b = a + nu + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); } };
  quad(8, 8, (u, v) => { const X = (u - .5) * .19, Z = 1.80 - v * .30; return [X, deck(X, Z) + .003, Z]; }, [0, .96, .28], 0);
  for (const s of [1, -1]) quad(1, 1, (u, v) => [s * .0085, .665 + v * .135 , -1.79 - s * (u - .5) * .20], [s, 0, 0], .5);
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); const m = mesh(g, new T.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, roughness: .35 }), false); m.renderOrder = 1; return m;
}

// Cheap look-alike for crowds of cars (v3's tower): two draw calls, nothing moves. Same options as makeCar.
export function bakeCar({ base, accent, line, tyre = '#ffd32a', helmet = {}, guard = 'halo', haloColor = '#8f9196' } = {}) {
  const hs = { base: '#ffd32a', stripe: '#e4002b', ...helmet }, trim = once('bake ' + [tyre, hs.base, hs.stripe, guard, haloColor], () => {
    const c = makeCar({ tyre, helmet: hs, guard, haloColor }), out = [], d = c.userData.driver.userData; c.updateMatrixWorld(true); c.traverse(o => { if (!o.isMesh || o === c.children[0] || o.material.transparent) return; for (let p = o; p; p = p.parent) if (!p.visible) return; let g = o.geometry;
      if (!g.attributes.fin) { const q = g; g = new Bin().add(o === d.visor ? q.clone() : q, o === d.visor ? '#1c2f66' : o.material.vertexColors ? '#fff' : o.parent === d.head ? hs.base : o === c.userData.light ? '#ff1a1a' : o.material.color, o === d.visor ? .08 : .3, o === d.visor ? .9 : o.parent === d.head ? .05 : .6, o === c.userData.light ? 3 : 0).geo(); if (o.parent === d.head && o !== d.visor) { const p = g.attributes.position, col = g.attributes.color, s = new T.Color(hs.stripe); for (let i = 0; i < p.count; i++) if (p.getY(i) < HC.y - .055 || Math.abs(p.getX(i)) < .03 && p.getY(i) > HC.y + .05) col.setXYZ(i, s.r / INK.r, s.g / INK.g, s.b / INK.b); } }
      out.push(g.clone().applyMatrix4(o.matrixWorld)); }); return mergeGeometries(out.map(g => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'fin'].includes(k)) g.deleteAttribute(k); return g; })); });
  const g = new T.Group(), P = paint({ base, accent, line }); g.add(mesh(once('car', carParts).hull, P), mesh(trim, shared())); g.userData = { paint: P }; return g;
}
