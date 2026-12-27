// Props: test rigs, press, cannon, guard rail, balance scale, bowling ball, crane hook, figures, finger, TV camera, case card, oval wall.
// Metres, +y up, origin at the base centre unless noted. Moving parts: userData functions that depend only on their argument.
// Every still part of a prop is merged into ONE mesh with colour, roughness and metalness stored per vertex, so a prop costs 1 to 3 draw calls.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, clamp, lerp, smooth } from './ui.js';

const V = (x, y, z) => new T.Vector3(x, y, z), UP = V(0, 1, 0), D = Math.PI / 180;

// ---- one shared material: colour from the vertex, "rm" = roughness, metalness, glow -------------------------------------------------
const VMAT = (() => { const m = new T.MeshStandardMaterial({ color: '#fff', vertexColors: true, side: T.DoubleSide }); m.onBeforeCompile = s => {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rm; varying vec3 vRM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRM;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vRM.z;'); }; return m; })();
const STEEL = { r: .38, m: .8 }, PAINT = { r: .42, m: .15 }, IRON = { r: .62, m: .5 }, RUBBER = { r: .9, m: 0 }, CLOTH = { r: .85, m: 0 }, GLOSS = { r: .22, m: .1 }, GLOW = { r: .5, m: 0, e: 1.4 };

class Parts {                                                    // collects geometry, then build() gives one mesh
  constructor() { this.L = []; }
  add(g, color, look = PAINT, pos = [0, 0, 0], rot = [0, 0, 0], scale = 1) {
    let q = g.index ? g.toNonIndexed() : g.clone(); for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k);
    const M = new T.Matrix4().compose(V(...pos), new T.Quaternion().setFromEuler(new T.Euler(...rot)), Array.isArray(scale) ? V(...scale) : V(scale, scale, scale)); q.applyMatrix4(M); return this.raw(q, color, look); }
  raw(q, color, look = PAINT) { const n = q.attributes.position.count, c = new T.Color(color), C = new Float32Array(n * 3), R = new Float32Array(n * 3); for (let i = 0; i < n; i++) { C.set([c.r, c.g, c.b], i * 3); R.set([look.r, look.m, look.e || 0], i * 3); }
    q.setAttribute('color', new T.BufferAttribute(C, 3)); q.setAttribute('rm', new T.BufferAttribute(R, 3)); this.L.push(q); return this; }
  box(w, h, d, x, y, z, color, look, rot) { return this.add(bevelBox(w, h, d), color, look, [x, y, z], rot); }
  cyl(r0, r1, h, x, y, z, color, look, rot, seg = 28) { return this.add(new T.CylinderGeometry(r1, r0, h, seg), color, look, [x, y, z], rot); }
  ball(r, x, y, z, color, look, scale = 1) { const s = Array.isArray(scale) ? scale : [scale, scale, scale]; return this.add(new T.SphereGeometry(r, 28, 20), color, look, [x, y, z], [0, 0, 0], s); }
  rod(a, b, r, color, look, seg = 12, r2 = r) { const A = V(...a), B = V(...b), d = B.clone().sub(A), g = new T.CylinderGeometry(r2, r, d.length(), seg); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(UP, d.clone().normalize())); return this.add(g, color, look, A.add(B).multiplyScalar(.5).toArray()); }
  tube(pts, r, color, look, seg = 60, closed = false) { return this.add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => V(...p)), closed, 'centripetal'), seg, r, 10, closed), color, look); }
  build(cast = true) { const o = new T.Mesh(mergeGeometries(this.L), VMAT); o.castShadow = cast; o.receiveShadow = true; return o; }
}
function bevelBox(w, h, d, b = Math.min(w, h, d) * .12) {         // box with small bevels so edges catch the light
  b = Math.min(b, .02); const s = new T.Shape(), x = w / 2 - b, y = h / 2 - b; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: Math.max(1e-4, d - 2 * b), bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1 }); g.translate(0, 0, -(d - 2 * b) / 2); return g; }
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const tex = c => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const mesh = (g, m, cast = true) => { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };
const group = (...k) => { const g = new T.Group(); k.forEach(o => g.add(o)); return g; };

