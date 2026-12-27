// v1 "Three ways to save a head": versus + loop. SHIELD = blue, AEROSCREEN = red, HALO = green.
// Everything is a pure function of t. p = seconds relative to the loop point: the end of the film is p < 0, the start is p >= 0, and nothing jumps at p = 0.
import { makeCar, makeHalo, makeShield, makeAeroscreen, makeWheel, makeDriver, MAT, DIM } from '../kit/car.js';
import { addSky, makeTrack } from '../kit/world.js';
import { makeSparks, makeSmoke, makeDebris, makeImpact } from '../kit/fx.js';
import { makeCannon } from '../kit/props.js';
import { warp } from '../kit/fx2d.js';
import { pbr } from '../kit/textures.js';
import { makeMirrorFloor, makeBeam, makeDust as makeMotes } from '../kit/optics.js';
import { makeGrass, makeTyreWall } from '../kit/scatter.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clamp, lerp, seg, smooth, easeIn, easeOut, easeInOut, back, bump, rng, noise1, shake, project, label, check, vignette, flash, at, C } from '../kit/ui.js';

const BLUE = '#4aa8ff', RED = '#ff4b3e', GREEN = '#35e06f';

// Top edge of a guard's glass (a grid of columns, the last point of each column is the top).
const topEdge = (T, g) => { const G = g.userData.glass.geometry, m = G.index.array[1], P = G.attributes.position, L = []; for (let i = m - 1; i < P.count; i += m) L.push(new T.Vector3().fromBufferAttribute(P, i)); return L; };

