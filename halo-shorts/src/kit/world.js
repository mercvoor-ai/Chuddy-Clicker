// Places: race track that scrolls under a car standing at the origin, plain studio, and a small table-top board.
import * as T from 'three';
import { rng, lerp } from './ui.js';

const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const tex = (c, rx = 1, ry = 1) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; return t; };

export const MOOD = {
  day: { top: '#2f7fd6', mid: '#8cc4f2', low: '#d9ecf8', sun: '#fff3dc', sunI: 3.4, hemi: 1.15, fog: '#c4dcee', dir: [6, 9, 5], clouds: .9 },
  sunset: { top: '#2b2f6b', mid: '#d9668a', low: '#ffb66b', sun: '#ffb27a', sunI: 3.6, hemi: .8, fog: '#e79a80', dir: [8, 4, 6], clouds: .6 },
  overcast: { top: '#5d6b7a', mid: '#8f9dab', low: '#c3ccd4', sun: '#e8f0ff', sunI: 1.6, hemi: 1.6, fog: '#a9b5c0', dir: [4, 10, 3], clouds: .8 },
  night: { top: '#05070f', mid: '#0c1326', low: '#1c2742', sun: '#cfe0ff', sunI: 2.2, hemi: .35, fog: '#0c1326', dir: [3, 9, 5], clouds: .15 },
};

// Sky dome + sun with shadow + fill light + reflections (scene.environment). Returns { sun, hemi, mood }.
export function addSky(scene, renderer, mood = 'day', { shadow = 7 } = {}) {
  const M = MOOD[mood], r = rng(5);
  const sky = canvas(1024, 512, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, M.top); g.addColorStop(.38, M.mid); g.addColorStop(.52, M.low); g.addColorStop(1, M.low); c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { const x = r() * w, y = h * (.2 + .24 * r()), s = 14 + 34 * r(); for (let k = 0; k < 14; k++) { const px = x + (r() - .5) * s * 4, py = y + (r() - .6) * s * .8, q = s * (.4 + .6 * r()), b = c.createRadialGradient(px, py - q * .2, 0, px, py, q); b.addColorStop(0, `rgba(255,255,255,${.3 * M.clouds})`); b.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = b; c.fillRect(px - q, py - q, q * 2, q * 2); } } });
  const t = tex(sky); t.mapping = T.EquirectangularReflectionMapping; scene.background = t; const pm = new T.PMREMGenerator(renderer); scene.environment = pm.fromEquirectangular(t).texture; scene.environmentIntensity = mood === 'night' ? .5 : .75;
  scene.fog = new T.Fog(M.fog, 45, 260); const sun = new T.DirectionalLight(M.sun, M.sunI); sun.position.set(...M.dir); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: .5, far: 40 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  const hemi = new T.HemisphereLight(M.mid, '#4a4f57', M.hemi); scene.add(sun, sun.target, hemi); return { sun, hemi, mood: M };
}

