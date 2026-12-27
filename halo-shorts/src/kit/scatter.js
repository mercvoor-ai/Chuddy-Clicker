// Procedural instancing: crowds, bulbs, confetti, gravel, grass, trees, tyre walls, floodlights, and scatter() for anything else.
// EXPORTS (only these exist): makeCrowd, makeBulbs, makeConfetti, makeGravel, makeGrass, makeTrees, makeTyreWall, makeFloodlights, scatter, SHIRTS, PARTY.
//   (Not made: cone row, barrier run, fence, city, marshals, flags, hills. Use scatter() for those.)
//
// Every maker returns an Object3D you place yourself. Metres, y up, standing on y = 0, centred on x, and FACING +Z (turn it with rotation.y).
// Same arguments = same result. Anything that moves is a pure function of what you pass, so call it in render(t) every frame, also when nothing happens.
//
//   const crowd = makeCrowd({ rows: 8, cols: 40, steps: '#8d949c' }); crowd.rotation.y = -Math.PI / 2; crowd.position.set(18, 1, 0);   // stand on the +x side, looking at the track
//   crowd.userData.cheer(t, k);                      k = 0 calm, .35 lively (default), 1 everybody jumping. Ease k. phones, flags, caps = share of people; glow = brightness of the phone screens
//   const wall = makeBulbs({ shape: 'wall', rows: 9, cols: 14 }); wall.userData.at(t, { mode: 'chase', k: 1 });     shape 'wall' | 'arch' | 'ring'; mode 'chase' | 'flash' | 'wave' | 'on' | 'text'
//   wall.userData.at(t, { mode: 'text', text: '15' });    writes 1 or 2 characters in lit bulbs (rows 11, cols 16 or more reads best). panel: colour of the board, or null
//   const party = makeConfetti({ count: 420, area: [5, 6, 3], from: 'cannons' }); party.userData.at(t - tBang);     from 'cannons' | 'sky' | 'point'. Falls, lands on y = floor, stays
//   const trap = makeGravel({ width: 5, length: 5, count: 1500 }); trap.userData.kick(t - tHit, { x: 0, z: 0, dir: [0, 1], power: 1, radius: 1 });      size = stone size, .045 is real life
//   const verge = makeGrass({ width: 2.5, length: 12, count: 1300 }); verge.userData.wind(t, .5);    x across, z along: put it next to the track without turning it
//   const wood = makeTrees({ count: 30, area: [40, 14], kind: 'mix' }); wood.userData.wind(t);       kind 'round' | 'pine' | 'mix', about 7 m tall
//   const tyres = makeTyreWall({ length: 6, rows: 4 });      runs along x, front at z = 0. belt: colour or [colour, colour] or null
//   const lamps = makeFloodlights({ count: 4, spacing: 14, height: 16 }); lamps.userData.on(k);      userData.heads = lamp positions, for project() and look().rays (add the group's own position)
//   const m = scatter({ geometry, material, count, seed, place: (i, r) => ({ x, y, z, rx, ry, rz, s, sx, sy, sz, color }) });     return null to leave one out; color may be '#hex' or [r, g, b] above 1 (glows)
//   m.userData.move((i, r) => ({ ... }));            puts them all again with the same random numbers, for things that move
//
// Costs: being measured. All of it is a handful of draw calls; nothing casts a shadow except the tyre wall and the bulb panel.
import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, noise1, clamp, smooth, lerp } from './ui.js';

const TAU = Math.PI * 2, mod = (a, n) => ((a % n) + n) % n;
const _m = new T.Matrix4(), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(), _c = new T.Color();
const lin = c => c && c.isColor ? c : Array.isArray(c) ? new T.Color(c[0], c[1], c[2]) : new T.Color(c);   // '#hex' or [r, g, b] linear (may be above 1)
const mat4 = (x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) => _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _s.set(sx, sy, sz));
const pick = (a, r) => a[Math.floor(r() * a.length) % a.length];
const vary = (c, r, l = .08, h = .012) => lin(c).clone().offsetHSL((r() - .5) * 2 * h, (r() - .5) * .1, (r() - .5) * 2 * l);

// Vertex colours: c = colour, or (x, y, z, i) => colour. Also drops the uvs so parts can be merged.
function tint(g, c, keepUv = false) { if (!keepUv) g.deleteAttribute('uv'); const p = g.attributes.position, a = new Float32Array(p.count * 3), k = typeof c === 'function' ? null : lin(c); for (let i = 0; i < p.count; i++) { const q = k || c(p.getX(i), p.getY(i), p.getZ(i), i); a[i * 3] = q.r; a[i * 3 + 1] = q.g; a[i * 3 + 2] = q.b; } g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; }
// Smooth lump: an icosphere pushed in and out by noise.
function lump(detail, amp, seed, sy = 1) { let g = new T.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); const p = g.attributes.position, r = rng(seed), f = [r() * 9, r() * 9, r() * 9], jag = Array.from({ length: p.count }, () => r() - .5); for (let i = 0; i < p.count; i++) { _p.fromBufferAttribute(p, i).normalize(); const k = 1 + amp * (.55 * Math.sin(_p.x * 4.1 + f[0]) * Math.sin(_p.y * 3.7 + f[1]) + .45 * Math.sin(_p.z * 5.3 + f[2]) + 1.1 * jag[i]); p.setXYZ(i, _p.x * k, _p.y * k * sy, _p.z * k); } g.computeVertexNormals(); return g; }
// Add GLSL to a stock material. Materials with the same key share one program and keep their own uniforms.
function patch(mat, key, uniforms, { vert = '', color = '', normal = '', pos = '', frag = '', glow = '', soft = false } = {}) {
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, uniforms);
    s.vertexShader = vert + '\n' + s.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n' + color).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + normal).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + pos);
    s.fragmentShader = (soft ? '#undef DOUBLE_SIDED\n' : '') + frag + '\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + glow); };
  mat.customProgramCacheKey = () => 'scatter-' + key; return mat; }
const canvasTex = (w, h, draw, rx = 1, ry = 1) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4; return t; };
const flagsOf = (o, cast, receive) => { o.castShadow = cast; o.receiveShadow = receive; return o; };
const sphere = (o, x, y, z, r) => { o.boundingSphere = new T.Sphere(new T.Vector3(x, y, z), r); return o; };
const grow = (o, by) => { o.computeBoundingSphere(); o.boundingSphere.radius += by; return o; };