// ---- test stand for a bare halo -----------------------------------------------------------------------------------------------------
export function makeStand({ color = '#2f6fe0' } = {}) {
  const M = V(0, .3, 0), p = new Parts(), dark = '#20242c';
  p.box(1.1, .08, 1.7, 0, .04, .06, dark, IRON); for (const x of [-.38, .38]) for (const z of [-.5, .62]) p.box(.12, .72, .12, x, .43, z, color, PAINT);
  p.box(1.0, .1, 1.5, 0, .81, .06, color, PAINT); p.box(.16, .05, .2, 0, .88, .70, '#c9ced6', STEEL); for (const x of [-.245, .245]) p.box(.16, .12, .22, x, .92, -.51, '#c9ced6', STEEL);
  const g = group(p.build()), q = new Parts(), top = .932 + M.y; q.box(1.3, .04, 2.2, 0, .02, 0, '#aab2bd', STEEL); const plate = q.build(); plate.position.set(0, top, 0); g.add(plate);
  g.userData = { haloMount: M, topY: top, plate, plateTopY: top + .04 }; return g;
}

// ---- hydraulic press ----------------------------------------------------------------------------------------------------------------
export function makePress({ color = '#ff5a1f' } = {}) {
  const p = new Parts(), dark = '#20242c'; for (const x of [-1, 1]) { p.box(.2, 3.1, .3, x * .95, 1.55, 0, color, PAINT); p.box(.4, .08, 1.1, x * .95, .04, 0, dark, IRON); }
  p.box(2.2, .42, .42, 0, 3.0, 0, color, PAINT); p.cyl(.2, .2, 1.0, 0, 3.0, 0, dark, IRON); const g = group(p.build());
  const r = new Parts(); r.cyl(.11, .11, 1.4, 0, .75, 0, '#e6ebf0', { r: .15, m: .95 }); r.cyl(.3, .3, .07, 0, .035, 0, '#8b939e', STEEL); const ram = r.build(); g.add(ram);
  const face = mesh(new T.CircleGeometry(.29, 48), new T.MeshStandardMaterial({ roughness: .5, map: tex(canvas(512, 512, (c, w) => { c.fillStyle = '#f7f5ee'; c.fillRect(0, 0, w, w); const A = v => (-225 + v / 15 * 270) * D; c.lineWidth = 46; c.strokeStyle = '#e8322a'; c.beginPath(); c.arc(256, 256, 196, A(12), A(15)); c.stroke(); c.strokeStyle = '#1b1d22'; c.fillStyle = '#1b1d22'; c.font = '54px "Archivo Black"'; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let v = 0; v <= 15; v++) { const a = A(v), b = v % 3 === 0; c.lineWidth = b ? 10 : 5; c.beginPath(); c.moveTo(256 + Math.cos(a) * 222, 256 + Math.sin(a) * 222); c.lineTo(256 + Math.cos(a) * (b ? 176 : 196), 256 + Math.sin(a) * (b ? 176 : 196)); c.stroke(); if (b) c.fillText(v, 256 + Math.cos(a) * 134, 256 + Math.sin(a) * 134); } })) }), false);
  const d = new T.Group(); d.position.set(0, 3.0, .24); d.add(face); const rim = new Parts(); rim.add(new T.TorusGeometry(.3, .03, 12, 48), '#c9ced6', STEEL); d.add(rim.build()); const n = new Parts(); n.box(.022, .25, .01, 0, .09, .02, '#d81f1f', PAINT); n.cyl(.03, .03, .03, 0, 0, .02, '#1b1d22', IRON, [Math.PI / 2, 0, 0]); const needle = n.build(false); d.add(needle); face.position.z = .005; g.add(d);
  g.userData = { set: y => { ram.position.y = y; }, load: k => { needle.rotation.z = (135 - clamp(k, 0, 1.25) * 12 / 15 * 270) * D; }, ram, dial: d }; g.userData.set(2.0); g.userData.load(0); return g;
}