// Straight that loops every 60 m. track.userData.scroll(d) = metres travelled, car stays at the origin facing +z.
export function makeTrack({ width = 13, stands = true, wet = false, night = false } = {}) {
  const g = new T.Group(), move = new T.Group(), L = 60, N = 6, r = rng(9); g.add(move);
  const asphalt = tex(canvas(512, 512, (c, w, h) => { c.fillStyle = '#4a4c52'; c.fillRect(0, 0, w, h); for (let i = 0; i < 26000; i++) { const v = 50 + r() * 60 | 0; c.fillStyle = `rgba(${v},${v},${v + 5},.5)`; c.fillRect(r() * w, r() * h, 1.6, 1.6); } c.fillStyle = 'rgba(20,20,24,.22)'; for (const x of [.33, .62]) c.fillRect(w * x, 0, w * .07, h); }), 2, L * N / 7);
  const ground = (w, x, m, y = 0) => { const o = new T.Mesh(new T.PlaneGeometry(w, L * N), m); o.rotation.x = -Math.PI / 2; o.position.set(x, y, L * N / 2 - L * 1.5); o.receiveShadow = true; move.add(o); return o; };
  ground(width, 0, new T.MeshStandardMaterial({ map: asphalt, roughness: wet ? .25 : .92, metalness: wet ? .3 : 0 })); const grass = new T.MeshStandardMaterial({ color: night ? '#1b3a22' : '#4f9a45', roughness: 1 }); ground(60, width / 2 + 31.2, grass, -.03); ground(60, -width / 2 - 31.2, grass, -.03);
  const white = new T.MeshStandardMaterial({ color: '#f5f5f5', roughness: .7 }); for (const s of [1, -1]) ground(.16, s * (width / 2 - .35), white, .004);
  const kerbT = tex(canvas(8, 64, (c, w, h) => { c.fillStyle = '#e02b2b'; c.fillRect(0, 0, w, h / 2); c.fillStyle = '#f7f7f7'; c.fillRect(0, h / 2, w, h / 2); }), 1, L * N / 3); for (const s of [1, -1]) ground(1.1, s * (width / 2 + .55), new T.MeshStandardMaterial({ map: kerbT, roughness: .7 }), .012);
  const cols = ['#1f7a8c', '#e4572e', '#f3f3f3', '#2d4fb0', '#f2b632'], box = new T.BoxGeometry(1, 1, 1);
  for (let i = 0; i < N * 10; i++) for (const s of [1, -1]) { const b = new T.Mesh(box, new T.MeshStandardMaterial({ color: cols[(i + (s > 0 ? 2 : 0)) % 10 % 5], roughness: .6 })); b.scale.set(.5, 1, 5.9); b.position.set(s * (width / 2 + 7), .5, i * 6 - L * 1.5 + 3); b.castShadow = false; b.receiveShadow = true; move.add(b); }
  if (stands) for (let i = 0; i < N; i++) for (const s of [1, -1]) { const x = s * (width / 2 + 15), z = i * L - L * 1.5 + 30, st = new T.Group(); st.position.set(x, 0, z); for (let k = 0; k < 7; k++) { const b = new T.Mesh(box, new T.MeshStandardMaterial({ color: '#9aa3ad' })); b.scale.set(1.3, .5, 44); b.position.set(s * k * 1.3, 1.2 + k * .75, 0); st.add(b); }
    const n = 7 * 90, crowd = new T.InstancedMesh(new T.BoxGeometry(.34, .5, .34), new T.MeshStandardMaterial({ roughness: 1 }), n), m = new T.Matrix4(), c = new T.Color(); for (let k = 0; k < n; k++) { m.makeTranslation(s * (k % 7) * 1.3, 1.75 + (k % 7) * .75, (Math.floor(k / 7) / 90 - .5) * 43 + (r() - .5) * .2); crowd.setMatrixAt(k, m); crowd.setColorAt(k, c.setHSL(r(), .55, .35 + .4 * r())); } st.add(crowd);
    const roof = new T.Mesh(box, new T.MeshStandardMaterial({ color: '#6f7a87' })); roof.scale.set(11, .25, 46); roof.position.set(s * 3.6, 9.4, 0); roof.rotation.z = s * .08; st.add(roof); for (const zz of [-20, 0, 20]) { const p = new T.Mesh(box, new T.MeshStandardMaterial({ color: '#4c5561' })); p.scale.set(.3, 9.4, .3); p.position.set(s * 8.6, 4.7, zz); st.add(p); } move.add(st); }
  g.userData.scroll = d => { move.position.z = -(((d % L) + L) % L); }; return g;
}

// Seamless coloured studio. Lights included. floorY = 0.
export function makeStudio(scene, renderer, { wall = '#ffb01f', floor = '#ff9a12', key = '#ffffff', keyI = 3, shadow = 6 } = {}) {
  const bg = canvas(512, 512, (c, w, h) => { c.fillStyle = wall; c.fillRect(0, 0, w, h); const g = c.createRadialGradient(w / 2, h * .42, 0, w / 2, h * .42, h * .7); g.addColorStop(0, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(0,0,0,.22)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }); scene.background = tex(bg);
  const env = canvas(512, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#ffffff'); g.addColorStop(.45, wall); g.addColorStop(1, floor); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; for (const x of [.1, .4, .72]) c.fillRect(w * x, h * .12, w * .13, h * .2); }), et = tex(env); et.mapping = T.EquirectangularReflectionMapping; scene.environment = new T.PMREMGenerator(renderer).fromEquirectangular(et).texture; scene.environmentIntensity = .7;
  const f = new T.Mesh(new T.PlaneGeometry(400, 400), new T.ShadowMaterial({ opacity: .32 })); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; scene.add(f);
  const sun = new T.DirectionalLight(key, keyI); sun.position.set(5, 9, 6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: .5, far: 60 }); sun.shadow.normalBias = .02; scene.add(sun, sun.target, new T.HemisphereLight('#ffffff', floor, 1.1)); return { sun, floor: f };
}

// Model-maker's board on a dark table, size metres across, surface at y = 0. kind: 'track' | 'gravel' | 'night'
export function makeBoard({ size = 9, kind = 'track' } = {}) {
  const g = new T.Group(), top = { track: '#4c4f56', gravel: '#c9b48a', night: '#3b3f49' }[kind], wood = new T.Mesh(new T.BoxGeometry(size, .5, size), new T.MeshStandardMaterial({ color: '#6b4a30', roughness: .7 })); wood.position.y = -.26; wood.receiveShadow = wood.castShadow = true;
  const s = new T.Mesh(new T.BoxGeometry(size - .3, .02, size - .3), new T.MeshStandardMaterial({ color: top, roughness: .95 })); s.position.y = -.01; s.receiveShadow = true; g.add(wood, s); return g;
}
