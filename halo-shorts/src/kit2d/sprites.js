// Baked car, wheels and tyres: any livery, any size, drawn in a few milliseconds. Baked by bake.cjs.
// Units are 1080 x 1920. scale 1 = 188 px per metre, so a car seen from the side is 1000 px long. (x, y) is the point on the ground under the middle of the car.
import { C, clamp, lerp, noise1 } from '../kit/ui.js';
export const U = 188;                                                                     // px per metre at scale 1
const BASE = '/assets/sprites/', TAU = Math.PI * 2; let META = null; const RAW = new Map(), MIX = new Map(), MASK = new Map(), JOB = new Map();

// Ready colour sets. Or give your own: { base, accent, line, helmet, stripe, tyre }
export const LIVERY = {
  white: { base: '#f3f5f8', accent: '#ff6a00', line: '#ffffff', helmet: '#ffd32a', stripe: '#e4002b' },
  orange: { base: '#ff6a00', accent: '#f3f5f8', line: '#16181d', helmet: '#ffffff', stripe: '#ff6a00' },
  navy: { base: '#14235e', accent: '#e8112d', line: '#ffc21a', helmet: '#f4f6fb', stripe: '#e8112d' },
  red: { base: '#e00a18', accent: '#f3f5f8', line: '#16181d', helmet: '#ffffff', stripe: '#16181d' },
  green: { base: '#0a6b4f', accent: '#063c30', line: '#d7ff3e', helmet: '#d7ff3e', stripe: '#0a6b4f' },
  black: { base: '#15171c', accent: '#11c9b4', line: '#ffffff', helmet: '#f2f2f2', stripe: '#11c9b4' },
  papaya: { base: '#ff7f0a', accent: '#1b1d23', line: '#4fc3ff', helmet: '#4fc3ff', stripe: '#ffffff' },
  blue: { base: '#1657e0', accent: '#0a2a86', line: '#ffffff', helmet: '#ff4b3e', stripe: '#ffffff' },
};
const DEF = { tyre: '#ffd32a', halo: '#2a2d34', visor: '#11151f' };
export const TYRE = { soft: '#ff2b2b', medium: '#ffd32a', hard: '#f3f3f3', inter: '#35c95c', wet: '#2f86ff' };
export const LIGHT = { studio: [1.1, 1.1, 1.1], day: [1.2, 1.16, 1.08], dawn: [1.08, 1.02, 1.08], sunset: [1.28, .96, .74], night: [.72, .8, 1.02], rain: [.8, .86, .94] };
const colours = l => { const q = typeof l === 'string' ? LIVERY[l] : l; if (!q) throw new Error('kit2d: no livery called ' + l + '. Use ' + Object.keys(LIVERY).join(', ') + ' or an object of colours'); const o = { ...DEF, ...LIVERY.white, ...q }; if (TYRE[o.tyre]) o.tyre = TYRE[o.tyre]; return o; };
const DEC = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 255; DEC[i] = 2 * (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); }
const TONE = new Uint8ClampedArray(16384); for (let i = 0; i < 16384; i++) { let x = i / 4096; const a = .62; x = x < a ? x : a + (1 - a) * Math.tanh((x - a) / (1 - a)); TONE[i] = Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055)); }
const lin = h => { const c = canvas(1, 1).g; c.fillStyle = h; c.fillRect(0, 0, 1, 1); const d = c.getImageData(0, 0, 1, 1).data; return [DEC[d[0]] / 2, DEC[d[1]] / 2, DEC[d[2]] / 2]; };
export function canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); c.g = c.getContext('2d', { willReadFrequently: true }); c.g.imageSmoothingQuality = 'high'; return c; }