// ---- cast-iron weight ---------------------------------------------------------------------------------------------------------------
export function makeWeight({ text = '12 t', color = '#2b2e35' } = {}) {
  const p = new Parts(), g0 = new T.CylinderGeometry(.62, .85, .8, 4, 1); g0.rotateY(Math.PI / 4); p.add(g0, color, IRON, [0, .4, 0], [0, 0, 0], [1, 1, .75]); p.add(new T.TorusGeometry(.17, .045, 14, 40), color, IRON, [0, .92, 0]);
  const g = group(p.build()), t = tex(canvas(1024, 512, (c, w, h) => { c.clearRect(0, 0, w, h); c.fillStyle = '#f4f1e6'; c.font = '330px "Archivo Black"'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, w / 2, h / 2, w * .95); })), m = new T.MeshStandardMaterial({ map: t, transparent: true, roughness: .6, polygonOffset: true, polygonOffsetFactor: -2 });
  for (const s of [1, -1]) { const q = mesh(new T.PlaneGeometry(.9, .45), m, false); q.position.set(0, .38, s * .392); q.rotation.set(-s * 8.4 * D, s < 0 ? Math.PI : 0, 0, 'YXZ'); q.rotation.x = -8.4 * D; g.add(q); } return g;
}

// ---- wheel cannon: muzzle centre at the origin, fires toward -z, ground is at y = -.95 --------------------------------------------------
export function makeCannon({ color = '#e8322a' } = {}) {
  const f = new Parts(), t = new Parts(), L = 3.2; t.add(new T.CylinderGeometry(.44, .44, L, 40, 1, true), '#dfe3e8', STEEL, [0, 0, L / 2], [Math.PI / 2, 0, 0]); t.add(new T.CylinderGeometry(.4, .4, L, 40, 1, true), '#2a2d34', IRON, [0, 0, L / 2], [Math.PI / 2, 0, 0]); for (const z of [.05, 1.1, 2.2, L - .05]) t.add(new T.TorusGeometry(.44, .04, 12, 48), color, PAINT, [0, 0, z]); t.add(new T.SphereGeometry(.44, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), '#8b939e', STEEL, [0, 0, L], [Math.PI / 2, 0, 0]);
  for (const x of [-.5, .5]) { f.box(.1, .1, 3.0, x, -.9, 1.7, '#20242c', IRON); for (const z of [.5, 2.7]) f.rod([x, -.9, z], [x * .8, -.3, z], .05, color, PAINT); } for (const z of [.5, 2.7]) f.box(1.0, .1, .12, 0, -.48, z, color, PAINT);
  const barrel = t.build(), g = group(f.build(), barrel); g.userData = { recoil: k => { barrel.position.z = .45 * k; }, groundY: -.95, barrel }; return g;
}

