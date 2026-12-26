// Stylised, unbranded F1 car with a removable head protection device.
// Car space, metres: +z is forward (nose), +y is up, +x is the DRIVER'S LEFT. Origin is on the ground between the axles.
import * as T from 'three';

export const DIM = {
  helmet: new T.Vector3(0, .765, .02), helmetR: .14,
  eyeL: new T.Vector3(.0315, .775, .135), eyeR: new T.Vector3(-.0315, .775, .135),   // 63 mm apart
  pillarBase: new T.Vector3(0, .62, .68), pillarTop: new T.Vector3(0, .875, .52),
  haloFront: new T.Vector3(0, .89, .5), haloTopY: .905, tcam: new T.Vector3(0, 1.03, -.36),
  wheels: { fl: [.80, .36, 1.7], fr: [-.80, .36, 1.7], rl: [.76, .36, -1.7], rr: [-.76, .36, -1.7] }, wheelR: .36, frontW: .29, rearW: .38,
  length: 5.3, width: 1.94, height: 1.06,
};

const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
const spow = (v, p) => Math.sign(v) * Math.abs(v) ** p;

// Smooth body through cross-sections [{z, x, y, w, h, n}]: centre x/y, half width w, half height h, n = squareness (2 = ellipse).
export function loft(secs, { seg = 44, steps = 60, caps = true } = {}) {
  const P = secs.map(s => ({ x: 0, n: 2.6, ...s })), pos = [], idx = [], K = ['z', 'x', 'y', 'w', 'h', 'n'];
  const at = u => { const f = u * (P.length - 1), i = Math.min(P.length - 2, Math.floor(f)), k = f - i, o = {}; for (const q of K) o[q] = cr(P[Math.max(0, i - 1)][q], P[i][q], P[i + 1][q], P[Math.min(P.length - 1, i + 2)][q], k); return o; };
  for (let i = 0; i <= steps; i++) { const s = at(i / steps); for (let j = 0; j <= seg; j++) { const a = -Math.PI / 2 + j / seg * 2 * Math.PI; pos.push(s.x + Math.max(0, s.w) * spow(Math.cos(a), 2 / s.n), s.y + Math.max(0, s.h) * spow(Math.sin(a), 2 / s.n), s.z); } }
  const fwd = P[0].z < P[P.length - 1].z, tri = (a, b, c) => fwd ? idx.push(a, b, c) : idx.push(a, c, b);
  for (let i = 0; i < steps; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; tri(a, a + 1, b); tri(b, a + 1, b + 1); }
  if (caps) for (const e of [0, steps]) { const s = at(e / steps), c = pos.length / 3; pos.push(s.x, s.y, s.z); for (let j = 0; j <= seg; j++) { const q = (e * (seg + 1) + j) * 3; pos.push(pos[q], pos[q + 1], pos[q + 2]); } for (let j = 0; j < seg; j++) e === 0 ? tri(c, c + 2 + j, c + 1 + j) : tri(c, c + 1 + j, c + 2 + j); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Aerofoil surface along x. secs: [{x, y, z, chord, ang}] with z at the leading edge, chord going backwards (-z), ang in degrees (nose down positive).
export function wing(secs, { thick = .09, camber = .06, steps = 24 } = {}) {
  const prof = []; const N = 9; for (let i = 0; i <= N; i++) { const c = (1 - Math.cos(i / N * Math.PI)) / 2; prof.push([c, thick * 2.6 * (Math.sqrt(c) * .45 - c * .45 + .04 * (1 - c)) - camber * 4 * c * (1 - c)]); }
  for (let i = N - 1; i > 0; i--) { const c = (1 - Math.cos(i / N * Math.PI)) / 2; prof.push([c, -thick * .7 * (Math.sqrt(c) * .45 - c * .45) - camber * 4 * c * (1 - c)]); }
  const n = prof.length, pos = [], idx = [], K = ['x', 'y', 'z', 'chord', 'ang'];
  for (let i = 0; i <= steps; i++) { const f = i / steps * (secs.length - 1), k = Math.min(secs.length - 2, Math.floor(f)), u = f - k, s = {}; for (const q of K) s[q] = cr(secs[Math.max(0, k - 1)][q], secs[k][q], secs[k + 1][q], secs[Math.min(secs.length - 1, k + 2)][q], u);
    const ca = Math.cos(s.ang * Math.PI / 180), sa = Math.sin(s.ang * Math.PI / 180); for (const [c, h] of prof) { const dz = -c * s.chord, dy = h * s.chord; pos.push(s.x, s.y + dy * ca - dz * sa, s.z + dz * ca + dy * sa); } }
  for (let i = 0; i < steps; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

// Glossy two-colour paint. Stripes are cut in car space, so they stay sharp at any distance.
export function paint({ base = '#f2f4f7', accent = '#ff6a00', line = '#ffffff', dark = '#14161b' } = {}) {
  const m = new T.MeshStandardMaterial({ color: '#fff', metalness: .25, roughness: .3 }), u = { uBase: { value: new T.Color(base) }, uAcc: { value: new T.Color(accent) }, uLine: { value: new T.Color(line) }, uDark: { value: new T.Color(dark) } };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj; uniform vec3 uBase, uAcc, uLine, uDark;\nfloat cut(float d){ float w = fwidth(d) + 1e-5; return smoothstep(-w, w, d); }')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float k = -.62 - vObj.z - (vObj.y - .55) * 1.1; vec3 col = mix(uBase, uLine, cut(k + .05)); col = mix(col, uAcc, cut(k));
        float nose = vObj.z - 1.75 - abs(vObj.x) * 1.6; col = mix(col, uAcc, cut(nose));
        col = mix(col, uDark, cut(.27 - vObj.y - max(0., vObj.z - 1.2) * .3)); diffuseColor.rgb *= col;`); };
  m.userData.colors = u; return m;
}

export const MAT = {
  carbon: () => new T.MeshStandardMaterial({ color: '#15171c', metalness: .35, roughness: .5 }),
  tyre: () => new T.MeshStandardMaterial({ color: '#17181b', roughness: .88, metalness: 0 }),
  titanium: (c = '#2a2d34') => new T.MeshStandardMaterial({ color: c, metalness: .75, roughness: .34 }),
  glass: (tint = '#bfe4ff', opacity = .16) => { const m = new T.MeshStandardMaterial({ color: tint, metalness: .1, roughness: .06, transparent: true, opacity, side: T.DoubleSide, depthWrite: false, envMapIntensity: 1.6 });
    m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float fr = pow(1. - abs(dot(normalize(vViewPosition), normal)), 3.); diffuseColor.a = clamp(diffuseColor.a + fr * .55, 0., 1.);\n#include <opaque_fragment>'); }; return m; },
};

const mesh = (g, m, cast = true) => { const o = new T.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };
const rod = (a, b, r, m) => { const A = new T.Vector3(...a), B = new T.Vector3(...b), o = mesh(new T.CylinderGeometry(r, r, A.distanceTo(B), 8), m); o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize()); return o; };
const tube = (pts, r, m, seg = 90, flat = 1) => { const o = mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(...p)), false, 'centripetal'), seg, r, 14, false), m); return o; };

// Wheel centred on the origin, axle along x. Spin it with rotation.x (positive = rolling forward).
export function makeWheel({ front = true, tyre = '#ffd32a', rim = '#3a3e47' } = {}) {
  const g = new T.Group(), R = DIM.wheelR, w = front ? DIM.frontW : DIM.rearW, h = w / 2;
  const p = [[.225, -h + .03], [.26, -h + .004], [.30, -h - .004], [.332, -h + .012], [R - .006, -h + .045], [R, -h + .08], [R, 0], [R, h - .08], [R - .006, h - .045], [.332, h - .012], [.30, h + .004], [.26, h - .004], [.225, h - .03]].map(a => new T.Vector2(...a));
  const ty = mesh(new T.LatheGeometry(p, 56), MAT.tyre()); ty.rotation.z = Math.PI / 2; g.add(ty);
  const band = new T.MeshStandardMaterial({ color: tyre, roughness: .7, side: T.DoubleSide }), rm = new T.MeshStandardMaterial({ color: rim, metalness: .7, roughness: .35, side: T.DoubleSide });
  for (const s of [1, -1]) { for (const o of [0, Math.PI]) { const b = mesh(new T.RingGeometry(.272, .298, 40, 1, o + .35, Math.PI - .7), band, false); b.rotation.y = s * Math.PI / 2; b.position.x = s * (h + .0065); g.add(b); }
    const d = mesh(new T.LatheGeometry([[0, .03], [.05, .035], [.06, .01], [.2, -.012], [.228, .012]].map(a => new T.Vector2(...a)), 40), rm, false); d.rotation.z = -s * Math.PI / 2; d.position.x = s * (h - .035); g.add(d);
    for (let i = 0; i < 9; i++) { const sp = mesh(new T.BoxGeometry(.016, .17, .022), rm, false); const q = i / 9 * 2 * Math.PI; sp.position.set(s * (h - .03), Math.cos(q) * .13, Math.sin(q) * .13); sp.rotation.x = q; g.add(sp); }
    const nut = mesh(new T.CylinderGeometry(.03, .03, .03, 16), new T.MeshStandardMaterial({ color: tyre, roughness: .5 }), false); nut.rotation.z = Math.PI / 2; nut.position.x = s * (h - .005); g.add(nut); }
  return g;
}

// The three protection devices, in car space. Each is a Group you can also use on its own.
export function makeHalo({ color = '#2a2d34' } = {}) {
  const g = new T.Group(), m = MAT.titanium(color); g.userData.mat = m;
  const side = s => [[0, .888, .5], [s * .075, .891, .485], [s * .165, .897, .39], [s * .235, .903, .22], [s * .272, .905, 0], [s * .276, .895, -.18], [s * .268, .86, -.33], [s * .255, .79, -.44], [s * .245, .70, -.5]];
  g.add(tube([...side(1).reverse(), ...side(-1).slice(1)], .027, m, 150));
  g.add(mesh(loft([{ z: .70, y: .60, w: .017, h: .03 }, { z: .665, y: .665, w: .0125, h: .035 }, { z: .60, y: .765, w: .0115, h: .035 }, { z: .54, y: .85, w: .015, h: .032 }, { z: .50, y: .888, w: .03, h: .024 }], { seg: 20, steps: 24 }), m));
  for (const s of [1, -1]) g.add(mesh(loft([{ z: -.44, x: s * .245, y: .70, w: .04, h: .05 }, { z: -.56, x: s * .24, y: .67, w: .045, h: .05 }], { seg: 18, steps: 6 }), m));
  return g;
}
export function makeShield({ tint = '#9fd8ff', opacity = .17 } = {}) {              // Vettel's one-lap curved screen, 2017
  const g = new T.Group(), N = 40, M = 16, pos = [], idx = []; for (let i = 0; i <= N; i++) { const a = (i / N * 2 - 1) * 1.45; for (let j = 0; j <= M; j++) { const v = j / M, q = v ** .85; pos.push(Math.sin(a) * (.335 - .06 * q), .615 + .285 * q * (.45 + .55 * Math.cos(a) ** .6 || 0), .02 + Math.cos(a) * (.78 - .36 * q)); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setIndex(idx); G.computeVertexNormals(); const s = mesh(G, MAT.glass(tint, opacity), false); s.renderOrder = 5; g.add(s); g.userData.glass = s;
  const edge = []; for (let i = 0; i <= N; i++) { const k = (i * (M + 1) + M) * 3; edge.push([pos[k], pos[k + 1], pos[k + 2]]); } g.add(tube(edge, .006, new T.MeshStandardMaterial({ color: '#dff4ff', roughness: .2, emissive: '#4c86a8', emissiveIntensity: .5 }), 80)); return g;
}
export function makeAeroscreen({ tint = '#cfe9ff', opacity = .17, frame = '#23262d' } = {}) { // framed windscreen, 2016 test design
  const g = new T.Group(), m = MAT.titanium(frame), N = 40, M = 12, top = a => [Math.sin(a) * .275, .90, .06 + Math.cos(a) * .40], bot = a => [Math.sin(a) * .335, .615, .06 + Math.cos(a) * .66], pos = [], idx = [];
  for (let i = 0; i <= N; i++) { const a = (i / N * 2 - 1) * 1.62, A = bot(a), B = top(a); for (let j = 0; j <= M; j++) { const v = j / M; pos.push(A[0] + (B[0] - A[0]) * v, A[1] + (B[1] - A[1]) * v, A[2] + (B[2] - A[2]) * v + .05 * Math.sin(v * Math.PI) * Math.cos(a)); } }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setIndex(idx); G.computeVertexNormals(); const s = mesh(G, MAT.glass(tint, opacity), false); s.renderOrder = 5; g.add(s); g.userData.glass = s;
  const hoop = []; for (let i = 0; i <= 24; i++) hoop.push(top((i / 24 * 2 - 1) * 1.62)); g.add(tube([[-.25, .70, -.46], [-.268, .84, -.3], ...hoop, [.268, .84, -.3], [.25, .70, -.46]], .024, m, 140));
  for (const q of [1, -1]) g.add(tube([bot(q * .75), top(q * .75)], .015, m, 12)); return g;
}

export function makeDriver({ base = '#ffd32a', stripe = '#e4002b', visor = '#11151f' } = {}) {
  const g = new T.Group(), c = DIM.helmet, shell = new T.MeshStandardMaterial({ color: base, roughness: .22, metalness: .1 });
  const h = mesh(new T.SphereGeometry(1, 48, 36), shell); h.scale.set(.128, .142, .152); h.position.copy(c); g.add(h);
  const chin = mesh(loft([{ z: .165, y: .715, w: .05, h: .035 }, { z: .10, y: .705, w: .1, h: .062 }, { z: .0, y: .70, w: .118, h: .07 }], { seg: 28, steps: 16 }), shell); g.add(chin);
  const v = mesh(new T.SphereGeometry(1, 40, 16, Math.PI * .5 - 1.12, 2.24, 1.22, .42), new T.MeshStandardMaterial({ color: visor, metalness: .8, roughness: .08 }), false); v.scale.set(.1315, .1455, .1555); v.position.copy(c); g.add(v); g.userData.visor = v;
  const st = new T.MeshStandardMaterial({ color: stripe, roughness: .3 }); for (const x of [-1, 1]) { const b = mesh(new T.TorusGeometry(1, .035, 8, 60, Math.PI * .62), st, false); b.scale.set(.147, .1385, .3); b.rotation.y = -Math.PI / 2; b.position.set(x * .045, c.y, c.z); b.rotation.x = 0; g.add(b); }
  g.add(mesh(loft([{ z: .16, y: .60, w: .16, h: .05 }, { z: 0, y: .60, w: .21, h: .075 }, { z: -.16, y: .60, w: .2, h: .07 }], { seg: 28, steps: 12 }), new T.MeshStandardMaterial({ color: '#20242e', roughness: .8 }))); return g;
}

/* makeCar({ base, accent, line, tyre, helmet:{base,stripe}, guard:'halo'|'shield'|'aeroscreen'|'none', haloColor, number })
   car.userData: wheels {fl,fr,rl,rr}, roll(metres) turns the wheels, steer(rad), setGuard(name), guards {halo,shield,aeroscreen}, driver, light (rain light) */
export function makeCar({ base = '#f2f4f7', accent = '#ff6a00', line = '#ffffff', tyre = '#ffd32a', helmet = {}, guard = 'halo', haloColor = '#2a2d34' } = {}) {
  const car = new T.Group(), P = paint({ base, accent, line }), K = MAT.carbon(), A = new T.MeshStandardMaterial({ color: accent, roughness: .32, metalness: .2 }), B = new T.MeshStandardMaterial({ color: base, roughness: .3, metalness: .2 });
  const add = (g, m, cast) => { const o = mesh(g, m, cast); car.add(o); return o; };
  add(loft([{ z: 2.66, y: .225, w: .06, h: .03 }, { z: 2.4, y: .262, w: .095, h: .055 }, { z: 2.0, y: .33, w: .128, h: .088 }, { z: 1.6, y: .395, w: .165, h: .128 }, { z: 1.2, y: .43, w: .215, h: .158 }, { z: .8, y: .432, w: .275, h: .188, n: 3 }, { z: .4, y: .422, w: .33, h: .205, n: 3.4 }, { z: 0, y: .415, w: .36, h: .215, n: 3.4 }, { z: -.4, y: .42, w: .345, h: .235, n: 3 }, { z: -.9, y: .42, w: .27, h: .24 }, { z: -1.5, y: .40, w: .17, h: .215 }, { z: -2.15, y: .37, w: .07, h: .13 }], { steps: 100 }), P);
  add(loft([{ z: -.24, y: .865, w: .082, h: .095, n: 2.4 }, { z: -.42, y: .84, w: .118, h: .145 }, { z: -.8, y: .765, w: .15, h: .185 }, { z: -1.2, y: .68, w: .13, h: .195 }, { z: -1.7, y: .56, w: .085, h: .18 }, { z: -2.2, y: .45, w: .035, h: .11 }], { steps: 60 }), P);
  add(loft([{ z: -.232, y: .875, w: .06, h: .066, n: 2.3 }, { z: -.26, y: .875, w: .058, h: .064, n: 2.3 }], { steps: 4 }), new T.MeshStandardMaterial({ color: '#050608', roughness: 1 }));
  { const s = new T.Shape(); s.moveTo(-.85, .90); s.lineTo(-2.12, .80); s.lineTo(-2.2, .52); s.lineTo(-1.3, .72); const f = add(new T.ExtrudeGeometry(s, { depth: .012, bevelEnabled: false }), P); f.rotation.y = -Math.PI / 2; f.position.x = .006; f.geometry.rotateY(-Math.PI / 2); f.rotation.y = 0; f.position.x = .006; }
  for (const s of [1, -1]) { // side pods, inlets, cockpit padding, mirrors
    add(loft([{ z: .46, x: s * .52, y: .47, w: .15, h: .085, n: 3 }, { z: .15, x: s * .535, y: .445, w: .215, h: .155, n: 3 }, { z: -.4, x: s * .505, y: .42, w: .225, h: .185, n: 2.8 }, { z: -.9, x: s * .42, y: .385, w: .185, h: .17 }, { z: -1.4, x: s * .30, y: .335, w: .115, h: .12 }, { z: -1.85, x: s * .2, y: .30, w: .055, h: .06 }], { steps: 50 }), P);
    add(loft([{ z: .468, x: s * .525, y: .475, w: .128, h: .06, n: 3 }, { z: .44, x: s * .525, y: .475, w: .125, h: .058, n: 3 }], { steps: 3 }), new T.MeshStandardMaterial({ color: '#050608', roughness: 1 }));
    add(loft([{ z: .42, x: s * .245, y: .625, w: .035, h: .025 }, { z: .2, x: s * .262, y: .645, w: .055, h: .055, n: 3 }, { z: -.12, x: s * .262, y: .665, w: .06, h: .075, n: 3 }, { z: -.34, x: s * .22, y: .68, w: .075, h: .08, n: 3 }], { seg: 24, steps: 20 }), new T.MeshStandardMaterial({ color: '#22252c', roughness: .85 }));
    add(loft([{ z: .60, x: s * .47, y: .72, w: .075, h: .032, n: 3 }, { z: .53, x: s * .475, y: .72, w: .085, h: .04, n: 3 }], { seg: 24, steps: 6 }), A); car.add(rod([s * .28, .6, .55], [s * .44, .70, .56], .009, K)); }
  add(loft([{ z: -.36, y: .70, w: .16, h: .10, n: 3 }, { z: -.26, y: .72, w: .15, h: .09, n: 3 }], { seg: 24, steps: 6 }), new T.MeshStandardMaterial({ color: '#22252c', roughness: .85 }));
  { const o = add(new T.CylinderGeometry(1, 1, .01, 40), new T.MeshStandardMaterial({ color: '#07080a', roughness: 1 }), false); o.scale.set(.215, 1, .37); o.position.set(0, .632, .1); }
  { const s = new T.Shape(); [[.24, 1.15], [.60, .82], [.76, .2], [.75, -1.0], [.56, -1.28], [.5, -1.8], [-.5, -1.8], [-.56, -1.28], [-.75, -1.0], [-.76, .2], [-.60, .82], [-.24, 1.15]].forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])); const g = new T.ExtrudeGeometry(s, { depth: .035, bevelEnabled: true, bevelSize: .012, bevelThickness: .01, bevelSegments: 2 }); g.rotateX(Math.PI / 2); g.translate(0, .1, 0); add(g, K); }
  add(loft([{ z: -1.7, y: .12, w: .46, h: .06, n: 5 }, { z: -2.25, y: .2, w: .5, h: .1, n: 5 }], { seg: 24, steps: 6 }), K);
  { const e = (o, m, y, z, c, a) => add(wing([-1, -.6, -.2, 0, .2, .6, 1].map(x => ({ x: x * .93, y: y + (Math.abs(x) > .5 ? .02 : 0) + (Math.abs(x) < .1 ? .015 : 0), z: z - Math.abs(x) * .17, chord: c, ang: a })), { steps: 36 }), m); e(0, K, .085, 2.78, .26, 4); e(1, B, .125, 2.60, .2, 16); e(2, A, .185, 2.45, .17, 27); }
  for (const s of [1, -1]) { const h = new T.Shape(); h.moveTo(2.66, .05); h.lineTo(2.2, .05); h.quadraticCurveTo(2.16, .3, 2.24, .32); h.lineTo(2.4, .30); h.quadraticCurveTo(2.6, .22, 2.66, .05); const g = new T.ExtrudeGeometry(h, { depth: .014, bevelEnabled: false }); g.rotateY(-Math.PI / 2); g.translate(s * .935 + .007, 0, 0); add(g, B);
    const r = new T.Shape(); r.moveTo(-2.05, .42); r.lineTo(-2.0, .9); r.quadraticCurveTo(-2.0, .97, -2.1, .975); r.lineTo(-2.5, .975); r.lineTo(-2.52, .55); r.quadraticCurveTo(-2.4, .3, -2.15, .32); const q = new T.ExtrudeGeometry(r, { depth: .014, bevelEnabled: false }); q.rotateY(-Math.PI / 2); q.translate(s * .5 + .007, 0, 0); add(q, B); }
  add(wing([-1, 0, 1].map(x => ({ x: x * .495, y: .86 - .015 * (1 - Math.abs(x)), z: -2.04, chord: .27, ang: 12 })), { steps: 10 }), K); add(wing([-1, 0, 1].map(x => ({ x: x * .495, y: .925, z: -2.28, chord: .19, ang: 34 })), { steps: 10 }), A); add(wing([-1, 0, 1].map(x => ({ x: x * .495, y: .46, z: -2.12, chord: .17, ang: 18 })), { steps: 10 }), K);
  car.add(rod([0, .5, -2.05], [0, .86, -2.14], .016, K));
  for (const s of [1, -1]) { const r = .0115; for (const [a, b] of [[[.17, .52, 1.95], [.68, .47, 1.72]], [[.2, .53, 1.4], [.68, .47, 1.68]], [[.14, .27, 1.98], [.68, .25, 1.72]], [[.2, .28, 1.35], [.68, .25, 1.68]], [[.18, .3, 1.7], [.66, .46, 1.72]], [[.16, .5, -1.35], [.6, .48, -1.68]], [[.1, .48, -1.98], [.6, .48, -1.74]], [[.16, .26, -1.3], [.6, .25, -1.68]], [[.1, .25, -2.0], [.6, .25, -1.74]], [[.05, .36, -1.7], [.62, .36, -1.7]]]) car.add(rod([s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]], r, K)); }
  const wheels = {}, pivots = {}; for (const [k, p] of Object.entries(DIM.wheels)) { const v = new T.Group(); v.position.set(...p); const w = makeWheel({ front: k[0] === 'f', tyre }); v.add(w); car.add(v); wheels[k] = w; pivots[k] = v; }
  const light = add(new T.BoxGeometry(.07, .1, .02), new T.MeshStandardMaterial({ color: '#500', emissive: '#ff1a1a', emissiveIntensity: .6 }), false); light.position.set(0, .4, -2.36);
  const tc = add(new T.BoxGeometry(.17, .035, .07), new T.MeshStandardMaterial({ color: '#ffd32a', roughness: .4 })); tc.position.set(0, .995, -.36);
  const driver = makeDriver(helmet); car.add(driver);
  const guards = { halo: makeHalo({ color: haloColor }), shield: makeShield(), aeroscreen: makeAeroscreen() }; for (const g of Object.values(guards)) car.add(g);
  const setGuard = n => { for (const [k, g] of Object.entries(guards)) g.visible = k === n; }; setGuard(guard);
  car.userData = { wheels, pivots, driver, light, guards, setGuard, paint: P, roll: m => { for (const w of Object.values(wheels)) w.rotation.x = m / DIM.wheelR; }, steer: a => { pivots.fl.rotation.y = pivots.fr.rotation.y = a; } };
  return car;
}