// ------------------------------------------------------------------ the general tool
// place(i, r) => { x, y, z, rx, ry, rz, s, sx, sy, sz, color } or null to leave one out. r = seeded random.
// mesh.userData.move(place2) puts them all again (same seed), for things that move: call it with a function of t.
export function scatter({ geometry, material, count, place, seed = 1, castShadow = false, receiveShadow = false, pad = 0 }) {
  const mesh = flagsOf(new T.InstancedMesh(geometry, material, count), castShadow, receiveShadow);
  const put = f => { const r = rng(seed); let n = 0; for (let i = 0; i < count; i++) { const o = f(i, r); if (!o) continue; const s = o.s ?? 1; mesh.setMatrixAt(n, mat4(o.x || 0, o.y || 0, o.z || 0, o.rx || 0, o.ry || 0, o.rz || 0, o.sx ?? s, o.sy ?? s, o.sz ?? s)); if (o.color !== undefined) mesh.setColorAt(n, lin(o.color)); n++; } mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; grow(mesh, pad); };
  put(place); mesh.userData.move = put; return mesh;
}

// ------------------------------------------------------------------ people
export const SHIRTS = ['#e23b3b', '#f28c1c', '#f6d22e', '#2e6fd8', '#17a398', '#f2f2f0', '#23262e', '#7b3fb5', '#3aa655'];
const SKIN = ['#f0c4a0', '#e0a878', '#c68642', '#8d5524', '#5b3a21', '#f7d3b0', '#a86f45'], HAIR = ['#1c1410', '#3a2516', '#6b4423', '#b98b4e', '#d9c08c', '#8a8a8a', '#0e0e12'];
// Colour slots: 0 trousers, 1 shirt, 2 skin, 3 hair or cap, 4 cap brim, 5 dark plastic, 6 lit screen, 7 stick, 8 and 9 flag cloth, 10 sunglasses.
// side: 0 body, 1 or -1 upper arm, 2 or -2 forearm and what the hand holds (arm parts are modelled hanging from the shoulder at the origin).
const body = g => { const G = []; g((geo, slot, side = 0, ao = () => 1) => { geo.deleteAttribute('uv'); if (!geo.index) geo = mergeVertices(geo, 1e-5); const p = geo.attributes.position, P = new Float32Array(p.count * 2), C = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { P[i * 2] = slot; P[i * 2 + 1] = side; C.fill(ao(p.getX(i), p.getY(i), p.getZ(i)), i * 3, i * 3 + 3); } geo.setAttribute('aP', new T.BufferAttribute(P, 2)); geo.setAttribute('color', new T.BufferAttribute(C, 3)); G.push(geo); }); return mergeGeometries(G); };
const V2 = (x, y) => new T.Vector2(x, y);
const person = fine => body(add => {
  const n = fine ? 10 : 6;
  for (const s of [-1, 1]) add(new T.CylinderGeometry(.085, .058, .84, fine ? 6 : 4, 1, true).translate(s * .088, .42, 0), 0, 0, (x, y) => .55 + .45 * y / .84);
  add(new T.LatheGeometry((fine ? [[.135, .78], [.15, .92], [.172, 1.12], [.196, 1.3], [.178, 1.4], [.105, 1.468], [.045, 1.49]] : [[.14, .78], [.17, 1.1], [.195, 1.32], [.1, 1.465], [.04, 1.49]]).map(p => V2(...p)), n).scale(1, 1, .64), 1, 0, (x, y, z) => (.62 + .38 * smooth((y - .78) / .5)) * (z < 0 ? .85 : 1));
  add(new T.CylinderGeometry(.048, .058, .12, 6, 1, true).translate(0, 1.5, 0), 2, 0, () => .68);
  add(new T.SphereGeometry(.112, n, fine ? 8 : 5).scale(.9, 1.17, 1).translate(0, 1.635, .008), 2, 0, (x, y) => .74 + .26 * smooth((y - 1.52) / .12));
  if (fine) add(new T.ConeGeometry(.02, .045, 4).rotateX(1.1).translate(0, 1.62, .122), 2);
  add(new T.SphereGeometry(.121, n, fine ? 5 : 3, 0, TAU, 0, Math.PI * .5).scale(.95, 1.08, 1.02).rotateX(-.3).translate(0, 1.652, -.012), 3, 0, (x, y) => .8 + .2 * smooth((y - 1.64) / .1));
  add(new T.CylinderGeometry(.1, .1, .014, fine ? 9 : 6, 1).scale(1, 1, 1.05).rotateX(.14).translate(0, 1.69, .095), 4, 0, () => .8);
  if (fine) add(new T.BoxGeometry(.17, .042, .05).translate(0, 1.648, .092), 10);
  for (const s of [-1, 1]) { add(new T.CylinderGeometry(.056, .044, .31, fine ? 6 : 4, 1, true).translate(0, -.14, 0), 1, s, (x, y) => .85 + .15 * -y); add(new T.CylinderGeometry(.04, .031, .27, fine ? 6 : 4, 1, true).translate(0, -.43, 0), 2, s * 2, () => .92); add(new T.IcosahedronGeometry(.046, 0).scale(.85, 1.25, .7).translate(0, -.6, 0), 2, s * 2); }
});
const phone = () => body(add => { add(new T.BoxGeometry(.082, .165, .014).translate(0, -.69, .02), 5, 2); for (const s of [-1, 1]) add(new T.PlaneGeometry(.07, .148).rotateY(s < 0 ? Math.PI : 0).translate(0, -.69, .02 + s * .009), 6, 2); });
const flag = () => body(add => { add(new T.CylinderGeometry(.011, .011, 1.05, 5, 1, true).translate(0, -1.03, .02), 7, 2); const N = 5, M = 3, w = .72, h = .46; for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) add(new T.PlaneGeometry(w / N, h / M).translate(-(i + .5) * w / N, -1.54 + (j + .5) * h / M, .02), 8 + (i + j) % 2, 2); });