// ---- guard rail along x -------------------------------------------------------------------------------------------------------------
export function makeRail({ length = 8, rails = 3, color = '#a9b1ba' } = {}) {
  const g = new T.Group(), prof = [[0, -.155], [.0, -.13], [.045, -.1], [.045, -.055], [0, -.02], [0, .02], [.045, .055], [.045, .1], [0, .13], [0, .155]], N = 80, H = .32, y0 = .24, root = 1.4, pos = [], idx = [], C = [], R = [], c = new T.Color(color), base = [];
  for (let r = 0; r < rails; r++) for (const s of [-1, 1]) { const o = base.length / 4; for (let i = 0; i <= N; i++) for (const [z, y] of prof) { base.push(s, i / N * length / 2, y, z + r * 100); pos.push(0, 0, 0); C.push(c.r, c.g, c.b); R.push(.42, .75, 0); } for (let i = 0; i < N; i++) for (let j = 0; j < prof.length - 1; j++) { const a = o + i * prof.length + j, b = a + prof.length; idx.push(a, b, a + 1, b, b + 1, a + 1); } }
  const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setAttribute('color', new T.Float32BufferAttribute(C, 3)); G.setAttribute('rm', new T.Float32BufferAttribute(R, 3)); G.setIndex(idx); const beam = mesh(G, VMAT); beam.frustumCulled = false; g.add(beam);
  const P = new Parts(), hh = y0 + (rails - 1) * H + .2; for (let x = root; x <= length / 2 + .01; x += 1.4) for (const s of [-1, 1]) P.box(.1, hh, .14, s * x, hh / 2, .09, '#767e88', STEEL); g.add(P.build()); const Q = new Parts(); Q.box(.1, hh, .14, 0, hh / 2, .09, '#767e88', STEEL); const mid = Q.build(); g.add(mid);
  const bend = k => { const A = G.attributes.position.array; for (let i = 0; i < base.length / 4; i++) { const s = base[i * 4], d = base[i * 4 + 1], y = base[i * 4 + 2], zz = base[i * 4 + 3], r = Math.floor((zz + 1) / 100), z = zz - r * 100, y1 = y0 + r * H; let X = d, Z = 0, th = 0; if (d < root && k > 0) { const u = root - d, rr = .28, am = 96 * D * k * (1 + .12 * Math.sin(r * 2.3 + s)), a = Math.min(am, u / rr * k); X = root - (rr / Math.max(k, .01)) * Math.sin(a); Z = (rr / Math.max(k, .01)) * (1 - Math.cos(a)); const rest = Math.max(0, u - a * rr / Math.max(k, .01)); X -= rest * Math.cos(a); Z += rest * Math.sin(a); th = a; }
      const u = Math.max(0, root - d) / root, lift = k * u * u * (r - (rails - 1) / 2) * .28; A[i * 3] = s * (X - z * -Math.sin(th)); A[i * 3 + 1] = y1 + y + lift; A[i * 3 + 2] = Z - z * Math.cos(th); } G.attributes.position.needsUpdate = true; G.computeVertexNormals(); mid.rotation.x = 1.45 * smooth(k); };
  bend(0); g.userData = { break: k => bend(clamp(k)), height: hh }; return g;
}

// ---- balance scale: panL is at -x (left when seen from +z), tilt(+) lowers the left pan ------------------------------------------------
export function makeScale({ color = '#d8a531' } = {}) {
  const p = new Parts(), brass = { r: .25, m: .85 }, H = 1.75, A = .52, drop = 1.05; p.cyl(.4, .34, .08, 0, .04, 0, '#3a2a20', PAINT, undefined, 48); p.cyl(.05, .035, H, 0, H / 2, 0, color, brass); p.ball(.06, 0, H + .02, 0, color, brass);
  const b = new Parts(); b.rod([-A, 0, 0], [A, 0, 0], .025, color, brass); for (const s of [-1, 1]) b.ball(.035, s * A, 0, 0, color, brass); b.rod([0, 0, .03], [0, -.35, .03], .008, '#d81f1f', PAINT); const beam = b.build(); beam.position.y = H; const g = group(p.build(), beam), pans = [];
  for (const s of [-1, 1]) { const q = new Parts(); q.add(new T.LatheGeometry([[0, 0], [.7, .005], [.93, .03], [1, .06], [1.01, .06], [.94, .02], [.7, -.008], [0, -.012]].map(a => new T.Vector2(...a)), 48), color, brass, [0, -drop, 0], [0, 0, 0], [.36, 1, .68]); for (const [x, z] of [[.3, .36], [-.3, .36], [.3, -.36], [-.3, -.36]]) q.rod([0, 0, 0], [x, -drop + .055, z], .006, '#8a6a25', brass, 6); const hang = q.build(), G = new T.Group(), inner = new T.Group(); inner.position.y = -drop; G.add(hang, inner); g.add(G); pans.push({ G, inner, s }); }
  const tilt = r => { beam.rotation.z = r; for (const q of pans) q.G.position.set(q.s * A * Math.cos(r), H + q.s * A * Math.sin(r), 0); }; tilt(0); g.userData = { tilt, panL: pans[0].inner, panR: pans[1].inner }; return g;
}