export default async function ({ T, W, H, words, duration, getRenderer }) {
  const R = getRenderer(), w = (s, n = 0) => at(words, s, n), mix3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
  // ---- cue times, all from the voice
  const tThree = w('three'), tHead = w('head'), tVettel = w('vettel'), tLap = w('one', 0), tMade = w('and', 0), tDizzy = w('dizzy'), tAero = w('the', 1), tFire = w('aeroscreen'), tHit = w('struggled') + .03, tFIA = w('fia'), tIndy = w('and', 1), tIndyW = w('indycar'),
    tHalo = w('the', 3), tKilo = w('seven-kilo'), tThat = w('that', 0), tCut = w('that', 0) - .04, tHold = w('hold') + .06, tTwelve = w('twelve'), tF1 = w('f1'), tPick = w('picked'), tWhich = w('which');
  const pHit = tHead + .06;                                              // the loose wheels reach the three devices on "head"

  const HALO = pbr('titanium', { color: '#25e06c', box: .3, rough: .24, env: 2.1, normal: .6 }), AERO = pbr('paint', { color: '#e8281f', box: .2, rough: .3, env: 1.3 }), IRON = pbr('concrete', { color: '#6d7684', metal: .72, rough: .5, box: .9, normal: 1.4, env: 1.2 }), CARB = pbr('carbon', { box: .05, env: 1.2 });

  // ---- the sunny track
  const S1 = new T.Scene(), sky = addSky(S1, R, 'day'), track = makeTrack(), open = makeTrack({ stands: false, trees: false, gantry: false }); S1.add(track, open); const scroll = (m, o = false) => { track.visible = !o; open.visible = o; (o ? open : track).userData.scroll(m); };
  const car = makeCar({ base: '#f4f6fa', accent: '#ff7a00', haloColor: '#18c257' }); S1.add(car); const cu = car.userData;
  for (const x of [-.475, .475]) { const m = new T.Mesh(new RoundedBoxGeometry(.186, .084, .080, 5, .032), new T.MeshStandardMaterial({ color: '#ff7a00', roughness: .3, metalness: .05, envMapIntensity: 1.2 })); m.position.set(x, .718, .576); m.castShadow = true; car.add(m); }   // smooth mirror shells
  { car.remove(cu.guards.aeroscreen); const a = makeAeroscreen({ frame: '#e8322a' }); cu.guards.aeroscreen = a; car.add(a); car.remove(cu.guards.shield); const s = makeShield({ tint: '#6fc0ff', opacity: .24 }); s.add(new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(topEdge(T, s)), 90, .0085, 10), new T.MeshStandardMaterial({ color: '#4aa8ff', roughness: .25, emissive: '#2f8fff', emissiveIntensity: .9 }))); cu.guards.shield = s; car.add(s); const swap = (g, m) => g.traverse(o => { if (o.isMesh && o !== g.userData.glass) o.material = m; }); swap(cu.guards.halo, HALO); swap(cu.guards.aeroscreen, AERO); }
  const wheel = new T.Group(), tyre = makeWheel({ front: true, tyre: '#ffffff' }); wheel.add(tyre); S1.add(wheel);
  const sparks = makeSparks({ n: 130, dir: [0, .7, .8], spread: .9, speed: 6.5, life: .7, size: 1.4 }), imp = makeImpact({ size: .42 }), puff = makeSmoke({ n: 16, size: .3, color: '#e9edf2', spread: 1.2, life: .9, alpha: .4, burst: .05 }); S1.add(sparks, imp, puff); const chips = makeSparks({ n: 46, seed: 7, dir: [-.5, .8, .7], spread: .8, speed: 4.6, life: .55, size: .62 }); S1.add(chips);

  const helm = new T.Group(); { const M = (c, r = .6, m = .1, e = 0) => new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m, emissive: c, emissiveIntensity: e }), put = (g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); helm.add(o); return o; }, dk = CARB, rub = M('#0e1014', .8, 0), gl = M('#e4002b', .75, 0), wh = M('#f4f6fa', .8, 0), suit = M('#2c3446', .9, 0), V = (...a) => new T.Vector3(...a), tube = (pts, r, m, n = 24) => put(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(q => V(...q))), n, r, 12), m), cap = (a, b, r, m) => { const A = V(...a), B = V(...b), o = put(new T.CapsuleGeometry(r, A.distanceTo(B), 6, 14), m); o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), B.sub(A).normalize()); return o; };
    const sh = new T.Shape(), a = .098, b = .054, q = .024; sh.moveTo(-a + q, -b); sh.lineTo(a - q, -b); sh.quadraticCurveTo(a, -b, a, -b + q); sh.lineTo(a, b - q); sh.quadraticCurveTo(a, b, a - q, b); sh.lineTo(-a + q, b); sh.quadraticCurveTo(-a, b, -a, b - q); sh.lineTo(-a, -b + q); sh.quadraticCurveTo(-a, -b, -a + q, -b); put(new T.ExtrudeGeometry(sh, { depth: .014, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 8 }), dk, 0, 0, -.007);
    put(new T.BoxGeometry(.078, .044, .004), M('#2fd6ff', .4, 0, .8), 0, .008, -.0125); for (let i = 0; i < 9; i++) put(new T.SphereGeometry(.0036, 10, 8), M(i < 3 ? '#35e06f' : i < 6 ? '#ff4b3e' : '#4aa8ff', .4, 0, 1.6), (i - 4) * .0125, .041, -.0125);
    [['#35e06f', -.068, .024], ['#ff4b3e', .068, .024], ['#ffd32a', -.068, -.008], ['#4aa8ff', .068, -.008], ['#ffffff', -.034, -.034], ['#ff8a1f', .034, -.034], ['#ffd32a', 0, -.034]].forEach(([c, x, y]) => put(new T.CylinderGeometry(.0078, .0078, .01, 16), M(c, .45, 0, .3), x, y, -.014, Math.PI / 2));
    for (const s of [1, -1]) { tube([[s * .088, .046, 0], [s * .122, .05, 0], [s * .139, .026, 0], [s * .139, -.022, 0], [s * .122, -.052, 0], [s * .086, -.046, 0]], .0125, rub);
      const pm = put(new T.SphereGeometry(1, 26, 20), gl, s * .152, .002, -.014, 0, 0, -s * .16); pm.scale.set(.027, .043, .027); cap([s * .152, .022, -.032], [s * .117, .036, -.021], .0112, gl); for (let i = 0; i < 4; i++) cap([s * .170, .030 - i * .020, -.004], [s * .150, .032 - i * .020, .016], .0112, gl); put(new T.BoxGeometry(.030, .020, .004), wh, s * .156, .004, -.0405, .05, -s * .35, 0);
      cap([s * .160, -.040, -.024], [s * .170, -.062, -.036], .027, wh); cap([s * .176, -.082, -.048], [s * .235, -.215, -.155], .038, suit); }
    helm.rotation.x = .34; helm.scale.setScalar(.75); helm.position.set(0, .632, .43); S1.add(helm); }

  // ---- the dark test lab: same car, a dummy in the seat, a wheel cannon in front
  const S3 = new T.Scene(), dummy = makeDriver({ base: '#d6dae0', stripe: '#ffb21a', visor: '#20242c' }); S3.background = new T.Color('#06090f'); S3.fog = new T.Fog('#070b13', 8, 26); const GLOWW = 4;
  { const E = new T.Scene(), bm = (c, k = 1) => { const m = new T.MeshBasicMaterial({ color: c, side: T.DoubleSide }); m.color.multiplyScalar(k); return m; }, bx = (sc, w, h, d, x, y, z, m) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); sc.add(o); return o; };
    bx(E, 16, 9, 30, 0, 3.4, 0, bm('#0b1019')); for (const x of [-2.2, 2.2]) bx(E, .7, .1, 18, x, 5, 2, bm('#eaf3ff', 9)); for (const z of [-8, -4, 0, 4, 8]) { bx(E, .1, 4, .35, -6, 2.4, z, bm('#58a8ff', 5)); bx(E, .1, 4, .35, 6, 2.4, z, bm('#ffb066', 4)); } bx(E, 16, .1, 30, 0, -1, 0, bm('#05070b')); const pm = new T.PMREMGenerator(R); S3.environment = pm.fromScene(E, .02).texture; S3.environmentIntensity = .85;
    const wall = pbr('galvanised', { color: '#27324a', box: 1.2, rough: .5, metal: .5 }), pan = new T.InstancedMesh(new T.BoxGeometry(.12, 5.2, 2.7), wall, 28), M = new T.Matrix4(), strips = new T.InstancedMesh(new T.BoxGeometry(.07, 4.2, .09), bm('#ffffff', GLOWW), 28), col = new T.Color(); let n = 0; for (const s of [-1, 1]) for (let i = 0; i < 9; i++) { const z = -10 + i * 3; M.makeTranslation(s * 6.4, 2.6, z); pan.setMatrixAt(n, M); M.makeTranslation(s * 6.3, 2.5, z + 1.5); strips.setMatrixAt(n, M); strips.setColorAt(n++, col.set(s < 0 ? '#4aa0ff' : '#ff9a4a')); }
    for (let i = 0; i < 5; i++) { M.makeRotationY(Math.PI / 2).setPosition((i - 2) * 3, 2.6, 14); pan.setMatrixAt(n, M); M.makeRotationY(Math.PI / 2).setPosition((i - 2) * 3 + 1.5, 2.5, 13.9); strips.setMatrixAt(n, M); strips.setColorAt(n++, col.set('#6fb8ff')); } for (let i = 0; i < 5; i++) { M.makeRotationY(Math.PI / 2).setPosition((i - 2) * 3, 2.6, -12); pan.setMatrixAt(n, M); M.makeRotationY(Math.PI / 2).setPosition((i - 2) * 3 + 1.5, 2.5, -11.9); strips.setMatrixAt(n, M); strips.setColorAt(n++, col.set('#6fb8ff')); } S3.add(pan, strips);
    const lamp = new T.InstancedMesh(new T.BoxGeometry(.5, .07, 1.7), bm('#eaf3ff', GLOWW * 1.3), 12), rail = new T.InstancedMesh(new T.BoxGeometry(.62, .06, 1.84), wall, 12); n = 0; for (const x of [-2.3, 3.3]) for (let i = 0; i < 6; i++) { M.makeTranslation(x, 3.5, -5 + i * 3.2); lamp.setMatrixAt(n, M); M.makeTranslation(x, 3.56, -5 + i * 3.2); rail.setMatrixAt(n++, M); } S3.add(lamp, rail); S3.userData.glow = [lamp, strips];
    const key = new T.DirectionalLight('#f2f7ff', 2.3); key.position.set(3.2, 6, 2.6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: .5, far: 14 }); key.shadow.normalBias = .02; const rim = new T.DirectionalLight('#58a8ff', 1.7), warm = new T.DirectionalLight('#ffa25a', 1.1); rim.position.set(-5, 2.4, -3); warm.position.set(4, 1.4, -4); S3.add(key, key.target, rim, warm, new T.HemisphereLight('#7f97bd', '#0a0d14', .55)); }
  const labFloor = makeMirrorFloor({ width: 26, depth: 40, strength: .85, rough: .13, res: .3, fresnel: .45, warp: .03, tile: 2.6, base: pbr('concrete', { color: '#1b2230', rough: .3, metal: .3, normal: .35 }) }); S3.add(labFloor);
  const beams = [[[-1.5, 3.7, 1.5], [.02, .55, .05], .85, .72], [[-2.3, 3.46, -1.8], [-1.7, 0, -1.6], .32, 1.05], [[-2.3, 3.46, 4.6], [-1.7, 0, 4.8], .4, 1.05], [[3.3, 3.46, 4.6], [2.4, 0, 4.8], .4, 1.05]].map(([from, to, k, r1], i) => { const b = makeBeam({ from, to, r0: .2, r1, color: '#dbe9ff', intensity: k, haze: .8, seed: i }); S3.add(b); return b; }), motes = makeMotes({ box: [5, 3, 7], count: 170, size: .011, color: '#dfeaff', intensity: 1.2 }); motes.position.set(-.6, 1.6, 1); S3.add(motes);
  { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const g = c.getContext('2d'); g.fillStyle = '#ffc21a'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#14171d'; for (let i = -1; i < 9; i++) { g.beginPath(); g.moveTo(i * 32, 32); g.lineTo(i * 32 + 32, 0); g.lineTo(i * 32 + 48, 0); g.lineTo(i * 32 + 16, 32); g.fill(); } const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.wrapS = T.RepeatWrapping; tx.repeat.set(5, 1); const m = new T.MeshStandardMaterial({ map: tx, roughness: .5 }); for (const x of [-1.55, 1.55]) { const o = new T.Mesh(new T.PlaneGeometry(9, .14), m); o.rotation.set(-Math.PI / 2, 0, Math.PI / 2); o.position.set(x, .004, .6); o.receiveShadow = true; S3.add(o); } }
  const cannon = makeCannon({ color: '#ffb21a' }), CZ = 6.2; cannon.position.set(0, .96, CZ); S3.add(cannon); const muzzle = new T.Mesh(new T.TorusGeometry(.445, .018, 10, 60), new T.MeshBasicMaterial({ color: '#ffb21a' })); muzzle.material.color.multiplyScalar(4); muzzle.position.set(0, .96, CZ - .06); S3.add(muzzle);
  const blast = makeSmoke({ n: 30, size: .7, color: '#cfd8e6', spread: 2.2, life: 1.2, alpha: .6, burst: .08 }); blast.position.set(0, .96, CZ - .4); S3.add(blast, dummy);

  // ---- 12 tonnes of cast iron
  const weight = new T.Group(); { const iron = IRON, bev = (w, h, d, b) => { const s = new T.Shape(); s.moveTo(-w / 2 + b, -h / 2 + b); s.lineTo(w / 2 - b, -h / 2 + b); s.lineTo(w / 2 - b, h / 2 - b); s.lineTo(-w / 2 + b, h / 2 - b); s.closePath(); const g = new T.ExtrudeGeometry(s, { depth: d - 2 * b, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 1 }); g.translate(0, 0, -d / 2 + b); return g; }, add = (g, m, x, y, z, ry = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; weight.add(o); return o; };
    add(bev(1.25, .82, .98, .045), iron, 0, .41, 0); add(bev(1.0, .08, .72, .02), iron, 0, .855, 0); add(new T.TorusGeometry(.10, .032, 14, 40), iron, 0, .98, 0, Math.PI / 2);
    const c = document.createElement('canvas'); c.width = 1024; c.height = 820; const g = c.getContext('2d'); g.fillStyle = '#ffc21a'; g.fillRect(0, 700, 1024, 120); g.fillStyle = '#14171d'; for (let i = -1; i < 10; i++) { g.beginPath(); g.moveTo(i * 120, 820); g.lineTo(i * 120 + 120, 700); g.lineTo(i * 120 + 180, 700); g.lineTo(i * 120 + 60, 820); g.fill(); } g.fillStyle = '#f6f8fb'; g.font = '480px "Archivo Black"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('12 t', 512, 350, 960); const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 8; const pt = new T.MeshStandardMaterial({ map: tx, transparent: true, roughness: .55, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const q of [1, -1]) { const o = add(new T.PlaneGeometry(.88, .705), pt, q * .627, .405, 0, q * Math.PI / 2); o.castShadow = false; const f = add(new T.PlaneGeometry(.88, .705), pt, 0, .405, q * .492, q > 0 ? 0 : Math.PI); f.castShadow = false; } S3.add(weight); }
  const topY = .938, dust = makeSmoke({ n: 26, size: .3, color: '#aeb9cb', spread: 2.4, rise: .12, life: .8, alpha: .22, burst: .04 }), hSparks = makeSparks({ n: 120, dir: [.7, .2, .2], spread: 1.3, speed: 5, life: .65, size: 1.3 }); S3.add(dust, hSparks); labFloor.userData.only([car, wheel, dummy, cannon, muzzle, weight, ...S3.userData.glow]);

  // ---- damp track for the beauty orbit, a low sun behind the stand, grass at the lens and tyres behind the kerb
  const damp = makeMirrorFloor({ width: 13, depth: 48, y: .008, strength: .95, rough: .07, res: .3, puddles: .42, damp: .5, tile: 2, base: pbr('asphalt', { color: '#8d929c', rough: .5 }) }); damp.userData.only([car]); S1.add(damp);
  const SUN = new T.Vector3(-46, 62, -120), sun = new T.Sprite(new T.SpriteMaterial({ map: (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, '#fff'); r.addColorStop(.2, 'rgba(255,255,255,.95)'); r.addColorStop(.34, 'rgba(255,255,255,.28)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })(), transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending })); sun.material.color.set('#fff1cf').multiplyScalar(5); sun.scale.setScalar(34); sun.position.copy(SUN); S1.add(sun);
  const turf = makeGrass({ width: 1.5, length: 9, count: 1100, height: .2 }), tyres = makeTyreWall({ length: 16, rows: 4 }); tyres.rotation.y = Math.PI / 2; S1.add(turf, tyres);

  // ---- the banked oval (its own scene): the car stays at the origin and the ring turns under it
  const S2 = new T.Scene(); addSky(S2, R, 'day', { shadow: 9 }); const RC = 62, BANK = .26, ring = new T.Group(); ring.position.x = RC; S2.add(ring);
  { const cv = (a, b, f) => { const c = document.createElement('canvas'); c.width = a; c.height = b; f(c.getContext('2d'), a, b); return c; }, tx = (c, ru, rv = 1) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(ru, rv); t.anisotropy = 8; return t; }, r = rng(21), y = q => (q - RC) * Math.tan(BANK);
    const lathe = (pts, m, shadow = true) => { const o = new T.Mesh(new T.LatheGeometry(pts.map(p => new T.Vector2(...p)), 220), m); m.side = T.DoubleSide; o.receiveShadow = shadow; ring.add(o); return o; };
    const asp = tx(cv(512, 512, (c, a, b) => { c.fillStyle = '#565960'; c.fillRect(0, 0, a, b); for (let i = 0; i < 9000; i++) { const v = 60 + r() * 60 | 0; c.fillStyle = `rgba(${v},${v},${v + 6},.5)`; c.fillRect(r() * a, r() * b, 10 + r() * 26, 1.4); } c.fillStyle = 'rgba(18,18,22,.33)'; c.fillRect(0, b * .36, a, b * .16); }), 44);
    lathe([[RC - 7, y(RC - 7)], [RC + 7, y(RC + 7)]], new T.MeshStandardMaterial({ map: asp, roughness: .82 })); lathe([[RC - 11, y(RC - 7) - .02], [RC - 7, y(RC - 7) - .005]], new T.MeshStandardMaterial({ color: '#7d828c', roughness: .95 })); lathe([[RC - 7, y(RC - 7) + .012], [RC - 6.8, y(RC - 6.8) + .012]], new T.MeshStandardMaterial({ color: '#ffe14a', roughness: .8 })); lathe([[1, y(RC - 7) - .1], [RC - 11, y(RC - 7) - .03]], new T.MeshStandardMaterial({ color: '#55a04a', roughness: 1 }));
    const wl = tx(cv(1024, 64, (c, a, b) => { c.fillStyle = '#f3f5f8'; c.fillRect(0, 0, a, b); ['#e8322a', '#2456d8', '#ffb21a', '#1aa39a'].forEach((q, i) => { c.fillStyle = q; c.fillRect(i * a / 4, 0, a / 7, b); }); }), 18); lathe([[RC + 7, y(RC + 7)], [RC + 7.02, y(RC + 7) + 1.25]], new T.MeshStandardMaterial({ map: wl, roughness: .7 }));
    const cr = tx(cv(1024, 256, (c, a, b) => { c.fillStyle = '#59616d'; c.fillRect(0, 0, a, b); for (let row = 0; row < 12; row++) for (let i = 0; i < 110; i++) { c.fillStyle = `hsl(${r() * 360},${50 + r() * 30}%,${45 + r() * 30}%)`; c.fillRect(i * a / 110 + r() * 2, row * b / 12 + 4, 6, 13); } }), 16); lathe([[RC + 13, y(RC + 7) + 1.2], [RC + 26, y(RC + 7) + 11]], new T.MeshStandardMaterial({ map: cr, roughness: 1 })); lathe([[RC + 7.1, y(RC + 7)], [RC + 13, y(RC + 7) + 1.2]], new T.MeshStandardMaterial({ color: '#6f7a87', roughness: 1 }));
    const n = 110, po = new T.InstancedMesh(new T.BoxGeometry(.12, 4.4, .12), new T.MeshStandardMaterial({ color: '#8b939e', roughness: .5, metalness: .4 }), n), M = new T.Matrix4(); for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; M.makeTranslation(Math.sin(a) * (RC + 7.3), y(RC + 7) + 2.2, Math.cos(a) * (RC + 7.3)); po.setMatrixAt(i, M); } ring.add(po); for (const h of [2, 2.8, 3.6, 4.3]) lathe([[RC + 7.3, y(RC + 7) + h], [RC + 7.33, y(RC + 7) + h + .035]], new T.MeshStandardMaterial({ color: '#aab2bd', roughness: .5 }), false); }
  const indyIn = new T.Group(), indy = makeCar({ base: '#16245e', accent: '#ffc21a', line: '#ffffff', helmet: { base: '#ffffff', stripe: '#e8322a' }, guard: 'aeroscreen' }); { const g = indy.userData.guards; indy.remove(g.aeroscreen); g.aeroscreen = makeAeroscreen({ frame: '#e8322a' }); indy.add(g.aeroscreen); g.aeroscreen.traverse(o => { if (o.isMesh && o !== g.aeroscreen.userData.glass) o.material = AERO; }); indy.userData.setGuard('aeroscreen'); } indyIn.add(indy); indyIn.rotation.z = -BANK; S2.add(indyIn);

  // ---- camera with a lens shift: the look point lands on (sx, sy) of the 1080 x 1920 frame, inside a band that starts at y0 and is h tall
  const cam = new T.PerspectiveCamera(50, 1080 / 1920, .04, 600);
  const view = (pos, look, fov, { sx = 540, sy = 960, roll = 0, y0 = 0, h = 1920, sh = [0, 0, 0] } = {}) => { cam.fov = fov; cam.position.set(...pos); cam.up.set(0, 1, 0); cam.lookAt(...look); cam.rotateZ(roll + sh[2]); cam.setViewOffset(1080, 1920, 540 - sx - sh[0], 960 - (sy - y0) - sh[1], 1080, h); cam.updateMatrixWorld(); };
  const full = () => { R.setScissorTest(false); R.setViewport(0, 0, W, H); R.setScissor(0, 0, W, H); };
  const band = (y0, h) => { const k = H / 1920, a = Math.round((1920 - y0 - h) * k), b = Math.round((1920 - y0) * k); R.setScissorTest(true); R.setViewport(0, a, W, b - a); R.setScissor(0, a, W, b - a); };
  const hideAll = () => { for (const o of [damp, sun, turf, tyres, helm, car, wheel, sparks, chips, imp, puff, cannon, muzzle, blast, weight, dust, hSparks]) o.visible = false; imp.scale.setScalar(1); cu.driver.visible = true; dummy.visible = false; track.position.x = 0; car.position.set(0, 0, 0); car.rotation.set(0, 0, 0); if (car.parent !== S1) S1.add(car, wheel, sparks, imp, puff); wheel.rotation.set(0, 0, 0); wheel.scale.set(1, 1, 1); tyre.rotation.set(0, 0, 0); };
  const px = (s, a) => [s[0] * a, s[1] * a, s[2] * .05];

  // ---- bullet time for the three bands. world(p) = seconds that pass in the scene, slow between the rush in and the hit
  const slow = p => { const k = lerp(1, .024, smooth(seg(p, -1.45, -.55))); return Math.max(k, smooth(seg(p, pHit - .2, pHit - .02))); }, N0 = -2.2, N1 = 4.2, DP = 1 / 480, TAB = [0]; for (let i = 1; i <= (N1 - N0) / DP + 2; i++) TAB.push(TAB[i - 1] + slow(N0 + (i - .5) * DP) * DP);
  const wt = p => { const f = clamp((p - N0) / DP, 0, TAB.length - 1.001), i = Math.floor(f); return lerp(TAB[i], TAB[i + 1], f - i); }, world = p => wt(Math.min(p, pHit)) - wt(0), WH = world(pHit);
  const B = [{ g: 'shield', name: 'SHIELD', color: BLUE, y: 0, h: 560, sy: 402, ly: 218, c: [-.18, .861, .285] }, { g: 'aeroscreen', name: 'AEROSCREEN', color: RED, y: 560, h: 450, sy: 800, ly: 622, c: [-.172, .895, .37] }, { g: 'halo', name: 'HALO', color: GREEN, y: 1010, h: 910, sy: 1252, ly: 1074, c: [-.165, .897, .39] }];
  // the loose wheel: flies at the head, stops for a moment on the device, then is thrown up and over the camera side
  const HS = .1, creep = p => .24 - .053 * p, dist = p => p < -.5 ? creep(p) + 5.2 * ((-.5 - p) / 1.1) ** 2 : p < pHit - .24 ? creep(p) : creep(p) * (1 - easeIn(seg(p, pHit - .24, pHit), 2.4)), spinAt = p => 1.9 * p - (p < -.5 ? 9 * (-.5 - p) ** 2 : 0) + (p > pHit - .24 ? 22 * (Math.min(p, pHit) - pHit + .24) ** 2 : 0);
  const WS = .6, UD = [-.80, .23, .55], flight = (p, c) => { const q = Math.max(0, p - pHit - HS) * .62, e = Math.max(0, p - pHit), L = (p < pHit ? dist(p) : 0) + .36 * WS + .02, o = UD.map((u, i) => c[i] + u * L); return { x: o[0] - 1.3 * q, y: o[1] + 3.9 * q - 4.9 * q * q, z: o[2] + .8 * q, spin: -spinAt(Math.min(p, pHit)) - q * 13, tilt: .16 + q * 2.6, sq: p < pHit ? 1 : 1 - .14 * Math.exp(-e * 9) }; };
  const bandCam = p => { const a = lerp(.53, .37, smooth(seg(p, -1.9, 3.8))), d = 2.33; return { pos: [Math.sin(a) * d, 1.08, .2 + Math.cos(a) * d], look: [0, .82, .2], fov: 62 }; };

  function drawBand(b, p, y0, h, c, sy, sh) {
    cu.setGuard(b.g); const f = flight(p, b.c); wheel.visible = p > -1.6 && p < pHit + 1.2; wheel.position.set(f.x, f.y, f.z); wheel.rotation.set(0, -.97, f.tilt); wheel.scale.set(WS * f.sq, WS, WS); tyre.rotation.x = f.spin; const e = p - pHit; chips.position.set(...b.c); imp.scale.setScalar(.8); imp.position.set(b.c[0] - .02, b.c[1] + .01, b.c[2] + .04); puff.position.set(...b.c); chips.userData.at(e < 0 ? -1 : e * .8); imp.userData.at(e < 0 ? -1 : e); puff.userData.at(e < 0 ? -1 : e * .8);
    band(y0, h); view(c.pos, c.look, c.fov, { sy, y0, h, sx: c.sx ?? 640, sh, roll: c.roll || 0 }); R.render(S1, cam);
  }
  const roadAt = p => 50 * world(p) + (p > pHit ? 26 * (p - pHit) : 0);

  // ---- shot 1 and 9: three bands
  function bands(p, slide = 1) {
    car.visible = true; const s = roadAt(p); scroll(s, true); cu.roll(s); const sh = px(shake(p, pHit, 1, .55), 26), c = bandCam(p), k = 1 - slide;
    for (const [i, b] of B.entries()) { const off = i < 2 ? -k * 1090 : k * 850; if (b.y + off < 1920 && b.y + off + b.h > 0) { const y0 = Math.max(0, b.y + off), y1 = Math.min(1920, b.y + off + b.h); if (y1 - y0 > 2) drawBand(b, p, y0, y1 - y0, c, b.sy + off, sh); } }
  }

  // ---- shot 2: the shield band grows to the whole screen, then a low tracking shot that pushes in
  const tG0 = tVettel - .05, tG1 = tVettel + .4;
  function shieldShot(t) {
    car.visible = true; const e = easeInOut(seg(t, tG0, tG1), 3), s = roadAt(tG0) + 26 * (t - tG0) + 30 * (Math.max(0, t - tG0) ** 2) / 2; scroll(s, true); cu.roll(s); const a = bandCam(t), q = seg(t, tG0, tMade), hq = easeInOut(q, 2), ha = lerp(.46, .24, hq), hd = lerp(1.95, 1.32, hq), hero = { pos: [Math.sin(ha) * hd, lerp(1.02, .84, hq), .26 + Math.cos(ha) * hd], look: [0, .785, .26], fov: 58, roll: lerp(.07, -.04, q) };
    const c = { pos: mix3(a.pos, hero.pos, e), look: mix3(a.look, hero.look, e), fov: lerp(a.fov, hero.fov, e), roll: hero.roll * e, sx: lerp(640, 540, e) }, h0 = lerp(B[0].h, 1920, e), sh = [noise1(t * 9, 4) * 5 * e, noise1(t * 11, 5) * 5 * e, 0];
    drawBand(B[0], t, 0, h0, c, lerp(B[0].sy, 980, e), sh); if (h0 < 1919) for (const [i, b] of [[0, B[1]], [B[1].h, B[2]]]) { const y0 = h0 + i; if (y0 < 1919) drawBand(b, t, y0, Math.min(b.h, 1920 - y0), a, b.sy - b.y + y0, [0, 0, 0]); }
  }

  // ---- shot 3: through the driver's eyes, inside the shield
  function insideShot(t) {
    car.visible = true; cu.setGuard('shield'); cu.driver.visible = false; const s = 400 + 46 * (t - tMade); scroll(s); cu.roll(s); { const st = Math.sin((t - tMade) * 4.2) * .20; cu.steer(st * .35); helm.visible = true; helm.rotation.z = -st; } full(); const k = smooth(seg(t, tMade, tMade + .5));
    view([Math.sin(t * 2.1) * .02 * k, .85, -.06], [Math.sin(t * 2.6) * .5 * k, .80, 6], 80, { sy: 800, roll: Math.sin((t - tMade) * 3.4) * .06 * k }); R.render(S1, cam); cu.steer(0);
  }

  // ---- shot 4: the impact test. First over the dummy's shoulder: the cannon fires at us. Then the same hit from the side, slower. The screen stays whole and the wheel bounces off
  const FL = .40, tShot = tHit - FL, VW = (CZ - 1.05) / FL, inLab = () => { if (car.parent !== S3) S3.add(car, wheel, sparks, imp, puff); car.visible = true; cu.driver.visible = false; dummy.visible = true; cu.roll(0); };
  function testWheel(tau) {                                              // tau = seconds since the hit, in scene time
    wheel.visible = true; if (tau < 0) { wheel.position.set(0, .97, .93 - tau * VW); tyre.rotation.x = tau * 14; wheel.rotation.z = .06; return; } const b = Math.exp(-tau * 14), sq = Math.exp(-tau * 26); wheel.position.set(tau * .35, .97 + 2.9 * tau - 1.2 * tau * tau, .93 + 1.5 * tau - .03 * sq); tyre.rotation.x = -tau * 5; wheel.rotation.set(0, tau * .5, .06 - tau * 1.4); wheel.scale.set(1 + .06 * b, 1 + .05 * b, 1 - .18 * b);
  }
  const rockCar = tau => { if (tau < 0) return; const h = Math.exp(-tau * 6) * Math.cos(tau * 24), push = 1 - Math.exp(-tau * 12); car.position.z = -.05 * push; car.rotation.x = -.012 * h * push; car.position.y = -.012 * h * push; dummy.position.copy(car.position); dummy.rotation.copy(car.rotation); };
  function testShot(t) {
    inLab(); beams.forEach(b => b.userData.at(t)); motes.userData.at(t); cu.setGuard('aeroscreen'); cannon.visible = muzzle.visible = true; full(); blast.userData.at(t - tShot); cannon.userData.recoil(t < tShot ? 0 : Math.exp(-(t - tShot) * 5) * smooth(seg(t, tShot, tShot + .05))); dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0);
    if (t < tFIA) { const e = t - tHit, tau = e < 0 ? e : Math.max(0, e - .1) * .34; if (t < tShot) { wheel.visible = true; wheel.position.set(0, .97, CZ + .1 + .02 * Math.sin(t * 90) * seg(t, tAero + .1, tShot)); } else testWheel(tau); rockCar(e < 0 ? -1 : e * .5);
      sparks.position.set(0, .92, .62); imp.position.set(0, .95, .7); puff.position.set(0, .9, .7); sparks.userData.at(e < 0 ? -1 : e * .5); imp.userData.at(e < 0 ? -1 : e); puff.userData.at(e < 0 ? -1 : e * .8);
      const q = easeInOut(seg(t, tAero, tHit), 2), kick = e < 0 ? 0 : 1 - Math.exp(-e * 12), sh = px(shake(t, tHit, 1, .6), 46), sb = px(shake(t, tShot, 1, .22), 14); view([lerp(.92, .60, q) + .04 * kick, lerp(1.30, 1.17, q) + .05 * kick, lerp(-1.75, -1.32, q) - .30 * kick], [-.03, .86, .55], 60, { sy: 905, sx: 540, roll: lerp(.05, -.02, q) - .03 * kick, sh: sh.map((v, i) => v + sb[i]) }); }
    else { const e = t - tFIA, tau = -.035 + e * .15; testWheel(tau); rockCar(tau < 0 ? -1 : tau * 1.5); sparks.position.set(0, .92, .62); puff.position.set(0, .9, .7); sparks.userData.at(tau < 0 ? -1 : tau * 2); puff.userData.at(tau < 0 ? -1 : tau * 3.4); const q = seg(t, tFIA, tIndy), a = lerp(1.16, 1.58, q), D = lerp(2.55, 2.1, q); view([Math.sin(a) * D, .76, .34 + Math.cos(a) * D], [0, .88, .34], 60, { sy: 1020, sx: 570, roll: -.035, sh: px(shake(t, tFIA + .23, .5, .5), 16) }); }
    labFloor.userData.update(R, S3, cam); R.render(S3, cam);
  }

  // ---- shot 5: the oval. The camera runs just ahead of the car, then the car comes past
  const tBy = tIndyW + 1.02, oD = t => { const u = t - tBy; return u < 0 ? 1.5 * -u + 2.6 * u * u : -(9 * u + 26 * u * u); };       // metres from the car to the camera along the track, positive = camera ahead
  function ovalShot(t) {
    const d = oD(t), ph = d / RC, s = 74 * (t - tIndy) + (t > tBy ? 20 * (t - tBy) ** 2 : 0); ring.rotation.y = -s / RC; indy.userData.roll(s); indy.userData.steer(.03); full(); const rr = RC - 2.55, y = -2.55 * Math.tan(BANK) + .34, pos = [RC - Math.cos(ph) * rr, y, Math.sin(ph) * rr], f = smooth(seg(d, 2.2, -.6)); view(pos, [0, .62, lerp(.45, -.2, f) + Math.min(0, d) * .06], lerp(56, 44, smooth(seg(-d, 2, 16))), { sy: 1010, roll: -.13, sh: [noise1(t * 14, 1) * 8, noise1(t * 15, 2) * 8, 0] }); R.render(S2, cam);
  }

  // ---- shot 6 and 7: slow orbit round the halo, then 12 tonnes land on it
  function haloShot(t) {
    full(); if (t < tCut) { car.visible = damp.visible = sun.visible = true; cu.setGuard('halo'); const m = 6 * (t - tHalo), q = seg(t, tHalo, tCut), k = smooth(q) * .6 + q * .4, z = easeInOut(seg(t, tHalo, tKilo + .35), 2), a = lerp(1.50, .66, k), D = lerp(lerp(3.5, 2.0, z), 1.72, k); scroll(27 + m); damp.position.z = -((27 + m) % 24); cu.roll(m); view([Math.sin(a) * D, lerp(lerp(.50, .92, z), 1.08, k), .08 + Math.cos(a) * D], [0, lerp(.66, .80, z), .06], 52, { sy: lerp(900, 1010, z), roll: lerp(-.05, .05, k) }); damp.userData.update(R, S1, cam); R.render(S1, cam); return; }
    inLab(); beams.forEach(b => b.userData.at(t)); motes.userData.at(t); cu.setGuard('halo'); weight.visible = true; const e = t - tHold, q = seg(t, tCut, tF1), drop = tHold - .30, dip = e < 0 ? 0 : -.016 * (1 - Math.exp(-e * 30)) - .012 * Math.exp(-e * 7) * Math.sin(e * 30); car.position.y = dip; dummy.position.set(0, dip, 0); dummy.rotation.set(0, 0, 0);
    weight.position.set(0, topY + (e < 0 ? .62 * (1 - easeIn(seg(t, drop, tHold), 2)) + .012 * Math.sin((t - tCut) * 9) * seg(-e, 0, .3) : dip), .27); dust.position.set(0, .95, .2); dust.userData.at(e < 0 ? -1 : e * .9); hSparks.position.set(.24, topY, .25); hSparks.userData.at(e < 0 ? -1 : e * .8);
    const a = lerp(1.36, 1.02, q), D = lerp(3.0, 2.55, easeOut(q, 2)), sh = px(shake(t, tHold, 1, .7), 50); view([Math.sin(a) * D, lerp(.70, .62, q), .12 + Math.cos(a) * D], [0, .92, .12], 60, { sy: 1130, sh, roll: lerp(-.03, .03, q) }); labFloor.userData.update(R, S3, cam); R.render(S3, cam);
  }

  // ---- shot 8: the halo car closes in, hangs beside the camera for a moment, then it is gone
  const pD = t => { const a = tPick - .08, b = tPick + .56; return t < a ? 2.55 + 7 * (a - t) + 34 * (a - t) ** 2 : t < b ? lerp(2.55, 1.35, (t - a) / (b - a)) : 1.35 - 2 * (t - b) - 200 * (t - b) ** 2; };
  function passShot(t) {
    car.visible = true; cu.setGuard('halo'); cu.light.material.emissiveIntensity = 6; const d = pD(t), a = tPick - .08, b = tPick + .56, s = t < a ? -70 * (a - t) : t < b ? 6 * (t - a) : 6 * (b - a) + 6 * (t - b) + 130 * (t - b) ** 2; scroll(s + 24); track.position.x = -4.75; sun.visible = turf.visible = tyres.visible = true; turf.position.set(3.05, 0, d); turf.userData.wind(t, 1); tyres.position.set(-15.2, 0, 6 * (b - a) - s - 2); cu.roll(s); full(); view([2.75, .50, d + .1], [0, .77, clamp(d * .16, -3, .5) - .02], lerp(39, 33, smooth(seg(Math.abs(d), 3, 26))), { sy: 1010, roll: .05, sh: [noise1(t * 17, 1) * 7, noise1(t * 16, 2) * 7, 0] }); R.render(S1, cam);
  }

  const SLIDE = .3;
  return {
    sub(t) { if (t > tG0 && t < tG1 + .05) return 1; if (t > tG1 && t < tMade) return 2; if (t > tMade && t < tAero) return 1; if (t > tShot && t < tHit) return 3; if (t > tIndy && t < tHalo) return 3; if (t > tF1 && t < tWhich) return Math.abs(pD(t)) > 3 ? 3 : 1; if (t > tHold - .34 && t < tHold) return 3; if (t > pHit - .12 && t < pHit) return 3; return 1; },
    render(t) {
      hideAll(); if (t < tG0) bands(t); else if (t < tMade) shieldShot(t); else if (t < tAero) insideShot(t); else if (t < tIndy) testShot(t); else if (t < tHalo) ovalShot(t); else if (t < tF1) haloShot(t); else if (t < tWhich) passShot(t); else bands(t - duration, easeOut(seg(t, tWhich, tWhich + SLIDE), 3)); full();
    },
    look(t) {
      const lab = (t >= tAero && t < tIndy) || (t >= tCut && t < tF1), sunny = o => ({ grade: 'sunny', bloom: .3, threshold: 1, vignette: .2, ...o });
      if (lab) return { grade: { preset: 'cool', contrast: 1.14, saturation: 1.12, temp: -.06 }, bloom: .7, threshold: 1, vignette: .34, exposure: 1.12 };
      if ((t >= tHalo && t < tCut) || (t >= tF1 && t < tWhich)) { const q = project(SUN, cam); return sunny({ rays: q[2] < 1 ? { x: clamp(q[0], -300, 1380), y: clamp(q[1], -300, 1200), strength: t < tCut ? .6 : .38, color: '#ffe2ae' } : undefined }); }
      return sunny({});
    },
    overlay(t, c, gl) {
      const pop = (t0, d = .2) => seg(t, t0, t0 + d);
      const names = (p, slide, k = 1) => { for (const [i, b] of B.entries()) { const off = i < 2 ? -(1 - slide) * 1090 : (1 - slide) * 850; if (i) { c.fillStyle = '#0a0b0f'; c.fillRect(0, b.y + off - 7, 1080, 14); } const u = 1 + .10 * bump(p, tThree + i * .22, tThree + i * .22 + .3, .12); label(c, b.name, 768, b.ly + off, { size: 96 * u, color: b.color, k, maxW: 500 }); } };
      if (t < tG0) { names(t, 1); flash(c, .5 * Math.exp(-Math.max(0, t - pHit) * 16) * (t >= pHit ? 1 : 0)); }
      else if (t < tMade) { const e = easeInOut(seg(t, tG0, tG1), 3), h0 = lerp(B[0].h, 1920, e); if (h0 < 1919) for (const [i, b] of [[0, B[1]], [B[1].h, B[2]]]) { c.fillStyle = '#0a0b0f'; c.fillRect(0, h0 + i - 7, 1080, 14); label(c, b.name, 768, h0 + i + b.ly - b.y, { size: 96, color: b.color, maxW: 500 }); } label(c, 'SHIELD', lerp(768, 540, e), lerp(B[0].ly, 480, e), { size: 96, color: BLUE }); label(c, '1 LAP', 540, 305, { size: 190, k: pop(tLap) }); }
      else if (t < tAero) { const k = smooth(seg(t, tMade + .1, tDizzy + .1)); warp(c, gl, t - tMade, { k, amp: 46, mode: 'dizzy' }); flash(c, .55 * Math.exp(-(t - tMade) * 14)); if (t > tDizzy) { const s = 'DIZZY', d = 142; for (let i = 0; i < 5; i++) label(c, s[i], 540 + (i - 2) * d + Math.sin(t * 5 + i) * 10, 330 + Math.sin(t * 7 + i * 1.1) * 26, { size: 180, color: BLUE, k: pop(tDizzy + i * .03), rot: Math.sin(t * 6 + i * .9) * .14 }); } }
      else if (t < tIndy) { if (t < tHit) label(c, 'AEROSCREEN', 540, 330, { size: 120, color: RED, k: 1 }); else { label(c, 'NEEDED', 540, 262, { size: 116, k: pop(tHit) }); label(c, 'MORE WORK', 540, 402, { size: 158, color: RED, k: pop(tHit + .22) }); } flash(c, t >= tHit ? .75 * Math.exp(-(t - tHit) * 15) : 0); }
      else if (t < tHalo) { label(c, 'INDYCAR', 540, 290, { size: 160, color: RED, k: pop(tIndyW) }); label(c, 'USES A VERSION', 540, 435, { size: 98, k: pop(tIndyW + .35) }); }
      else if (t < tF1) { if (t < tCut) { label(c, t < tKilo ? 'HALO' : '~7 KG', 540, 330, { size: t < tKilo ? 150 : 230, color: GREEN, k: t < tKilo ? 1 : pop(tKilo) }); } else label(c, '12 TONNES', 540, 262, { size: 150, color: GREEN, k: pop(tTwelve) }); flash(c, t >= tHold ? .5 * Math.exp(-(t - tHold) * 16) : 0); }
      else if (t < tWhich) { label(c, "F1'S PICK", 540, 300, { size: 150, color: GREEN, k: pop(tPick) }); check(c, 540, 500, 95, seg(t, tPick + .12, tPick + .4)); }
      else { const p = t - duration, s = easeOut(seg(t, tWhich, tWhich + SLIDE), 3); names(p, s); const k = Math.min(pop(tWhich + .28), 1 - seg(t, duration - .3, duration - .14)); label(c, 'WHICH', 262, 236, { size: 124, k, maxW: 400 }); label(c, 'ONE?', 262, 366, { size: 124, k, maxW: 400 }); }
    },
  };
}