const WH = ['wheel_blur', ...Array.from({ length: 16 }, (_, i) => 'wheel_' + String(i).padStart(2, '0'))], GROUP = { side: ['side', ...WH], side_screen: ['side_screen', ...WH], wheel: WH, top: ['top_nw', 'wheel_top'] };
// await loadSprites(['side', 'front34']) while the film is set up. names: side side_screen front34 front rear rear34 hero top wheel tyre
export async function loadSprites(names = ['side']) {
  META ||= await (await fetch(BASE + 'sprites.json')).json(); const all = new Set();
  for (const n of names) for (const k of GROUP[n] || [n]) { const sp = META[k + '_spin']; if (!META[k] && !sp) throw new Error(`kit2d: no sprite called "${k}". There are: ${Object.keys(META).filter(k => !/_\d/.test(k)).join(', ')}`); if (META[k]) all.add(k); if (sp) all.add(k + '_spin'); }
  for (const k of all) if (!JOB.has(k)) JOB.set(k, load(k)); await Promise.all([...all].map(k => JOB.get(k)));
}
async function load(n) { const m = META[n], b = await createImageBitmap(await (await fetch(BASE + n + '.webp')).blob()), { w, h } = m, c = canvas(b.width, b.height); c.g.drawImage(b, 0, 0); b.close(); const R = { w, h, m, grey: [] };
  for (const [k, [cx, cy]] of Object.entries(m.tiles)) { const d = c.g.getImageData(cx * w, cy * h, w, h).data, N = w * h; if (k === 'K') { const o = R.K = new Uint8Array(N * 3); for (let i = 0; i < N; i++) { o[i * 3] = d[i * 4]; o[i * 3 + 1] = d[i * 4 + 1]; o[i * 3 + 2] = d[i * 4 + 2]; } } else { const o = R[k] = new Uint8Array(N); for (let i = 0; i < N; i++) o[i] = d[i * 4]; if (k !== 'alpha' && k !== 'shadow') R.grey.push(k); } }
  if (R.shadow) { const s = canvas(w, h), im = s.g.createImageData(w, h); for (let i = 0; i < w * h; i++) im.data[i * 4 + 3] = R.shadow[i]; s.g.putImageData(im, 0, 0); R.sh = pic(s); R.shadow = null; }
  RAW.set(n, R); }