const CROWD = {
  vert: `attribute vec2 aP; attribute vec3 iSkin, iHair; attribute vec4 iR; uniform float uT, uK, uGlow; varying vec3 vGlow;
mat3 rX(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 rZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }`,
  color: `float sl = aP.x; vGlow = vec3(0.); vec3 sc = sl < .5 ? mix(vec3(.018, .026, .06), vec3(.17, .13, .09), step(.55, fract(iR.x * 5.7)) * fract(iR.x * 9.1)) : sl < 1.5 ? instanceColor : sl < 2.5 ? iSkin : sl < 4.5 ? iHair : sl < 5.5 ? vec3(.012) : sl < 6.5 ? vec3(.3) : sl < 7.5 ? vec3(.5, .45, .36) : sl < 8.5 ? iHair : sl < 9.5 ? iSkin : vec3(.008);
if (sl > 5.5 && sl < 6.5) vGlow = mix(vec3(.55, .8, 1.15), vec3(1.1, .95, .8), step(.7, fract(iR.x * 31.7))) * uGlow; vColor = color * sc;`,
  normal: `float side = sign(aP.y), fore = step(1.5, abs(aP.y)), ph = iR.x * 6.2832, wv = 5.2 + 2.6 * fract(iR.x * 13.7), up = smoothstep(iR.w * .92, iR.w * .92 + .2, uK); mat3 R1 = mat3(1.), R2 = mat3(1.);
if (side != 0.) { float u = up * (side > 0. ? 1. : 1. - step(.5, fract(iR.x * 7.13))), cl = (1. - up) * smoothstep(.12, .4, uK) * step(.35, fract(iR.x * 5.1)), sw = sin(uT * wv + ph);
  float A = mix(.1 + .1 * fract(iR.x * 3.3), 2.3 + .34 * sw, u), B = mix(.1, .34 + .3 * sin(uT * wv + ph + .9), u), F = .1, E = .25 * (1. - u);
  A = mix(A, .16, cl); B = mix(B, -.42 - .2 * sin(uT * 13. + ph), cl); F = mix(F, .5, cl); E = mix(E, 1.45, cl);
  if (side > 0. && iR.y > .5) { E = 0.; if (iR.y < 1.5) { A = 2.78 + .06 * sin(uT * 1.1 + ph); B = .28; F = .3; } else { A = 2.5 + .34 * sin(uT * 3.1 + ph) * (.45 + .55 * uK); B = .34; F = .12; } }
  R1 = rX(-F) * rZ(side * A); R2 = rX(-E) * rZ(side * B); objectNormal = R1 * (fore > .5 ? R2 * objectNormal : objectNormal); }`,
  pos: `if (side != 0.) { if (sl > 7.5) { float fu = -position.x / .72; transformed.z += sin(fu * 6.5 - uT * 7.5 + ph) * .075 * fu; transformed.y += .05 * fu * fu; } vec3 el = vec3(0., -.29, 0.); if (fore > .5) transformed = el + R2 * (transformed - el); transformed = vec3(side * .2, 1.375, 0.) + R1 * transformed; }
if (sl > 3.5 && sl < 4.5 && mod(iR.z, 2.) < .5) transformed = vec3(0., 1.62, 0.); if (sl > 9.5 && iR.z < 1.5) transformed = vec3(0., 1.62, 0.);
transformed.x += max(0., transformed.y - .8) * .05 * sin(uT * 1.7 + ph) * (.35 + uK); transformed.y += abs(sin(uT * wv * .5 + ph)) * .11 * uK * (.2 + .8 * up);`,
  frag: 'varying vec3 vGlow;', glow: 'totalEmissiveRadiance += vGlow;', soft: true };

// A block of people standing in rows. They face +z: row 0 is in front at z = 0, every next row stands dy higher and dz further back.
// Centred on x, feet of row 0 at y = 0. cheer(t, k): k = 0 calm, .35 lively, 1 everybody up and jumping.
export function makeCrowd({ rows = 8, cols = 40, dx = .52, dy = .42, dz = .8, seed = 1, colors = SHIRTS, density = .93, phones = .1, flags = .05, caps = .3, glow = 3, fine, steps = null } = {}) {
  const r = rng(seed * 7919 + 3), g = new T.Group(), all = [], U = { uT: { value: 0 }, uK: { value: .35 }, uGlow: { value: glow } };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const v = Array.from({ length: 16 }, r); if (v[0] > density) continue;
    const block = noise1(i * .11 + 3.1, seed + 5) + noise1(j * .3 + 9.7, seed + 6), shirt = v[1] < .5 ? colors[Math.floor((block * .5 + .5) * 3.99 + seed) % colors.length] : colors[Math.floor(v[2] * colors.length) % colors.length];   // friends dress alike, so colours come in patches
    const kind = v[3] < phones ? 1 : v[3] < phones + flags ? 2 : 0, cap = v[4] < caps, kid = v[5] < .05, sit = j > 0 && !kind && v[6] < .16;
    all.push({ m: mat4((i - (cols - 1) / 2 + (j % 2) * .5 - .25 + (v[7] - .5) * .34) * dx, j * dy - (sit ? .34 : 0), -j * dz + (v[8] - .5) * .16, 0, (v[9] - .5) * .9, 0, kid ? .74 : .92 + .15 * v[10], kid ? .7 : .9 + .17 * v[11]).clone(), shirt: vary(shirt, r, .05), skin: lin(pick(SKIN, r)), hair: cap ? vary(colors[Math.floor(v[12] * colors.length) % colors.length], r, .04) : lin(pick(HAIR, r)), R: [v[13], kind, (cap ? 1 : 0) + (v[14] < .3 ? 2 : 0), v[15]], f: [pick(colors, r), v[12] < .4 ? '#f4f4f4' : v[12] < .7 ? '#111318' : pick(colors, r)] });
  }
  const M = patch(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 'crowd', U, CROWD), close = fine ?? all.length <= 420;
  const crew = (geo, list, isFlag) => { if (!list.length) return; const n = list.length, sk = new Float32Array(n * 3), ha = new Float32Array(n * 3), R = new Float32Array(n * 4), o = new T.InstancedMesh(geo, M, n); list.forEach((p, i) => { o.setMatrixAt(i, p.m); o.setColorAt(i, p.shirt); (isFlag ? lin(p.f[1]) : p.skin).toArray(sk, i * 3); (isFlag ? lin(p.f[0]) : p.hair).toArray(ha, i * 3); R.set(p.R, i * 4); }); geo.setAttribute('iSkin', new T.InstancedBufferAttribute(sk, 3)); geo.setAttribute('iHair', new T.InstancedBufferAttribute(ha, 3)); geo.setAttribute('iR', new T.InstancedBufferAttribute(R, 4)); geo.boundingSphere = new T.Sphere(new T.Vector3(0, isFlag ? 1.9 : 1.15, 0), isFlag ? 1.5 : 1.35); o.computeBoundingSphere(); g.add(o); };
  crew(person(close), all, false); crew(phone(), all.filter(p => p.R[1] === 1), false); crew(flag(), all.filter(p => p.R[1] === 2), true);
  if (steps) g.add(scatter({ geometry: new T.BoxGeometry(1, 1, 1), material: new T.MeshLambertMaterial({ color: steps }), count: rows, receiveShadow: true, place: j => ({ y: (j * dy - .06) / 2 - .3, z: -j * dz, sx: (cols + 1) * dx, sy: j * dy + .6, sz: dz }) }));
  g.userData.cheer = (t, k = .35) => { U.uT.value = t; U.uK.value = k; }; g.userData.glow = v => { U.uGlow.value = v; }; g.userData.count = all.length; return g;
}