// ---- bowling ball -------------------------------------------------------------------------------------------------------------------
export function makeBowlingBall({ color = '#2456d8' } = {}) {
  const g = new T.Group(), b = mesh(new T.SphereGeometry(.108, 56, 40), new T.MeshStandardMaterial({ color, roughness: .12, metalness: .1 })); b.position.y = .108; g.add(b); const m = new T.MeshStandardMaterial({ color: '#07080a', roughness: 1 });
  for (const [a, e, r] of [[-.17, .95, .0125], [.17, .95, .0125], [0, .55, .0155]]) { const n = V(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), h = mesh(new T.CircleGeometry(r, 24), m, false); h.position.copy(n).multiplyScalar(.1082); h.position.y += .108; h.lookAt(h.position.clone().add(n)); g.add(h); } return g;
}

// ---- crane hook: hook point at the origin, chain goes up, a car with its origin at (0, -1.9, 0) hangs in the two slings -----------------------
export function makeHook({ color = '#ffc21a', chain = 6 } = {}) {
  const p = new Parts(); p.tube([[0, .34, 0], [0, .2, 0], [.03, .13, 0], [.085, .06, 0], [.08, -.02, 0], [.02, -.065, 0], [-.05, -.05, 0], [-.085, .0, 0], [-.095, .04, 0]], .026, '#8b939e', STEEL, 40); p.box(.26, .3, .16, 0, .48, 0, color, PAINT);
  const link = new T.TorusGeometry(.045, .013, 8, 18); for (let i = 0; i < chain / .075; i++) p.add(link, '#8b939e', STEEL, [0, .68 + i * .075, 0], [0, i % 2 * Math.PI / 2, 0], [.8, 1.25, 1]);
  for (const z of [.95, -.95]) { p.rod([-.82, -.55, z], [.82, -.55, z], .03, color, PAINT); for (const x of [-.8, .8]) { p.rod([0, -.03, 0], [x, -.53, z], .014, '#2b6fff', CLOTH, 8); p.box(.012, 1.31, .07, x, -1.2, z, '#2b6fff', CLOTH); } p.box(1.6, .012, .07, 0, -1.855, z, '#2b6fff', CLOTH); }
  return group(p.build());
}