const pic = c => { const l = [c]; return { c, w: c.width, h: c.height, mip(k) { while (l.length <= k) { const p = l[l.length - 1], q = canvas(p.width / 2, p.height / 2); q.g.drawImage(p, 0, 0, q.width, q.height); l.push(q); } return l[k]; } }; };
// Mix one livery in linear light, once. After that it is a plain picture.
function mix(name, livery, light = 'studio') {
  const R = RAW.get(name); if (!R) throw new Error(`kit2d: sprite "${name}" is not loaded. Add it to await loadSprites([...]) at the top of your film`); const c = colours(livery), g = Array.isArray(light) ? light : LIGHT[light] || LIGHT.studio, key = name + '|' + g + '|' + R.grey.map(k => c[k]).join(); let m = MIX.get(key); if (m) return m;
  const { w, h, K, alpha } = R, N = w * h, cv = canvas(w, h), im = cv.g.createImageData(w, h), D = im.data, L = R.grey.map(k => [R[k], ...lin(c[k])]), n = L.length;
  for (let i = 0, o = 0; i < N; i++, o += 4) { const a = alpha[i]; if (a < 2) continue; let r = DEC[K[i * 3]], q = DEC[K[i * 3 + 1]], b = DEC[K[i * 3 + 2]]; for (let j = 0; j < n; j++) { const l = L[j], v = l[0][i]; if (v) { const e = DEC[v]; r += e * l[1]; q += e * l[2]; b += e * l[3]; } } D[o] = TONE[Math.min(16383, r * g[0] * 4096 | 0)]; D[o + 1] = TONE[Math.min(16383, q * g[1] * 4096 | 0)]; D[o + 2] = TONE[Math.min(16383, b * g[2] * 4096 | 0)]; D[o + 3] = a; }
  cv.g.putImageData(im, 0, 0); m = pic(cv); m.m = R.m; m.R = R; m.key = key; MIX.set(key, m); return m;
}
// Draw picture P so that its pixel (0, 0) lands on (x, y), s units per pixel. Uses a ready-made smaller copy when shrinking: faster and cleaner.
function blit(ctx, P, s, x, y) { const M = ctx.getTransform(); let d = Math.hypot(M.a, M.b) * s, k = 0; while (d <= .52 && k < 5) { d *= 2; k++; } ctx.drawImage(P.mip(k), x, y, P.w * s, P.h * s); }
const smear = (P, px) => { px = Math.round(px / 12) * 12; if (!px) return [P, 0]; const k = P.key + '~' + px; let q = MASK.get(k); if (!q) { const n = Math.min(24, Math.max(4, Math.round(px / 7))), c = canvas(P.w / 2 + px, P.h / 2); c.g.globalCompositeOperation = 'lighter'; c.g.globalAlpha = 1 / n; for (let i = 0; i < n; i++) c.g.drawImage(P.mip(1), i / (n - 1) * px, 0, P.w / 2, P.h / 2); q = pic(c); MASK.set(k, q); } return [q, px]; };
const viewOf = (v, spin) => { if (v === 'top') return 'top_nw'; const s = v + '_spin'; return (spin > .5 && RAW.has(s)) || !RAW.has(v) && RAW.has(s) ? s : v; };
const metaOf = v => { const R = RAW.get(viewOf(v, 0)); if (!R) throw new Error(`kit2d: load "${v}" first: await loadSprites(['${v}'])`); return R.m; };
// Scale that makes the car px wide on screen (for 'top': px wide across the wheels).
export const fit = (view, px) => { const m = metaOf(view); return px * m.ppm / (m.box[2] - m.box[0]) / U; };
// Screen position of a point on the car: fl fr rl rr (wheel centres), helmet halo nose tail frontwing rearwing floor sidepod engine tcam exhaust ground. Same x, y, scale as car().
export function spot(view, point, x, y, scale = 1, { flip = false, tilt = 0, heave = 0 } = {}) { const m = metaOf(view), s = U / m.ppm * scale, g = m.a.ground, p = m.a[point]; if (!p) throw new Error('kit2d: no point ' + point); const dx = (p[0] - g[0]) * s * (flip ? -1 : 1), dy = (p[1] - g[1]) * s, c = Math.cos(tilt), q = Math.sin(tilt); return [x + dx * c - dy * q, y + heave + dx * q + dy * c]; }

/* car(ctx, view, livery, x, y, scale, options)
   view: side | side_screen (wrap-around windscreen, IndyCar style) | front34 | front | rear | rear34 | hero | top       nose points right; top = nose up
   roll = metres driven (turns the wheels), spin 0..1 = wheels blurred (default 1 when roll is given; 0 for slow or braking cars), tilt = rad, heave = px the body moves on its springs,
   dive = rad of nose-down pitch under braking (side view: body only), shadow 0..1, reflect 0..1 = mirror image in the floor, blur = px of motion blur, flip = mirror,
   light = studio | day | dawn | sunset | night | rain, tyre = soft/medium/hard/inter/wet or a colour, a = opacity, wheels = false hides them (top view, for pit stops) */