// ------------------------------------------------------------------ game-show bulbs
const GLASS = { vertexShader: 'varying vec3 vC; varying vec3 vN, vV; void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vN = normalMatrix * mat3(instanceMatrix) * normal; vV = -p.xyz; vC = instanceColor; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'varying vec3 vC; varying vec3 vN, vV; void main() { vec3 n = normalize(vN), v = normalize(vV); float f = clamp(dot(n, v), 0., 1.), l = dot(vC, vec3(.33)); vec3 c = vC * (.3 + .7 * f * f) + mix(vC, vec3(l), .55) * pow(f, 5.) * .9; c += vec3(.55, .52, .48) * smoothstep(.955, .985, dot(n, normalize(vec3(-.42, .55, .72)))); gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' };
const GLOW = { vertexShader: 'varying vec3 vC; varying vec2 vU; void main() { vU = uv * 2. - 1.; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
  fragmentShader: 'varying vec3 vC; varying vec2 vU; void main() { float d = clamp(1. - length(vU), 0., 1.); gl_FragColor = vec4(vC * d * d, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' };
const additive = o => new T.ShaderMaterial({ ...o, transparent: true, depthWrite: false, blending: T.AdditiveBlending });

// Bulbs in sockets on a painted panel, facing +z, centred on the origin (the arch stands on y = 0).
// 'wall': rows x cols. 'ring': cols bulbs around, rows rings. 'arch': cols bulbs from foot to foot, rows lines side by side.
// at(t, { mode, k, text }): 'chase' | 'flash' | 'wave' | 'on' | 'text' (writes 1 to 3 characters on a wall). k = brightness, 0 = all off.
export function makeBulbs({ shape = 'wall', rows = shape === 'wall' ? 9 : 2, cols = shape === 'wall' ? 12 : 40, size = .07, spacing = .26, color = '#ffb52e', panel = '#c2261a', power = 4.5 } = {}) {
  const g = new T.Group(), B = [], S = spacing, pad = S * .75;
  if (shape === 'wall') for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const m = Math.min(i, j, cols - 1 - i, rows - 1 - j), w = cols - 1 - 2 * m, h = rows - 1 - 2 * m, a = i - m, b = j - m, per = Math.max(1, 2 * (w + h)), s = b === 0 ? a : a === w ? w + b : b === h ? w + h + (w - a) : 2 * w + h + (h - b); B.push({ x: (i - (cols - 1) / 2) * S, y: ((rows - 1) / 2 - j) * S, s: (m % 2 ? -1 : 1) * s / per * Math.max(4, Math.round(per / 4) * 4), u: i / Math.max(1, cols - 1), v: j / Math.max(1, rows - 1), i, j }); }
  const R0 = shape === 'ring' ? cols * S / TAU : cols * S / (Math.PI + 1.3), leg = R0 * .65, len = Math.PI * R0 + 2 * leg;
  if (shape === 'ring') for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = (i + (j % 2) * .5) / cols * TAU, q = R0 + j * S; B.push({ x: Math.sin(a) * q, y: Math.cos(a) * q, s: (j % 2 ? -1 : 1) * i / cols * Math.round(cols / 4) * 4, u: i / cols, v: j / rows, i, j }); }
  if (shape === 'arch') for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const d = (i + .5) / cols * len, q = R0 + j * S, a = clamp((d - leg) / R0, 0, Math.PI), y = leg + Math.sin(a) * q - (d < leg ? leg - d : d > len - leg ? d - (len - leg) : 0); B.push({ x: -Math.cos(a) * q, y: y + S * .2, s: i, u: Math.abs(i / (cols - 1) * 2 - 1), v: j / rows, i, j }); }
  if (panel) { const sh = new T.Shape(), out = R0 + (rows - 1) * S + pad, inn = Math.max(.01, R0 - pad); if (shape === 'wall') { const w = (cols - 1) * S / 2 + pad, h = (rows - 1) * S / 2 + pad, c = pad * .8; sh.moveTo(-w + c, -h).lineTo(w - c, -h).quadraticCurveTo(w, -h, w, -h + c).lineTo(w, h - c).quadraticCurveTo(w, h, w - c, h).lineTo(-w + c, h).quadraticCurveTo(-w, h, -w, h - c).lineTo(-w, -h + c).quadraticCurveTo(-w, -h, -w + c, -h); } else if (shape === 'ring') { sh.absarc(0, 0, out, 0, TAU); const hole = new T.Path(); hole.absarc(0, 0, inn, 0, TAU, true); sh.holes.push(hole); } else { sh.moveTo(out, 0).lineTo(out, leg).absarc(0, leg, out, 0, Math.PI).lineTo(-out, 0).lineTo(-inn, 0).lineTo(-inn, leg).absarc(0, leg, inn, Math.PI, 0, true).lineTo(inn, 0).lineTo(out, 0); }
    const geo = new T.ExtrudeGeometry(sh, { depth: S * .3, bevelEnabled: true, bevelSize: S * .07, bevelThickness: S * .07, bevelSegments: 2, curveSegments: 28 }).translate(0, 0, -S * .37 - size * .3); g.add(flagsOf(new T.Mesh(geo, new T.MeshStandardMaterial({ color: panel, roughness: .5 })), true, true)); g.userData.panel = g.children[0]; }
  const n = B.length, at0 = i => mat4(B[i].x, B[i].y, 0, 0, 0, 0, size), cup = new T.InstancedMesh(new T.LatheGeometry([V2(1.42, -.32), V2(1.42, -.05), V2(1.2, .12), V2(.98, .02)], 14).rotateX(Math.PI / 2), new T.MeshStandardMaterial({ color: '#e8b04a', metalness: .85, roughness: .32, side: T.DoubleSide }), n);
  const bulb = new T.InstancedMesh(new T.SphereGeometry(1, 14, 10).scale(1, 1, 1.12).translate(0, 0, .55), new T.ShaderMaterial(GLASS), n), pool = new T.InstancedMesh(new T.PlaneGeometry(2, 2), additive(GLOW), n);
  for (let i = 0; i < n; i++) { cup.setMatrixAt(i, at0(i)); bulb.setMatrixAt(i, at0(i)); pool.setMatrixAt(i, mat4(B[i].x, B[i].y, -size * .28, 0, 0, 0, S * .95)); bulb.setColorAt(i, _c.set(1, 1, 1)); pool.setColorAt(i, _c); }
  for (const o of [cup, bulb, pool]) o.computeBoundingSphere(); pool.renderOrder = 1; g.add(cup, pool, bulb);
  const base = lin(color), cache = new Map(), mask = text => { if (!cache.has(text)) { const c = document.createElement('canvas'), k = 8; c.width = cols * k; c.height = rows * k; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `${rows * k * 1.12}px "Archivo Black"`; const w = x.measureText(text).width; x.translate(cols * k / 2, rows * k * .54); x.scale(Math.min(1.25, (cols - .6) * k / w), 1); x.fillText(text, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; cache.set(text, B.map(b => { let s = 0; for (let v = 1; v < k; v += 2) for (let u = 1; u < k; u += 2) s += d[((b.j * k + v) * c.width + b.i * k + u) * 4 + 3]; return smooth((s / 16 / 255 - .3) / .3); })); } return cache.get(text); };
  g.userData.at = (t, { mode = 'chase', k = 1, text = '' } = {}) => { const M = mode === 'text' ? mask(String(text)) : null; for (let i = 0; i < n; i++) { const b = B[i]; let l = 1;
      if (mode === 'chase') { const p = mod(b.s / 4 - t * 2, 1); l = .06 + .94 * smooth(1.75 - Math.abs(p - .5) * 5); } else if (mode === 'flash') { const p = mod((b.i + b.j) / 2 + t * 1.4, 1); l = .06 + .94 * smooth(p / .12) * (1 - smooth((p - .5) / .12)); } else if (mode === 'wave') l = .08 + .92 * (.5 + .5 * Math.sin(TAU * (t * .8 - b.u * 1.1 - b.v * .45))) ** 1.7; else if (M) l = .05 + .95 * M[i]; else l = .93 + .07 * Math.sin(t * 8 + i * 2.4);
      l *= k; bulb.setColorAt(i, _c.copy(base).multiplyScalar(.16 + power * l)); pool.setColorAt(i, _c.copy(base).multiplyScalar(1.1 * l)); } bulb.instanceColor.needsUpdate = pool.instanceColor.needsUpdate = true; };
  g.userData.at(0); g.userData.points = B.map(b => new T.Vector3(b.x, b.y, 0)); return g;
}