// ---- small racing driver, 1.75 m, faces +z --------------------------------------------------------------------------------------------
export function makeFigure({ suit = '#f4f6f8', helmet = '#ffd32a', trim = '#22252c' } = {}) {
  const g = new T.Group(), hip = new T.Group(); hip.position.y = .92; g.add(hip); const seg = (len, r0, r1, col, end) => { const p = new Parts(); p.cyl(r1, r0, len, 0, -len / 2, 0, col, CLOTH, undefined, 14); p.ball(r0, 0, 0, 0, col, CLOTH); if (end) end(p, len); return p.build(); };
  const b = new Parts(); b.add(new T.CapsuleGeometry(.17, .3, 8, 20), suit, CLOTH, [0, .27, 0], [0, 0, 0], [1.05, 1, .72]); b.cyl(.16, .16, .05, 0, .06, 0, trim, CLOTH); b.cyl(.06, .06, .1, 0, .54, 0, trim, CLOTH); b.ball(.145, 0, .68, 0, helmet, GLOSS, [.95, 1.02, 1.08]); b.ball(.146, 0, .69, .012, '#11151f', { r: .08, m: .8 }, [.9, .42, 1.06]); hip.add(b.build());
  const J = {}; for (const s of [1, -1]) { const k = s > 0 ? 'L' : 'R', sh = seg(.29, .06, .05, suit), el = seg(.27, .05, .042, suit, (p, l) => p.ball(.055, 0, -l - .03, 0, trim, CLOTH)); sh.position.set(s * .215, .43, 0); el.position.y = -.29; sh.add(el); hip.add(sh); const th = seg(.43, .09, .07, suit), kn = seg(.42, .07, .055, suit, (p, l) => p.box(.1, .08, .25, 0, -l - .03, .05, trim, CLOTH)); th.position.set(s * .1, 0, 0); kn.position.y = -.43; th.add(kn); hip.add(th); J[k] = { sh, el, th, kn, s }; }
  const set = (j, a, b, c, d, e = .12) => { j.sh.rotation.set(-a, 0, j.s * e); j.el.rotation.x = -b; j.th.rotation.x = -c; j.kn.rotation.x = d; };
  const pose = (name, k = 0) => { hip.position.set(0, .92, 0); hip.rotation.set(0, 0, 0); const w = Math.sin(k * 2 * Math.PI); if (name === 'walk') { set(J.L, -w * .5, .35, w * .5, Math.max(0, -w) * .8); set(J.R, w * .5, .35, -w * .5, Math.max(0, w) * .8); hip.position.y = .92 - .03 * Math.abs(w); } else if (name === 'climb') { const u = smooth(k); set(J.L, 1.4 * (1 - u), .5, 1.6 * Math.sin(u * Math.PI), 1.5 * Math.sin(u * Math.PI)); set(J.R, 1.4 * (1 - u), .5, 0, .3 * Math.sin(u * Math.PI)); hip.rotation.x = .45 * Math.sin(u * Math.PI); } else if (name === 'wave') { set(J.L, .1, .2, 0, 0); set(J.R, 0, 0, 0, 0, 2.6 + .3 * w); } else { set(J.L, .05, .2, 0, 0); set(J.R, .05, .2, 0, 0); } };
  pose('stand', 0); g.userData = { pose }; return g;
}
export function makeMechanic({ color = '#1f7ae0', helmet = '#f4f6f8' } = {}) { const g = makeFigure({ suit: color, helmet }), h = g.children[0]; h.position.y = .5; const [body, aL, lL, aR, lR] = h.children; lL.rotation.x = -1.5; lL.children[0].rotation.x = 1.5; lR.rotation.x = -.2; lR.children[0].rotation.x = 1.9; aL.rotation.set(-1.2, 0, 0); aR.rotation.set(-1.2, 0, 0); body.rotation.x = .2; const p = new Parts(); p.cyl(.05, .05, .3, 0, .82, .55, '#c9ced6', STEEL, [Math.PI / 2, 0, 0]); p.box(.05, .18, .06, 0, .7, .5, '#20242c', IRON); g.add(p.build()); return g; }

// ---- cartoon finger, pointing up, nail toward +z ----------------------------------------------------------------------------------------
export function makeFinger({ skin = '#ff9a3c' } = {}) {
  const p = new Parts(), L = { r: .55, m: 0 }, g0 = new T.CapsuleGeometry(.0102, .07, 12, 28); p.add(g0, skin, L, [0, .0452, 0]); p.ball(.008, 0, .076, .0052, '#ffd9b0', { r: .3, m: 0 }, [.85, 1.15, .75]); p.ball(.024, .004, -.014, -.004, skin, L, [1.3, .9, .95]); for (let i = 0; i < 3; i++) p.ball(.0105, .0185 + i * .0002, -.004 - i * .0125, .012, skin, L, [1.35, .62, 1.1]); return group(p.build());
}

// ---- flat sight wedge in the horizontal plane -------------------------------------------------------------------------------------------
export function makeEyeCone({ color = '#4aa8ff', from = [0, .775, .135], through = [0, .75, .6], length = 6, width = .5, opacity = .5 } = {}) {
  const a = from.isVector3 ? from : V(...from), b = through.isVector3 ? through : V(...through), d = V(b.x - a.x, 0, b.z - a.z).normalize(), n = V(d.z, 0, -d.x), pos = [0, 0, 0], col = [], idx = [], N = 24, c = new T.Color(color), G = new T.BufferGeometry(); col.push(c.r, c.g, c.b, opacity); for (let i = 0; i <= N; i++) { const q = d.clone().multiplyScalar(length).addScaledVector(n, (i / N - .5) * width); pos.push(q.x, 0, q.z); col.push(c.r, c.g, c.b, 0); if (i < N) idx.push(0, i + 1, i + 2); }
  G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setAttribute('color', new T.Float32BufferAttribute(col, 4)); G.setIndex(idx); const m = mesh(G, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, side: T.DoubleSide, depthWrite: false, toneMapped: false }), false); m.receiveShadow = false; m.renderOrder = 8; const g = group(m); g.position.copy(a); g.userData = { opacity: k => { m.material.opacity = k; } }; return g;
}