export function car(ctx, view, livery, x, y, scale = 1, { roll = 0, spin = roll ? 1 : 0, tilt = 0, dive = 0, heave, shadow = .85, reflect, blur = 0, flip = false, light = 'studio', tyre, a = 1, wheels = true } = {}) {
  if (a <= 0) return; const L = tyre ? { ...colours(livery), tyre } : livery, S = mix(viewOf(view, spin), L, light), m = S.m, s = U / m.ppm * scale, g = m.a.ground, sh = S.R.sh, sd = view.startsWith('side'), top = view === 'top'; if (heave === undefined) heave = roll && spin && !top ? noise1(roll * .31, 7) * 2.2 * scale : 0; if (reflect === undefined) reflect = sd ? .16 : 0;
  ctx.save(); ctx.translate(x, y); if (tilt) ctx.rotate(tilt); if (flip) ctx.scale(-1, 1); const A = ctx.globalAlpha * a; ctx.globalAlpha = A;
  const body = () => { ctx.save(); ctx.translate(0, heave); if (dive) ctx.rotate(dive); const [P, px] = blur ? smear(S, blur / s) : [S, 0]; if (px) ctx.drawImage(P.c, (-g[0] - px) * s, -g[1] * s, P.w * 2 * s, P.h * 2 * s); else blit(ctx, S, s, -g[0] * s, -g[1] * s); ctx.restore();
    if (sd) for (const k of ['rr', 'fr']) wheelAt(ctx, L, (m.a[k][0] - g[0]) * s, (m.a[k][1] - g[1]) * s, .72 * U * scale, { roll, spin, light, blur });
    if (top && wheels) for (const k of ['fl', 'fr', 'rl', 'rr']) wheelTop(ctx, tyre || 'medium', (m.a[k][0] - g[0]) * s, (m.a[k][1] - g[1]) * s, scale, { front: k[0] === 'f', light, shadow: 0 }); };
  if (shadow > 0 && sh) { ctx.globalAlpha = A * Math.min(1, shadow); blit(ctx, sh, s, -g[0] * s, -g[1] * s); ctx.globalAlpha = A; }
  if (reflect > 0 && !top) { ctx.save(); ctx.scale(1, -.8); ctx.globalAlpha = A * reflect; body(); ctx.restore(); } body(); ctx.restore();
}
function wheelAt(ctx, L, x, y, size, { roll = 0, spin = 0, light = 'studio', blur = 0 }) { const th = ((roll / .36) % TAU + TAU) % TAU, i = Math.round(th / TAU * 16) % 16, fr = th - i * TAU / 16, one = (n, rot, a) => { const P = mix(n, L, light), s = size / P.m.cw, c = [P.w / 2, P.h / 2]; ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); ctx.globalAlpha *= a; const [Q, px] = blur ? smear(P, blur / s) : [P, 0]; if (px) ctx.drawImage(Q.c, (-c[0] - px) * s, -c[1] * s, Q.w * 2 * s, Q.h * 2 * s); else blit(ctx, P, s, -c[0] * s, -c[1] * s); ctx.restore(); };
  if (spin < 1) one('wheel_' + String(i).padStart(2, '0'), fr > Math.PI ? fr - TAU : fr, 1); if (spin > 0) one('wheel_blur', 0, spin); }
// One wheel from the side, centre at (x, y), size = diameter in px (load 'wheel' or 'side').
export function wheel(ctx, x, y, size, { tyre = 'medium', roll = 0, spin = 0, light = 'studio', a = 1 } = {}) { ctx.save(); ctx.globalAlpha *= a; wheelAt(ctx, { tyre }, x, y, size, { roll, spin, light }); ctx.restore(); }
// One wheel from above, for pit stops (load 'top'). (x, y) = its centre, scale as for car().
export function wheelTop(ctx, tyre, x, y, scale = 1, { front = false, rot = 0, light = 'studio', a = 1, shadow = .7 } = {}) { const P = mix('wheel_top', { tyre }, light), s = U / P.m.ppm * scale, g = P.m.a.c || [P.w / 2, P.h / 2]; ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); if (front) ctx.scale(.29 / .38, 1); ctx.globalAlpha *= a; if (shadow && P.R.sh) { const A = ctx.globalAlpha; ctx.globalAlpha = A * shadow; blit(ctx, P.R.sh, s, -g[0] * s, -g[1] * s); ctx.globalAlpha = A; } blit(ctx, P, s, -g[0] * s, -g[1] * s); ctx.restore(); }
// A big tyre standing on the ground, 3/4 view (load 'tyre'). (x, y) = its centre, size = width in px. compound = soft medium hard inter wet
export function tyre(ctx, compound, x, y, size, { a = 1, rot = 0, light = 'studio', shadow = .85 } = {}) { const P = mix('tyre', { tyre: compound }, light), b = P.m.box, s = size / (b[2] - b[0]), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); const A = ctx.globalAlpha *= a; if (shadow && P.R.sh) { ctx.globalAlpha = A * shadow; blit(ctx, P.R.sh, s, -cx * s, -cy * s); ctx.globalAlpha = A; } blit(ctx, P, s, -cx * s, -cy * s); ctx.restore(); }