// ------------------------------------------------------------------ confetti
export const PARTY = ['#ff3b5c', '#ffd32a', '#35d06f', '#3f9bff', '#ff8a1f', '#a855f7', '#ffffff'];
// Paper bits. area = [width, height, depth] in metres. from: 'cannons' (two corners on the floor), 'sky' (falls from the top), 'point' (one burst at height h/2).
// at(tau): seconds since the bang. Below 0 nothing is there. Bits land on y = floor and stay.
export function makeConfetti({ count = 420, area = [5, 6, 3], colors = PARTY, size = .09, from = 'cannons', floor = 0, seed = 1 } = {}) {
  const r = rng(seed * 131 + 7), [w, h, d] = area, P = [], geo = new T.PlaneGeometry(1, .55, 3, 1), gp = geo.attributes.position; for (let i = 0; i < gp.count; i++) gp.setZ(i, gp.getX(i) ** 2 * .55); geo.computeVertexNormals();
  const mat = patch(new T.MeshPhongMaterial({ side: T.DoubleSide, specular: '#8a8a8a', shininess: 45 }), 'confetti', {}, { glow: 'totalEmissiveRadiance += vColor * .16;' }), mesh = new T.InstancedMesh(geo, mat, count);
  for (let i = 0; i < count; i++) { const v = Array.from({ length: 20 }, r), kd = 1.5 + 1.3 * v[0], vt = .75 + .8 * v[1], side = i % 2 ? 1 : -1; let x, y, z, vx, vy, vz;
    if (from === 'sky') { x = (v[2] - .5) * w; z = (v[3] - .5) * d; y = h * (1 + .5 * v[4]); vx = (v[5] - .5); vy = -.3; vz = (v[6] - .5); } else { const top = h * (from === 'point' ? .5 : .35 + .72 * Math.sqrt(v[2])); vy = kd * top; for (let q = 0; q < 6; q++) vy = kd * top + vt * Math.log(1 + vy / vt); if (from === 'point') { const a = v[3] * TAU, u = v[4] ** .6; x = z = 0; y = h / 2; vx = Math.cos(a) * u * w / 2 * kd; vz = Math.sin(a) * u * d / 2 * kd; vy *= (v[5] * 1.5 - .5); } else { x = side * w / 2; z = (v[3] - .5) * d * .15; y = .1; vx = -side * (.08 + .95 * v[4]) * w * kd * .85; vz = (v[5] - .5) * d * kd * .95; } }
    const p = { x, y: y + floor, z, vx, vy, vz, kd, vt, A: .1 + .22 * v[7], w: 2.5 + 3 * v[8], ph: v[9] * TAU, r: [v[10] * TAU, v[11] * TAU, v[12] * TAU], wr: [(v[13] - .5) * 16, (v[14] - .5) * 9, (v[15] - .5) * 12], d: from === 'sky' ? 0 : v[16] * .16, s: size * (.7 + .6 * v[17]), ry: v[18] * TAU }; let a = 0, b = 60; for (let q = 0; q < 30; q++) { const c = (a + b) / 2; if (p.y + (vy + vt) / kd * (1 - Math.exp(-kd * c)) - vt * c > floor + .012) a = c; else b = c; } p.tf = a; P.push(p); mesh.setColorAt(i, lin(pick(colors, r))); }
  mesh.userData.at = tau => { mesh.visible = tau >= 0; if (!mesh.visible) return; for (let i = 0; i < count; i++) { const p = P[i], u = clamp(tau - p.d, 0, p.tf), e = 1 - Math.exp(-p.kd * u), f = 1 - Math.exp(-1.4 * u); _p.set(p.x + p.vx / p.kd * e + p.A * f * (Math.sin(p.w * u + p.ph) - Math.sin(p.ph)), p.y + (p.vy + p.vt) / p.kd * e - p.vt * u + .012 * (i % 5) * .3, p.z + p.vz / p.kd * e + p.A * f * .8 * (Math.cos(p.w * u + p.ph) - Math.cos(p.ph))); _q.setFromEuler(_e.set(p.r[0] + p.wr[0] * u, p.r[1] + p.wr[1] * u, p.r[2] + p.wr[2] * u)); _q2.setFromEuler(_e.set(-Math.PI / 2, 0, p.ry)); _q.slerp(_q2, smooth((u - p.tf + .35) / .35)); mesh.setMatrixAt(i, _m.compose(_p, _q, _s.setScalar(tau < p.d ? 0 : p.s))); } mesh.instanceMatrix.needsUpdate = true; };
  mesh.userData.settled = Math.max(...P.map(p => p.tf + p.d)); sphere(mesh, 0, floor + h * .7, 0, Math.hypot(w, h * 1.6, d) * .75 + .5); mesh.userData.at(0); return mesh;
}