// ---- broadcast camera, looks along +z --------------------------------------------------------------------------------------------------
export function makeTVCamera({ color = '#2b2f38' } = {}) {
  const p = new Parts(); p.box(.16, .18, .34, 0, 1.42, -.05, color, PAINT); p.add(new T.CylinderGeometry(.095, .075, .22, 36, 1, true), '#15171c', IRON, [0, 1.42, .22], [Math.PI / 2, 0, 0]); p.add(new T.SphereGeometry(.09, 32, 16, 0, Math.PI * 2, 0, 1.1), '#1b3a78', { r: .05, m: .6 }, [0, 1.42, .245], [Math.PI / 2, 0, 0], [1, .5, 1]); p.ball(.014, .05, 1.53, .1, '#ff2a2a', GLOW); for (const a of [0, 2.1, 4.2]) p.rod([0, 1.3, -.05], [Math.sin(a) * .45, 0, Math.cos(a) * .45 - .05], .018, '#3a3e47', STEEL); return group(p.build());
}

// ---- standing paper case card, 1.6 x 1.1, faces +z -----------------------------------------------------------------------------------------
export function makeCaseCard({ title = 'CASE 1', line2 = 'SPA 2018', color = '#c8372d' } = {}) {
  const t = tex(canvas(1024, 704, (c, w, h) => { c.fillStyle = '#efe6cf'; c.fillRect(0, 0, w, h); c.fillStyle = color; c.fillRect(0, 0, w, 210); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '150px "Archivo Black"'; c.fillText(title, w / 2, 112, w * .9); c.fillStyle = '#23201b'; c.font = '170px "Archivo Black"'; c.fillText(line2, w / 2, 430, w * .9); })), g = new T.Group(), f = mesh(new T.BoxGeometry(1.6, 1.1, .02), new T.MeshStandardMaterial({ map: t, roughness: .9 })); f.position.set(0, .54, 0); f.rotation.x = -.16; g.add(f); return g;
}

// ---- banked speedway straight along z, wall on +x. scroll(m) moves the world toward -z ------------------------------------------------------
export function makeOvalWall({ length = 120 } = {}) {
  const g = new T.Group(), mv = new T.Group(), P = new Parts(), step = 6; g.add(mv); P.box(.5, 1.1, length, 7.3, .55, 0, '#eceef0', { r: .8, m: 0 }); for (let i = 0; i <= length / step; i++) { const z = -length / 2 + i * step; P.rod([7.4, 1.1, z], [7.4, 4.2, z], .06, '#6d747e', STEEL); P.rod([7.4, 4.2, z], [6.3, 5.2, z], .06, '#6d747e', STEEL); P.box(.02, .25, 2.4, 7.04, .7, z + 3, i % 2 ? '#e8322a' : '#2456d8', PAINT); } for (const y of [1.6, 2.3, 3, 3.7]) P.rod([7.4, y, -length / 2], [7.4, y, length / 2], .015, '#aab2bd', STEEL, 5); mv.add(P.build(false));
  const road = mesh(new T.PlaneGeometry(14.5, length), new T.MeshStandardMaterial({ color: '#4a4d54', roughness: .9 }), false); road.rotation.x = -Math.PI / 2; mv.add(road); g.userData = { scroll: m => { const L = step * 2; mv.position.z = -(((m % L) + L) % L); } }; return g;
}
