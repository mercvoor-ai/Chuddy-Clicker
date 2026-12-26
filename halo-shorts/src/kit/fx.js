// Particles and impacts. Every effect is an Object3D with userData.at(tau): tau = seconds since the event, hidden when tau < 0.
// No state is kept between frames, so any frame can be drawn on its own.
import * as T from 'three';
import { rng, clamp } from './ui.js';

const dot = (() => { let t; return () => { if (t) return t; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return t = new T.CanvasTexture(c); }; })();

// Hot sparks thrown out from the origin along dir, as short streaks.
export function makeSparks({ n = 90, seed = 1, dir = [0, 1, 0], spread = .8, speed = 7, life = .8, color = '#ffb648', gravity = 9.8, size = 1, floor = -99 } = {}) {
  const r = rng(seed), P = Array.from({ length: n }, () => { const v = new T.Vector3(...dir).normalize().add(new T.Vector3(r() - .5, r() - .5, r() - .5).multiplyScalar(2 * spread)).normalize().multiplyScalar(speed * (.35 + .65 * r())); return { v, l: life * (.4 + .6 * r()) }; });
  const g = new T.BufferGeometry(), pos = new Float32Array(n * 6), col = new Float32Array(n * 6), base = new T.Color(color); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(col, 3));
  const o = new T.LineSegments(g, new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false })); o.frustumCulled = false; const q = (p, t) => [p.v.x * t, Math.max(floor, p.v.y * t - gravity * t * t / 2), p.v.z * t];
  o.userData.at = t => { o.visible = t >= 0 && t < life; if (!o.visible) return; P.forEach((p, i) => { const a = q(p, t), b = q(p, Math.max(0, t - .028 * size)), k = t < p.l ? (1 - t / p.l) * 2.2 : 0; pos.set(a, i * 6); pos.set(b, i * 6 + 3); for (let j = 0; j < 2; j++) { const f = j ? k * .25 : k; col.set([base.r * f, base.g * f, base.b * f], i * 6 + j * 3); } }); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; }; return o;
}

// Soft puffs that grow, drift and fade. Use for tyre smoke, dust, gravel and steam.
export function makeSmoke({ n = 26, seed = 2, color = '#d9dde2', size = .5, grow = 1.6, rise = .5, spread = 1, life = 1.6, alpha = .5, burst = .25 } = {}) {
  const r = rng(seed), g = new T.Group(), P = Array.from({ length: n }, () => { const m = new T.Sprite(new T.SpriteMaterial({ map: dot(), color, transparent: true, depthWrite: false, opacity: 0 })); g.add(m); return { m, d: r() * burst, v: [(r() - .5) * 2 * spread, rise * (.4 + r()), (r() - .5) * 2 * spread], s: size * (.6 + .8 * r()), l: life * (.6 + .4 * r()) }; });
  g.userData.at = t => { g.visible = t >= 0 && t < life + burst; if (!g.visible) return; for (const p of P) { const q = t - p.d; p.m.visible = q > 0 && q < p.l; if (!p.m.visible) continue; const e = 1 - Math.exp(-2.4 * q); p.m.position.set(p.v[0] * e, p.v[1] * q, p.v[2] * e); p.m.scale.setScalar(p.s * (1 + grow * q)); p.m.material.opacity = alpha * Math.min(1, q * 14) * (1 - q / p.l); } }; return g;
}

// Looping stylised flames. Call userData.at(t) with any running time; userData.power(0..1) sets the size.
export function makeFire({ n = 40, seed = 3, size = .8, height = 2, width = .8 } = {}) {
  const r = rng(seed), g = new T.Group(), hot = new T.Color('#fff2b0'), mid = new T.Color('#ff8a1f'), end = new T.Color('#b3200a'); let pw = 1; const P = Array.from({ length: n }, () => { const m = new T.Sprite(new T.SpriteMaterial({ map: dot(), transparent: true, depthWrite: false, blending: T.AdditiveBlending })); g.add(m); return { m, o: r(), x: (r() - .5) * 2, z: (r() - .5) * 2, f: .8 + .7 * r() }; });
  g.userData.power = k => { pw = k; }; g.userData.at = t => { g.visible = pw > .01; for (const p of P) { const k = (t * p.f + p.o) % 1; p.m.position.set(p.x * width * (1 - .6 * k) * pw + Math.sin((t + p.o) * 7) * .06, k * height * pw, p.z * width * (1 - .6 * k) * pw); p.m.scale.setScalar(size * pw * (.35 + 1.1 * Math.sin(Math.min(1, k * 1.25) * Math.PI))); p.m.material.color.copy(k < .4 ? hot : mid).lerp(k < .4 ? mid : end, k < .4 ? k / .4 : (k - .4) / .6); p.m.material.opacity = .75 * (1 - k); } }; return g;
}

// Tumbling carbon shards.
export function makeDebris({ n = 40, seed = 4, dir = [0, 1, 0], spread = .9, speed = 5, colors = ['#15171c', '#2a2d34'], size = .12, life = 2.2, floor = 0, y0 = .5 } = {}) {
  const r = rng(seed), g = new T.Group(), P = Array.from({ length: n }, (_, i) => { const m = new T.Mesh(new T.TetrahedronGeometry(size * (.4 + r())), new T.MeshStandardMaterial({ color: colors[i % colors.length], roughness: .5, metalness: .3, flatShading: true })); m.scale.set(1, .25, 1 + r()); m.castShadow = true; g.add(m); const v = new T.Vector3(...dir).normalize().add(new T.Vector3(r() - .5, r() - .5, r() - .5).multiplyScalar(2 * spread)).normalize().multiplyScalar(speed * (.3 + .7 * r())); return { m, v, w: [r() * 14, r() * 14, r() * 14] }; });
  g.userData.at = t => { g.visible = t >= 0 && t < life; if (!g.visible) return; for (const p of P) { const land = (p.v.y + Math.sqrt(Math.max(0, p.v.y ** 2 + 2 * 9.8 * (y0 - floor)))) / 9.8, q = Math.min(t, land); p.m.position.set(p.v.x * q, Math.max(floor - y0 + .01, p.v.y * q - 4.9 * q * q), p.v.z * q); p.m.rotation.set(p.w[0] * q, p.w[1] * q, p.w[2] * q); } }; return g;
}

// Bright pop plus expanding ring, facing the camera. Lasts about 0.4 s.
export function makeImpact({ size = 1, color = '#ffe9b0' } = {}) {
  const g = new T.Group(), a = new T.Sprite(new T.SpriteMaterial({ map: dot(), color, transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending })), c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.strokeStyle = '#fff'; x.lineWidth = 7; x.beginPath(); x.arc(64, 64, 56, 0, 7); x.stroke(); const b = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), color, transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending })); g.add(a, b); a.renderOrder = b.renderOrder = 20;
  g.userData.at = t => { const k = t / .4; g.visible = t >= 0 && k < 1; if (!g.visible) return; a.scale.setScalar(size * (1 + k)); a.material.opacity = (1 - k) ** 2; b.scale.setScalar(size * (.4 + 2.6 * (1 - (1 - k) ** 3))); b.material.opacity = (1 - k) * .9; }; return g;
}
// Steady soft light blob, for lamps and glows.
export function makeGlow({ size = 1, color = '#ffffff', alpha = .8 } = {}) { const s = new T.Sprite(new T.SpriteMaterial({ map: dot(), color, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: alpha })); s.scale.setScalar(size); return s; }
