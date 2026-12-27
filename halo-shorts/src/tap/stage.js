// The tap-to-the-beat stage shared by t1, t2 and t3. Notes ride a road toward the pads; a note's centre reaches the pad centre at exactly its beat.
// Everything that moves is a function of the beat and repeats after `beats`, so the last frame runs into the first one.
// A theme gives: colors, limbs ('hand' | 'foot' per lane), spacing, note style, floor, sky, build(api) => { at(b, st) }, look(b, st), text.
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pbr, studioEnv } from '../kit/textures.js'; import { makeMirrorFloor, makeBeam, makeDust } from '../kit/optics.js';
import { lerp, seg, clamp, smooth, easeIn, easeOut, back, rng, noise1, project, label, pill, flash, C } from '../kit/ui.js';

export const U = 3.0, FAR = 11.5, BACK = 2.2;                                     // metres per beat, how many beats ahead things exist, and behind
export const makeTap = theme => async function ({ T, W, H, duration, getRenderer }) {
  const id = new URLSearchParams(location.search).get('v'), chart = await (await fetch(`/audio/${id}.chart.json`)).json(), N = chart.beats, spb = 60 / chart.bpm, DROP = chart.drop, PI = Math.PI;
  const R = getRenderer(), scene = new T.Scene(), cam = new T.PerspectiveCamera(52, W / H, .1, 260), V = (x, y, z) => new T.Vector3(x, y, z), mod = (a, n) => ((a % n) + n) % n;
  const lanes = chart.lanes, nl = lanes.length, gap = theme.gap, X = lanes.map((_, i) => (i - (nl - 1) / 2) * gap), half = X[nl - 1] + gap * .62, col = lanes.map((l, i) => new T.Color(theme.colors[i]));
  const notes = chart.notes.map(n => ({ ...n, i: lanes.indexOf(n.lane) })), rel = (s, b) => mod(s - b + BACK, N) - BACK, zOf = r => -r * U;      // beats until a thing arrives, wrapped round the loop
  const hdr = (c, k) => new T.Color(c).multiplyScalar(k), basic = (c, k = 1, o = {}) => new T.MeshBasicMaterial({ color: hdr(c, k), ...o }), std = (color, roughness = .5, metalness = 0, o = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...o });
  const add = (p, g, m, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
  const ADD = { blending: T.AdditiveBlending, transparent: true, depthWrite: false, fog: false };
  scene.fog = new T.Fog(theme.fog, theme.fogNear ?? 15, theme.fogFar ?? 36); scene.background = null; scene.environment = studioEnv(R, theme.env); scene.environmentIntensity = theme.envI ?? .7;

  // ---- instancing: one draw call per kind of thing, matrices rewritten every frame
  const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = V(0, 0, 0), S = V(1, 1, 1), K = new T.Color();
  const many = (g, m, n, o = {}) => { const h = new T.InstancedMesh(g, m, n); h.frustumCulled = false; h.count = 0; h.castShadow = !!o.cast; h.receiveShadow = !!o.receive; if (o.color !== false) h.setColorAt(0, K.set(1, 1, 1)); (o.parent || scene).add(h);
    h.begin = () => { h.count = 0; return h; }; h.put = (x, y, z, { rx = 0, ry = 0, rz = 0, s = 1, sx = s, sy = s, sz = s, c = null, k = 1 } = {}) => { if (h.count >= n) return; M.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(sx, sy, sz)); h.setMatrixAt(h.count, M); if (h.instanceColor) h.setColorAt(h.count, c ? K.set(c).multiplyScalar(k) : K.setRGB(k, k, k)); h.count++; };
    h.end = () => { h.instanceMatrix.needsUpdate = true; if (h.instanceColor) h.instanceColor.needsUpdate = true; }; return h; };
  const white = () => new T.MeshBasicMaterial({ color: '#ffffff' });                // glow parts take their brightness from the instance colour (above 1 = bloom)

  // ---- light
  const key = new T.SpotLight(theme.key ?? '#ffffff', 1, 0, .62, .7, 2); key.position.set(-3.2, 8.5, 4.5); key.target.position.set(0, 0, -.6); key.intensity = 240 * (theme.keyI ?? 1); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0006; key.shadow.normalBias = .02; key.shadow.camera.near = 3; key.shadow.camera.far = 20; scene.add(key, key.target);
  const hemi = new T.HemisphereLight(theme.hemi?.[0] ?? '#8fa8ff', theme.hemi?.[1] ?? '#22242c', theme.hemi?.[2] ?? .8); scene.add(hemi);
  const lamps = X.map((x, i) => { const l = new T.PointLight(col[i], 0, 7, 2); l.position.set(x, .9, .1); scene.add(l); return l; });

  // ---- floor: PBR texture that scrolls with the notes + planar mirror
  const F = theme.floor, base = pbr(F.name, { repeat: [F.w / F.tile, F.d / F.tile], fresh: true, ...(F.pbr || {}) }), floor = makeMirrorFloor({ width: F.w, depth: F.d, strength: F.strength ?? .6, rough: F.rough ?? .25, base, puddles: F.puddles ?? 0, res: F.res ?? .3, fresnel: F.fresnel ?? .35, tint: F.tint ?? '#ffffff', y: 0 }); floor.position.z = -F.d / 2 + 7; scene.add(floor);
  const scroll = [...new Set([floor.material.map, floor.material.normalMap, floor.material.roughnessMap].filter(Boolean))], turns = Math.round(N * U / F.tile);
  const mirror = [];                                                                // what the mirror shows

  // ---- lane lines and beat lines
  const line = many(new T.BoxGeometry(1, .02, 1), white(), 60), railG = new RoundedBoxGeometry(.09, .1, 1, 2, .03), rail = many(railG, white(), nl + 1);
  const sheet = add(scene, new T.PlaneGeometry(half * 2, 46).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: theme.road ?? '#04050a', transparent: true, opacity: theme.roadA ?? .45, depthWrite: false }), 0, .008, -18); sheet.renderOrder = 1;

  // ---- notes
  const ns = theme.note({ T, pbr, std, basic, mergeGeometries, RoundedBoxGeometry, gap }), kinds = ns.parts.map(p => ({ ...p, h: many(p.g, p.glow ? white() : p.m, 60, { cast: !p.glow }) })), R0 = ns.r;
  const barBody = many(new RoundedBoxGeometry(1, .1, 1, 2, .05), new T.MeshBasicMaterial({ transparent: true, opacity: .62 }), 16), barEdge = many(new T.BoxGeometry(1, .14, 1), white(), 32), chev = many((() => { const s = new T.Shape(); s.moveTo(-.5, -.18); s.lineTo(0, .22); s.lineTo(.5, -.18); s.lineTo(.5, -.42); s.lineTo(0, -.02); s.lineTo(-.5, -.42); return new T.ShapeGeometry(s).rotateX(-PI / 2); })(), white(), 60);
  const halo = many(new T.PlaneGeometry(1, 1).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: dot(), ...ADD }), 80); halo.renderOrder = 2;
  function dot() { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.42)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); }

  // ---- pads
  const padR = R0 * 1.16, pads = X.map((x, i) => { const g = new T.Group(); g.position.set(x, 0, 0); scene.add(g); const b = add(g, new T.CylinderGeometry(padR * 1.06, padR * 1.16, .1, 56), pbr('carbon', { repeat: 2 }), 0, .05); b.receiveShadow = true;
    const ring = add(g, new T.TorusGeometry(padR, .055, 12, 72).rotateX(PI / 2), basic(col[i], 1), 0, .11), ring2 = add(g, new T.TorusGeometry(padR * .62, .018, 8, 56).rotateX(PI / 2), basic(col[i], 1), 0, .105), fill = add(g, new T.CircleGeometry(padR * .97, 48).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: dot(), color: col[i], ...ADD }), 0, .108);
    const wave = add(scene, new T.RingGeometry(.86, 1, 72).rotateX(-PI / 2), new T.MeshBasicMaterial({ color: col[i], ...ADD, side: T.DoubleSide }), x, .03), beam = makeBeam({ from: [x, .05, 0], to: [x, 5.2, -.4], r0: padR * .8, r1: padR * 1.05, color: theme.colors[i], intensity: 1.25, haze: .45, floor: -9, falloff: 1.5 }); scene.add(beam); return { g, ring, ring2, fill, wave, beam }; });
  const spark = many(new T.BoxGeometry(.017, .017, 1), new T.MeshBasicMaterial({ color: '#ffffff', ...ADD }), 420); spark.renderOrder = 8;

  // ---- hands and feet
  const limbs = theme.limbs.map((kind, i) => { const g = new T.Group(), side = X[i] < 0 ? -1 : 1, body = kind === 'hand' ? makeGlove(theme.kit, col[i], side) : makeBoot(theme.kit, col[i], side); g.add(body.o); if (body.leg) g.add(body.leg); g.position.set(X[i], 0, 0); g.scale.setScalar(theme.scale?.[kind] ?? 1); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g); return { g, kind, side, ...body }; });
  function makeGlove(k, c, side) {
    const o = new T.Group(), fab = pbr('fabric', { color: k.glove, repeat: 2, fresh: true }), acc = std(k.trim, .45), glow = basic(c, 1.5), sleeve = pbr('fabric', { color: k.suit, repeat: 3, fresh: true }), cap = (r, l, x, y, z, rx, ry = 0) => new T.CapsuleGeometry(r, l, 5, 14).rotateX(PI / 2).translate(0, 0, -l / 2).rotateX(rx).rotateY(ry).translate(x, y, z), un = g => { const q = g.index ? g.toNonIndexed() : g; return q; };
    const f = [-.285, -.097, .097, .285], L = [.30, .38, .36, .26], parts = [un(new RoundedBoxGeometry(.80, .27, .74, 5, .125).translate(0, .17, .52))], pads2 = [], strip = [];
    f.forEach((x, j) => { const n = side < 0 ? j : 3 - j, l = L[n], a = -x * .32; parts.push(un(cap(.103, l, x, .17, .2, .10, a))); const ex = x + Math.sin(-a) * -l * -1, ez = .2 - Math.cos(a) * l; parts.push(un(cap(.098, l * .62, x + Math.sin(a) * -l, .17 + Math.sin(.10) * l, ez, -.38, a))); pads2.push(un(new RoundedBoxGeometry(.15, .07, .17, 3, .03).translate(x, .31, .24))); strip.push(un(new RoundedBoxGeometry(.05, .035, l * .8, 2, .015).translate(0, .1, -l * .45).rotateX(.10).rotateY(a).translate(x, .17, .16))); });
    parts.push(un(cap(.112, .26, -side * .40, .13, .62, .02, side * .72)), un(cap(.104, .2, -side * .57, .13, .425, -.1, side * .34)));                       // thumbs point inward
    add(o, mergeGeometries(parts), fab); add(o, mergeGeometries(pads2), acc); add(o, mergeGeometries(strip), glow); add(o, new RoundedBoxGeometry(.5, .05, .3, 3, .02).translate(0, .315, .58), acc); add(o, new RoundedBoxGeometry(.3, .03, .07, 2, .012).translate(0, .35, .58), glow);
    const cuff = new T.CylinderGeometry(.27, .33, .34, 36).rotateX(PI / 2).scale(1.18, .72, 1).translate(0, .18, 1.0); add(o, cuff, acc); add(o, new T.TorusGeometry(.33, .025, 10, 44).scale(1.18, .72, 1).translate(0, .18, 1.17), glow); const leg = new T.Group(); leg.position.set(0, .18, 1.1); add(leg, new T.CylinderGeometry(.29, .60, 5.6, 40, 1, true).rotateX(PI / 2).scale(1.12, .8, 1).translate(0, 0, 2.8), sleeve);     // the arm stays level while the hand bends at the wrist
    return { o, glow, leg };
  }
  function makeBoot(k, c, side) {
    const o = new T.Group(), hull = (wf, y0, h, n = 30, m = 26, pow = .72) => { const p = [], ix = []; for (let i = 0; i <= n; i++) { const u = i / n, w = wf(u) , hh = h(u), z = 1.12 - 1.62 * u, off = -side * .05 * Math.sin(PI * u) + -side * .06 * u * u; for (let j = 0; j <= m; j++) { const a = PI * j / m, cs = Math.cos(a), sn = Math.max(0, Math.sin(a)); p.push(off + w * Math.sign(cs) * Math.abs(cs) ** pow, y0 + hh * sn ** pow, z); } } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * (m + 1) + j, b = a + m + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); } const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(p.flatMap((v, i) => i % 3 === 0 ? [v * 1.2, p[i + 2] * 1.2] : []), 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
    const round = u => Math.sqrt(Math.max(0, 1 - Math.max(0, (u - .80) / .20) ** 2)) * Math.sqrt(Math.max(.02, 1 - Math.max(0, (.13 - u) / .13) ** 2)), wide = u => (.235 + .10 * smooth(seg(u, .3, .74))) * round(u), high = u => (.60 - .10 * smooth(seg(u, 0, .28)) - .27 * smooth(seg(u, .26, .66)) - .05 * u) * Math.pow(round(u), .7);
    const up = pbr('fabric', { color: k.boot, repeat: 2, fresh: true, side: T.DoubleSide }), acc = std(k.trim, .4), glow = basic(c, 1.5), sole = pbr('rubber', { color: k.sole ?? '#e9e9ea', fresh: true, side: T.DoubleSide }), suit = pbr('fabric', { color: k.suit, repeat: 3, fresh: true });
    add(o, hull(wide, .07, high), up); add(o, hull(u => wide(u) * 1.07 + .012, 0, u => .13 * round(u) + .012, 30, 14, .35), sole); add(o, hull(u => wide(u) * 1.085 + .014, .055, u => .035, 30, 10, .3), glow);
    const zAt = u => 1.12 - 1.62 * u; for (let i = 0; i < 5; i++) { const u = .36 + i * .085, w = wide(u) * .62, y = .07 + high(u) * .965; add(o, new T.CapsuleGeometry(.024, w * 1.5, 4, 8).rotateZ(PI / 2).rotateX(.35), i % 2 ? glow : acc, -side * .05, y, zAt(u)); }
    add(o, new RoundedBoxGeometry(.1, .3, .045, 2, .02), glow, 0, .36, 1.10); add(o, new T.TorusGeometry(.235, .05, 12, 40).rotateX(PI / 2 - .28).scale(1, 1, 1.15), acc, 0, .64, .83); const leg = new T.Group(); add(leg, new T.CylinderGeometry(.43, .235, 6, 40, 1, true).translate(0, 3, 0).rotateX(1.34), suit, 0, .56, .80); add(leg, new T.TorusGeometry(.262, .026, 10, 44).rotateX(PI / 2 + 1.34 - PI).translate(0, .115, .49), glow, 0, .56, .80); return { o, glow, leg };
  }

  // ---- what every lane is doing at beat b: envelope of the last hit, how high the limb is
  const byLane = lanes.map((_, i) => notes.filter(n => n.i === i));
  const laneAt = (i, b) => { let last = 1e9, next = 1e9, L = null, hold = 0; for (const n of byLane[i]) { const r = rel(n.beat, b), since = mod(b - n.beat, N); if (since < last) { last = since; L = n; } const nx = mod(n.beat - b, N); if (nx > 0 && nx < next) next = nx; } const τ = last * spb, dt = next * spb; if (L.hold && last < L.hold) hold = 1;
    const relT = L.hold ? Math.max(0, last - L.hold) * spb : τ, idle = .34 * smooth(seg(relT, .06, .24)), k = 1 - dt / .23; let lift = hold ? 0 : idle; if (!hold && k > 0) lift = k < .56 ? lerp(idle, 1, smooth(k / .56)) : 1 - easeIn((k - .56) / .44, 2.2);
    return { τ, e: hold ? .72 + .28 * Math.exp(-τ * 9) + .06 * Math.sin(b * PI * 8) : Math.exp(-τ * 7.5), hit: Math.exp(-τ * 9), hold, lift, note: L, relT }; };
  const energy = b => b < 16 ? lerp(.34, .55, smooth(seg(b, 6, 16))) : b < 23 ? lerp(.55, .95, seg(b, 16, 23)) : b < DROP ? .04 : b < 46 ? 1 : lerp(1, .34, smooth(seg(b, 46, 48)));
  const combo = b => notes.filter(n => n.beat <= b + 1e-6).length;

  const scenery = theme.build({ T, V, scene, R, cam, many, add, std, basic, hdr, pbr, white, mirror, U, FAR, BACK, N, DROP, spb, rel, zOf, half, rng, noise1, makeBeam, makeDust, mergeGeometries, RoundedBoxGeometry, ADD, dot, W, H, col, notes });
  floor.userData.only([...kinds.map(k => k.h), barBody, barEdge, rail, spark, ...pads.flatMap(p => [p.g, p.beam]), ...limbs.map(l => l.g), ...mirror]);

  function render(t) {
    const b = mod(t / spb, N), dropped = b >= DROP && b < 46, e = energy(b), beat = Math.exp(-(b % 1) * 4.2) * (b >= 23 && b < 24 ? 0 : 1), kick = b >= DROP ? Math.exp(-(b - DROP) * 1.3) : 0, st = lanes.map((_, i) => laneAt(i, b)), hits = Math.max(...st.map(s => s.hit)), B = { b, t, e, beat, kick, hits, st, dropped };
    for (const m of scroll) m.offset.y = b / N * turns;

    line.begin(); for (let i = 0; i < N; i++) { const r = rel(i, b); if (r > FAR || r < -1.6) continue; const four = i % 4 === 0; line.put(0, .022, zOf(r), { sx: half * 2, sz: four ? .07 : .03, c: theme.line, k: (four ? 1.1 : .42) * (.6 + .6 * e) * smooth(seg(r, FAR, FAR - 3)) }); } line.end();
    rail.begin(); for (let i = 0; i <= nl; i++) { const x = (i - nl / 2) * gap * (i === 0 || i === nl ? 1.24 - .24 * (nl > 2) * .55 : 1), edge = i === 0 || i === nl; rail.put(x, .04, -16, { sz: 44, sx: edge ? 1 : .45, c: theme.line, k: (edge ? 1.5 : .5) * (.5 + .7 * e + .5 * beat * e) }); } rail.end();

    for (const k of kinds) k.h.begin(); barBody.begin(); barEdge.begin(); chev.begin(); halo.begin();
    for (const n of notes) { const r = rel(n.beat, b), end = r + n.hold; if (r > FAR || end < -.02) continue; const near = smooth(seg(r, FAR, FAR - 2.5)), c = col[n.i], x = X[n.i], z0 = zOf(Math.max(r, n.hold ? 0 : -9)), on = n.hold && r <= 0;
      if (n.hold) { const z1 = zOf(Math.min(end, FAR)), l = z0 - z1, w = R0 * 1.12; if (l > .01) { barBody.put(x, .09, (z0 + z1) / 2, { sx: w, sz: l, c, k: (on ? 1.25 : .62) * near }); for (const s of [-1, 1]) barEdge.put(x + s * w / 2, .1, (z0 + z1) / 2, { sx: .05, sz: l, c, k: (on ? 4.2 : 2.3) * near }); barEdge.put(x, .1, z1, { sx: w, sz: .06, c, k: 2.3 * near }); for (let q = .55; q < n.hold; q += .5) { const zz = zOf(r + q); if (zz < z0 - .25 && r + q < FAR) chev.put(x, .16, zz, { s: .42, k: 1.5 * near }); } } }
      if (r < 0 && !n.hold) continue;                                              // a tap is gone the moment it is hit
      if (!on) for (const k of kinds) k.h.put(x, k.y ?? .16, zOf(r), { rx: ns.tilt ?? .42, ry: k.spin ? 0 : 0, rz: 0, c: k.glow || k.paint ? c : null, k: k.glow ? (k.k ?? 2.6) * near * (1 + .25 * beat) : k.paint ?? 1 });
      if (!on) halo.put(x, .03, zOf(r) + .05, { s: R0 * 4.2, c, k: .42 * near }); }
    for (const k of kinds) k.h.end(); barBody.end(); barEdge.end(); chev.end();

    // hits
    spark.begin();
    st.forEach((s, i) => { const p = pads[i], c = col[i]; p.ring.material.color.copy(c).multiplyScalar(.9 + .5 * beat * e + 5 * s.e); p.ring2.material.color.copy(c).multiplyScalar(.35 + 2.4 * s.e); p.fill.material.color.copy(c).multiplyScalar(.10 + 2.0 * s.e); p.g.position.y = -.05 * s.hit; p.beam.userData.at(t); p.beam.userData.level(s.e > .03 ? .85 * s.e * (dropped ? 1.15 : .8) : 0); lamps[i].intensity = 16 * s.e;
      const q = s.τ / .42; p.wave.visible = q < 1; if (q < 1) { p.wave.scale.setScalar(padR * (1 + 2.1 * easeOut(q))); p.wave.material.color.copy(c).multiplyScalar(1.5 * (1 - q) ** 2); } halo.put(X[i], .034, 0, { s: padR * (3 + 3 * s.hit), c, k: .22 + 1.1 * s.e });
      const burst = (age, seed, n, pw) => { if (age < 0 || age > .62) return; const r = rng(seed); for (let j = 0; j < n; j++) { const a = r() * 2 * PI, v = (1.6 + 3.6 * r()) * pw, up = (2.2 + 3.6 * r()) * pw, dr = 1 - .5 * age, x = X[i] + Math.cos(a) * v * age * dr, z = Math.sin(a) * v * .8 * age * dr - .05, y = .14 + up * age - 6.4 * age * age; if (y < .02) continue; const vy = up - 12.8 * age, hx = Math.cos(a) * v, hz = Math.sin(a) * v * .8, ln = Math.hypot(hx, vy, hz); spark.put(x, y, z, { ry: Math.atan2(hx, hz), rx: -Math.asin(vy / ln), sz: .05 + .035 * ln, s: 1, c: r() < .3 ? '#ffffff' : c, k: 9 * (1 - age / .62) ** 1.6 }); } };
      if (s.note) { burst(s.τ, 100 * s.note.beat + i, s.note.beat === DROP ? 60 : dropped ? 30 : 20, s.note.beat === DROP ? 1.5 : 1); if (s.hold || (s.note.hold && s.relT < .6)) for (let k = 0; k < 8; k++) { const a = s.τ - k * .085; if (a >= 0 && a <= s.note.hold * spb + .6) { const born = Math.floor(s.τ / .085) - k; if (born >= 0 && born * .085 < s.note.hold * spb) burst(s.τ - born * .085, 7000 + born * 13 + i, 7, .75); } } }
      const l = limbs[i], u = s.lift, z0 = theme.limbZ?.[l.kind] ?? 0; if (l.kind === 'hand') { l.g.position.set(X[i] + l.side * .02, .10 + .44 * u, .40 + .30 * u + z0); l.leg.rotation.x = -.05 - .36 * u; l.g.rotation.set(.05 + .40 * u, l.side * .10, -l.side * .06 * u); l.g.scale.set(1, 1 - .12 * s.hit, 1).multiplyScalar(theme.scale?.hand ?? 1); }
      else { l.g.position.set(X[i] + l.side * .02, .06, .50 + z0); l.o.position.set(0, 0, 0); const h = V(0, 0, 1.05); l.o.rotation.x = .46 * u; l.o.position.y = Math.sin(.46 * u) * 1.05 + .02; l.o.position.z = 1.05 - Math.cos(.46 * u) * 1.05; l.g.rotation.y = -l.side * .07; l.leg.position.set(0, .10 * u, .24 * u); }
      l.glow.color.copy(c).multiplyScalar(1.1 + 3 * s.e); });
    spark.end(); halo.end();
    hemi.intensity = (theme.hemi?.[2] ?? .8) * (.35 + .75 * e); key.intensity = 240 * (theme.keyI ?? 1) * (.45 + .6 * e); scene.environmentIntensity = (theme.envI ?? .7) * (.45 + .65 * e);
    scenery.at(B);

    // camera: a slow sway, a push on every hit, a punch at the drop
    const w = 2 * PI * b / N, sh = kick * .5 + (dropped ? .07 : .03) * hits, dz = -.5 * smooth(seg(b, 16, 23)) * (b < DROP ? 1 : 0) + .55 * kick; cam.fov = 52 + 9 * kick - 2.2 * smooth(seg(b, 16, 23.6)) * (b < DROP ? 1 : 0) - .7 * beat * e; cam.updateProjectionMatrix();
    cam.position.set(.16 * Math.sin(w * 3) + .10 * sh * noise1(t * 21, 1), theme.camY ?? 3.42 + .05 * Math.sin(w * 4) + .12 * sh * noise1(t * 23, 2), 6.15 + dz); cam.lookAt(.05 * Math.sin(w * 3), .0 + .02 * hits, -4.15); cam.rotation.z += .012 * Math.sin(w * 6) + .02 * sh * noise1(t * 19, 3);
    cam.updateMatrixWorld(); floor.userData.update(R, scene, cam); R.render(scene, cam);
  }

  function overlay(t, ctx) {
    const b = mod(t / spb, N), T0 = theme.text, beat = Math.exp(-(b % 1) * 5), e = energy(b);
    if (b >= DROP && b < DROP + .5) flash(ctx, .85 * Math.exp(-(b - DROP) * spb * 11), theme.flash ?? '255,255,255');
    if (b < 6.6) { const a = 1 - smooth(seg(b, 6.1, 6.6)), k = 1 + .035 * beat; label(ctx, T0.title[0], 540, 236, { size: 122, k, a, maxW: 900 }); label(ctx, T0.title[1], 540, 362, { size: 104, k, a, color: theme.accent, maxW: 900 });
      const y = 480; ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = 'rgba(6,8,14,.72)'; ctx.beginPath(); ctx.roundRect(196, y - 44, 688, 88, 44); ctx.fill(); ctx.lineWidth = 9; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(268, y, 23, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.roundRect(560, y - 17, 104, 34, 17); ctx.fillStyle = '#fff'; ctx.fill(); ctx.restore(); label(ctx, 'TAP', 385, y + 2, { size: 58, a, width: .1, shadow: false }); label(ctx, 'HOLD', 768, y + 2, { size: 58, a, width: .1, shadow: false }); }
    else if (b < 23) { const n = combo(b), last = Math.max(...notes.filter(x => x.beat <= b).map(x => x.beat)), τ = (b - last) * spb, a = smooth(seg(b, 6.6, 7)) * (1 - smooth(seg(b, T0.clear ?? 22.75, (T0.clear ?? 22.75) + .25))); label(ctx, String(n), 540, 262, { size: 190, k: 1 + .26 * Math.exp(-τ * 11), a, color: '#ffffff' }); label(ctx, 'IN A ROW', 540, 388, { size: 56, a, color: theme.accent, width: .16 }); }
    else if (b < DROP) { if (T0.wait) label(ctx, T0.wait, 540, T0.waitY ?? 300, { size: 104, k: 1 + .05 * (b - 23), a: smooth(seg(b, 23.04, 23.16)) }); }
    else if (b < 27.2) { const u = (b - DROP) * spb, a = 1 - smooth(seg(b, 26.7, 27.2)); label(ctx, T0.drop, 540, 300, { size: 176, k: 1 + 1.5 * Math.exp(-u * 13) + .05 * beat, a, color: theme.accent, rot: -.035, maxW: 940 }); }
    else if (b < 45.6) { const n = combo(b), last = Math.max(...notes.filter(x => x.beat <= b).map(x => x.beat)), τ = (b - last) * spb, a = smooth(seg(b, 27.2, 27.5)) * (1 - smooth(seg(b, 45.3, 45.6))); label(ctx, String(n), 540, 262, { size: 210, k: 1 + .3 * Math.exp(-τ * 11), a, color: n >= 50 ? theme.accent : '#ffffff' }); label(ctx, 'IN A ROW', 540, 396, { size: 56, a, color: theme.accent, width: .16 }); }
    else { const u = (b - 45.6) * spb, k = back(seg(u, 0, .22)); label(ctx, T0.end[0], 540, 246, { size: 128, k, maxW: 900 }); label(ctx, T0.end[1], 540, 374, { size: 112, k, color: theme.accent, maxW: 900 }); }
    if (T0.lanes && b < 8.2) { const a = 1 - smooth(seg(b, 7.6, 8.2)); X.forEach((x, i) => { const [px, py] = project(V(x + (X[i] < 0 ? -1 : 1) * (theme.tagX ?? .06), .6, theme.tagZ ?? 1.55), cam, 1080, 1920); label(ctx, T0.lanes[i], px, py, { size: nl > 2 ? 44 : 60, a, color: '#ffffff', width: .2 }); }); }
  }
  const look = t => { const b = mod(t / spb, N), e = energy(b), beat = Math.exp(-(b % 1) * 4.2) * (b >= 23 && b < 24 ? 0 : 1), kick = b >= DROP ? Math.exp(-(b - DROP) * 1.6) : 0; return theme.look({ b, e, beat, kick, dropped: b >= DROP && b < 46 }); };
  return { render, overlay, look, duration };
};