// ------------------------------------------------------------------ gravel
const STONE = ['#cdb68c', '#b9a27a', '#a8977a', '#d9c9a6', '#8f8470', '#c4b9a6', '#9c8b6c'];
// Raked gravel bed, centred, top at about y = 0. kick(tau, { x, z, dir: [dx, dz], power, radius }) throws the stones round that point.
export function makeGravel({ width = 5, length = 5, count = 1500, seed = 1, size = .045, colors = STONE, bed = true } = {}) {
  const g = new T.Group(), r = rng(seed * 977 + 11), hump = (x, z) => .022 * Math.sin(x * 9 + .8 * Math.sin(z * .9)) + .03 * noise1(x * .7 + 9, 3) * noise1(z * .7 + 4, 4);
  if (bed) { const map = canvasTex(512, 512, (c, w, h) => { const q = rng(77); c.fillStyle = '#8d7c5e'; c.fillRect(0, 0, w, h); for (let i = 0; i < 5200; i++) { const x = q() * w, y = q() * h, s = 3 + 6 * q() ** 2, a = q() * 3, f = .6 + .35 * q(), col = lin(pick(colors, q)).clone().multiplyScalar(.55 + .55 * q()); for (const [ox, oy] of [[0, 0], [w, 0], [0, h], [-w, 0], [0, -h]]) { if (x + ox < -9 || x + ox > w + 9 || y + oy < -9 || y + oy > h + 9) continue; c.fillStyle = 'rgba(48,38,24,.75)'; c.beginPath(); c.ellipse(x + ox + 1.4, y + oy + 1.6, s, s * f, a, 0, TAU); c.fill(); c.fillStyle = '#' + col.getHexString(); c.beginPath(); c.ellipse(x + ox, y + oy, s, s * f, a, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,245,220,.28)'; c.beginPath(); c.ellipse(x + ox - s * .25, y + oy - s * .25, s * .5, s * f * .45, a, 0, TAU); c.fill(); } } }, width / 1.1, length / 1.1);
    const geo = new T.PlaneGeometry(width, length, Math.ceil(width * 9), Math.max(4, Math.ceil(length * 1.5))).rotateX(-Math.PI / 2), p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, hump(p.getX(i), p.getZ(i))); geo.computeVertexNormals(); g.add(flagsOf(new T.Mesh(geo, new T.MeshLambertMaterial({ map })), false, true)); }
  const mat = new T.MeshLambertMaterial({ flatShading: true }), geos = [lump(0, .3, 5, .62), lump(0, .34, 6, .75), lump(1, .16, 9, .66)], sets = geos.map(geo => ({ geo, S: [] }));
  for (let i = 0; i < count; i++) { const v = Array.from({ length: 16 }, r), big = v[0] < .16, x = (v[1] - .5) * width, z = (v[2] - .5) * length, s = size * (big ? .85 + 1.1 * v[3] ** 2 : .35 + .5 * v[3]); sets[big ? 2 : v[4] < .5 ? 0 : 1].S.push({ x, z, y: hump(x, z) + s * .22, s, sx: s * (.8 + .5 * v[5]), sz: s * (.8 + .5 * v[6]), rx: (v[7] - .5) * .9, ry: v[8] * TAU, rz: (v[9] - .5) * .9, v, c: vary(pick(colors, r), r, .07) }); }
  for (const q of sets) { q.mesh = flagsOf(new T.InstancedMesh(q.geo, mat, q.S.length), false, true); q.S.forEach((s, i) => { q.mesh.setMatrixAt(i, mat4(s.x, s.y, s.z, s.rx, s.ry, s.rz, s.sx, s.s, s.sz)); q.mesh.setColorAt(i, s.c); }); q.rest = q.mesh.instanceMatrix.array.slice(); grow(q.mesh, 4); g.add(q.mesh); }
  g.userData.kick = (tau, { x = 0, z = 0, dir = [0, 1], power = 1, radius = 1 } = {}) => { const dl = Math.hypot(dir[0], dir[1]) || 1, dx = dir[0] / dl, dz = dir[1] / dl; for (const q of sets) { q.mesh.instanceMatrix.array.set(q.rest); if (tau > 0) q.S.forEach((s, i) => { const D = Math.hypot(s.x - x, s.z - z) / radius, v = s.v; if (D > 1 || v[10] > .85 - .35 * D) return; const t = tau - D * .1 - v[11] * .08; if (t <= 0) return; const e = (1.1 - .75 * D) * power, vy = (1.4 + 3.6 * v[12] ** 1.5) * e, sp = (.5 + 3.2 * v[13]) * e, sw = (v[14] - .5) * 2.6 * e, vx = dx * sp - dz * sw + (s.x - x) * .7, vz = dz * sp + dx * sw + (s.z - z) * .7, t1 = vy / 4.905, t2 = t1 * 1.32, u = Math.min(t, t2), a = Math.min(u, t1), b = u - a, go = a + b * .45, y = s.y + vy * a - 4.905 * a * a + (b > 0 ? 4.905 * b * (t2 - t1 - b) : 0), sn = (v[15] - .5) * 26; q.mesh.setMatrixAt(i, mat4(s.x + vx * go, y, s.z + vz * go, s.rx + sn * go, s.ry + sn * .6 * go, s.rz + (v[12] - .5) * 20 * go, s.sx, s.s, s.sz)); }); q.mesh.instanceMatrix.needsUpdate = true; } };
  g.userData.height = hump; return g;
}

// ------------------------------------------------------------------ grass and trees
const WIND = stiff => ({ vert: 'uniform float uT, uK;', soft: true, pos: `{ vec3 wo = instanceMatrix[3].xyz; float gu = sin(uT * 1.9 + wo.x * .55 + wo.z * .4) + .5 * sin(uT * 4.3 + wo.z * 1.3 + wo.x) + .6; transformed += transpose(mat3(instanceMatrix)) * vec3(.8, 0., .6) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz) * gu * uK * ${stiff} * position.y * position.y; }` });
// Tufts on a verge, x across (width) and z along (length), centred, roots at y = 0. wind(t, k).
export function makeGrass({ width = 2.5, length = 12, count = 1300, seed = 1, height = .2, colors = ['#4f8f34', '#5f9f3a', '#3f7d2e', '#83a548', '#a3a552'], edge = .5 } = {}) {
  const r = rng(seed * 577 + 5), U = { uT: { value: 0 }, uK: { value: .5 } }, tuft = sd => { const q = rng(sd), pos = [], nor = [], col = [], idx = []; for (let b = 0; b < 9; b++) { const a = b / 9 * TAU + q() * .7, ox = Math.cos(a) * .035 * (1 + q()), oz = Math.sin(a) * .035 * (1 + q()), h = .55 + .6 * q(), le = (.16 + .5 * q()) * h, dx = Math.cos(a), dz = Math.sin(a), w = .05 + .035 * q(), k = pos.length / 3; for (const [t, ww] of [[0, 1], [.5, .8], [1, 0]]) for (const s of t < 1 ? [-1, 1] : [0]) { pos.push(ox + dx * le * t * t - dz * w * ww * s * .5, h * t * (1 - .12 * t), oz + dz * le * t * t + dx * w * ww * s * .5); nor.push(dx * .28, .95, dz * .28); const c = .34 + .66 * t; col.push(c * .95, c, c * .8); } idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g; };
  const m = patch(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 'grass', U, WIND('.45')), g = new T.Group();
  for (const v of [0, 1]) g.add(scatter({ geometry: tuft(41 + v), material: m, count: Math.ceil(count / 2), seed: seed * 31 + v, receiveShadow: true, pad: .15, place: (i, q) => { const x = (q() - .5) * width, z = (q() - .5) * length, near = clamp((width / 2 - Math.abs(x)) / (edge * .5 + 1e-3)), pn = noise1(x * .9 + z * .35, seed) * .5 + noise1(z * .8, seed + 3) * .5; return { x, z, y: -.01, ry: q() * TAU, s: height * (.62 + .75 * q()) * (.6 + .4 * near) * (1 + .3 * pn), color: vary(colors[clamp(Math.floor((q() * .6 + .4 * (pn * .5 + .5)) * colors.length), 0, colors.length - 1)], q, .035) }; } }));
  g.userData.wind = (t, k = .5) => { U.uT.value = t; U.uK.value = k; }; return g;
}

// Trees on a rectangle area = [width, depth], centred. kind: 'round' | 'pine' | 'mix'. About 7 m tall times scale. wind(t, k).
export function makeTrees({ count = 30, area = [40, 14], seed = 1, kind = 'mix', scale = 1, colors = ['#4d8b3a', '#5f9c3f', '#3c7434', '#77a744', '#2f6a3a'], shadow = false } = {}) {
  const U = { uT: { value: 0 }, uK: { value: .4 } }, bark = (x, y) => _c.set('#6a4a33').multiplyScalar(.6 + .4 * clamp(y / 2)).clone();
  const leaves = (cx, cy, cz, R, sd, sy = .86) => { const q = rng(sd), G = [lump(1, .13, sd, sy).scale(R, R, R)], n = 120, pos = [], nor = []; for (let i = 0; i < n; i++) { const u = q() * 2 - 1, a = q() * TAU, k = Math.sqrt(1 - u * u), dx = k * Math.cos(a), dy = u, dz = k * Math.sin(a), s = R * (.13 + .15 * q()), rr = R * (.93 + .16 * q()), base = a + q() * TAU; for (let j = 0; j < 3; j++) { const b = base + j * TAU / 3, tx = Math.cos(b) * s, ty = Math.sin(b) * s; pos.push(dx * rr - dz * tx + dx * -u * ty + dx * s * (q() - .3), dy * rr * sy + k * ty, dz * rr + dx * tx + dz * -u * ty + dz * s * (q() - .3)); nor.push(dx, dy, dz); } }
    const f = new T.BufferGeometry(); f.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); f.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); f.setIndex([...Array(n * 3).keys()]); G.push(f); const o = mergeGeometries(G), jit = rng(sd + 1); return tint(o, (x, y, z, i) => { const top = clamp(y / (R * 1.9) + .52), j = .86 + .3 * jit(); return new T.Color((.3 + .72 * top) * j, (.34 + .7 * top) * j, (.34 + .5 * top) * j); }).translate(cx, cy, cz); };
  const trunk = (h, a = .13, b = .24) => { const g = new T.CylinderGeometry(a, b, h, 7, 2, true).translate(0, h / 2, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + .12 * Math.sin(p.getY(i) * .9)); return tint(g, bark); };
  const pine = sd => { const q = rng(sd), G = [trunk(2, .1, .17)]; for (let k = 0; k < 5; k++) { const R = 1.75 * (1 - k * .17), H = 2.15 - k * .14, n = 14, g = new T.ConeGeometry(R, H, n, 2, true).translate(0, 1.35 + k * 1.12 + H / 2, 0), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) - 1.35 - k * 1.12, j = i % (n + 1) % n, e = 1 - y / H; p.setX(i, p.getX(i) * (1 - (j % 2) * .24 * e)); p.setZ(i, p.getZ(i) * (1 - (j % 2) * .24 * e)); p.setY(i, p.getY(i) - (j % 2 ? 0 : .22) * e + (noise1(j * 1.7, k + sd) * .1) * e); } g.computeVertexNormals(); G.push(tint(g, (x, y) => { const e = clamp((y - 1.35 - k * 1.12) / H), c = .3 + .62 * (1 - e) + .1 * q(); return new T.Color(c * .74, c * .9, c * .86); })); } return mergeGeometries(G); };
  const forms = { round: [() => mergeGeometries([trunk(3.2), leaves(-.75, 3.9, .2, 1.65, 11), leaves(.95, 4.25, -.25, 1.6, 12), leaves(.1, 5.5, .1, 1.5, 13)]), () => mergeGeometries([trunk(3.4, .12, .2), leaves(0, 4, 0, 1.5, 21, 1.05), leaves(.15, 5.8, .1, 1.2, 22, 1.1)])], pine: [() => pine(31), () => pine(32)] }, use = kind === 'mix' ? [...forms.round, forms.pine[0]] : forms[kind];
  const m = patch(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 'trees', U, WIND('.0022')), g = new T.Group(), sites = [], r = rng(seed * 313 + 9);
  for (let i = 0; i < count; i++) { let b = null; for (let k = 0; k < 10; k++) { const x = (r() - .5) * area[0], z = (r() - .5) * area[1], d = Math.min(9, ...sites.map(s => Math.hypot(s.x - x, s.z - z))); if (!b || d > b.d) b = { x, z, d }; if (d > 3.4 * scale) break; } sites.push(b); }   // keep them apart where there is room
  use.forEach((f, k) => { const mine = sites.filter((s, i) => i % use.length === k); if (mine.length) g.add(scatter({ geometry: f(), material: m, count: mine.length, seed: seed * 17 + k, castShadow: shadow, pad: .4, place: (i, q) => { const s = scale * (.74 + .55 * q()); return { x: mine[i].x, z: mine[i].z, ry: q() * TAU, sx: s * (.92 + .16 * q()), sy: s * (.9 + .25 * q()), sz: s * (.92 + .16 * q()), color: vary(pick(colors, q), q, .04, .02) }; } })); });
  g.userData.wind = (t, k = .4) => { U.uT.value = t; U.uK.value = k; }; return g;
}

// ------------------------------------------------------------------ tyre wall
// Stacks of tyres along x, centred, front face towards +z at about z = 0, standing on y = 0. belt = colour(s) of the band, null = none.
export function makeTyreWall({ length = 6, rows = 4, deep = 2, seed = 1, painted = .24, colors = ['#e9e9e6', '#d4261f'], belt = ['#d4261f', '#ecece8'], shadow = true } = {}) {
  const g = new T.Group(), R = .325, H = .205, n = Math.max(1, Math.round(length / (R * 2 + .012))), step = length / n, prof = [[.185, -.07], [.215, -.094], [.275, -.1], [.306, -.084], [.322, -.05], [.325, 0], [.322, .05], [.306, .084], [.275, .1], [.215, .094], [.185, .07], [.18, 0], [.185, -.07]];
  const geo = tint(new T.LatheGeometry(prof.map(p => V2(...p)), 18), (x, y, z) => { const d = Math.hypot(x, z), k = d < .2 ? .25 : d < .3 ? .72 : Math.abs(y) > .04 ? .86 : 1; return new T.Color(k, k, k); });
  g.add(scatter({ geometry: geo, material: new T.MeshLambertMaterial({ vertexColors: true }), count: n * rows * deep, seed: seed * 41 + 1, castShadow: shadow, receiveShadow: true, place: (i, r) => { const c = i % n, j = Math.floor(i / n) % rows, k = Math.floor(i / n / rows), v = [r(), r(), r(), r(), r(), r()], p = v[0] < painted; return { x: (c - (n - 1) / 2 + (k % 2) * .5 * (n > 1 ? 1 : 0)) * step + (v[1] - .5) * .03, y: H * (j + .5) + .002, z: -R - k * R * 1.78 + (v[2] - .5) * .03, ry: v[3] * TAU, rx: (v[4] - .5) * .03, rz: (v[5] - .5) * .03, color: p ? vary(pick(colors, r), r, .04) : vary('#26282c', r, .025) }; } }));
  if (belt) { const cs = [].concat(belt), seg = 10, h = Math.min(.46, H * rows * .5), geo2 = new T.PlaneGeometry(length, h, n * seg, 1), p = geo2.attributes.position; for (let i = 0; i < p.count; i++) { const u = mod((p.getX(i) + length / 2) / step, 1) - .5; p.setZ(i, .012 - R + Math.sqrt(Math.max(0, R * R - Math.min(.055, (u * step) ** 2)))); } geo2.translate(0, H * rows * .56, 0); geo2.computeVertexNormals();
    const map = canvasTex(256, 64, (c, w, hh) => { const q = rng(5); for (let i = 0; i < 2; i++) { c.fillStyle = cs[i % cs.length]; c.fillRect(i * w / 2, 0, w / 2, hh); } for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(20,18,16,${.05 + .12 * q()})`; c.fillRect(q() * w, q() * hh, 1 + 14 * q(), 1 + q()); } c.fillStyle = 'rgba(0,0,0,.3)'; c.fillRect(0, 0, w, 3); c.fillRect(0, hh - 3, w, 3); for (const x of [.04, .46, .54, .96]) for (const y of [.25, .75]) { c.fillStyle = '#2b2d31'; c.beginPath(); c.arc(x * w, y * hh, 4, 0, TAU); c.fill(); c.fillStyle = '#b9bdc4'; c.beginPath(); c.arc(x * w - .6, y * hh - .8, 2.5, 0, TAU); c.fill(); } }, Math.max(1, Math.round(n / 4)), 1);
    g.add(flagsOf(new T.Mesh(geo2, new T.MeshLambertMaterial({ map, side: T.DoubleSide })), false, true)); }
  g.userData.size = [length, H * rows, R * 2 + (deep - 1) * R * 1.78]; return g;
}

// ------------------------------------------------------------------ floodlights
// Masts in a row along x, centred, lamps facing +z and tilted down. on(k) = brightness. userData.heads = lamp positions (local) for look().rays.
export function makeFloodlights({ count = 4, spacing = 14, height = 16, color = '#eaf2ff', power = 7, tilt = .42, halo = .5 } = {}) {
  const g = new T.Group(), steel = (x, y) => new T.Color(.2, .22, .25).multiplyScalar(.75 + .25 * clamp(y / height)), rows = 3, cols = 4, r = .34, G = [], L = [];
  const mast = new T.CylinderGeometry(.13, .3, height, 8, 1, true).translate(0, height / 2, -.35), bar = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z), lift = o => o.rotateX(tilt).translate(0, height, 0);
  G.push(tint(mast, steel)); for (let j = 0; j < rows; j++) G.push(tint(lift(bar(cols * .82 + .2, .09, .12, 0, (j - 1) * .82, -.2)), steel)); for (const s of [-1, 0, 1]) G.push(tint(lift(bar(.09, rows * .82, .1, s * 1.4, 0, -.28)), steel));
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const x = (i - (cols - 1) / 2) * .82, y = (j - 1) * .82; G.push(tint(lift(new T.CylinderGeometry(r, r * .62, .3, 12, 1, true).rotateX(Math.PI / 2).translate(x, y, -.05)), () => new T.Color(.1, .11, .13))); L.push(lift(new T.CircleGeometry(r * .93, 14).translate(x, y, .08))); }
  const place = i => ({ x: (i - (count - 1) / 2) * spacing }), U = { uP: { value: power }, uC: { value: lin(color) } }, HU = { uP: { value: halo }, uC: U.uC, uR: { value: 3.4 } };
  g.add(scatter({ geometry: mergeGeometries(G), material: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), count, place }));
  const lens = new T.ShaderMaterial({ uniforms: U, vertexShader: 'varying vec2 vU; varying float vF; void main() { vU = uv * 2. - 1.; vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); vF = dot(normalize(normalMatrix * mat3(instanceMatrix) * normal), normalize(-p.xyz)); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float uP; uniform vec3 uC; varying vec2 vU; varying float vF; void main() { float d = length(vU); vec3 c = uC * uP * (.35 + .65 * smoothstep(1.05, .2, d)) * mix(.35, 1., smoothstep(-.1, .55, vF)) + .03; gl_FragColor = vec4(c, 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
  g.add(scatter({ geometry: mergeGeometries(L), material: lens, count, place }));
  if (halo) { const h = scatter({ geometry: new T.PlaneGeometry(2, 2), count, place: i => ({ ...place(i), y: height, z: .4 }), pad: 6, material: additive({ uniforms: HU, vertexShader: 'uniform float uR; varying vec2 vU; void main() { vU = uv * 2. - 1.; vec4 p = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.); p.xy += position.xy * uR; p.z += .8; gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float uP; uniform vec3 uC; varying vec2 vU; void main() { float d = clamp(1. - length(vU), 0., 1.); gl_FragColor = vec4(uC * uP * (d * d * d * .9 + d * .06), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }) }); h.renderOrder = 2; g.add(h); }
  g.userData.heads = Array.from({ length: count }, (_, i) => new T.Vector3((i - (count - 1) / 2) * spacing, height, .2)); g.userData.on = k => { U.uP.value = power * k; HU.uP.value = halo * k; }; return g;
}
