// Shared pieces of the three-way versus format (y1 brakes, y2 fuel hoses, y3 helmets). The form is copied from the channel's best video, "Slick vs Intermediate vs Full Wet":
// three contestants tagged in frame 0, the loser fails first, one number for the middle one, a bigger one for the third, the conditions flip, then it loops.
import * as T from 'three';
import { mergeGeometries as mergeRaw } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, seg, easeInOut, easeOut, project, label, check, C } from '../kit/ui.js';

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), TAU = Math.PI * 2;
export const merge = L => mergeRaw(L.map(g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); return g; }));
export const std = (color, roughness = .5, metalness = 0, more = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...more });
export const mesh = (g, m, x = 0, y = 0, z = 0, cast = true) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; };
export const cyl = (r0, r1, h, m, x, y, z, s = 48) => mesh(new T.CylinderGeometry(r0, r1, h, s), m, x, y, z);
export const box = (a, b, c, m, x, y, z) => mesh(new T.BoxGeometry(a, b, c), m, x, y, z);
export const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
export const tube = (pts, r, m, n = 60, s = 14) => mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => V(...p))), n, r, s), m);

// Integral of a speed curve given as [[t, speed], ...]: angle(t), so that anything spinning can be drawn at any time.
export const spin = keys => { const N = 4800, D = keys[keys.length - 1][0], A = new Float64Array(N + 1), v = t => { let i = 1; while (i < keys.length - 1 && t > keys[i][0]) i++; const [a, x] = keys[i - 1], [b, y] = keys[i]; return lerp(x, y, clamp((t - a) / (b - a || 1))); }; for (let i = 1; i <= N; i++) A[i] = A[i - 1] + v((i - .5) / N * D) * D / N; return { speed: v, angle: t => { const f = clamp(t / D) * N, i = Math.min(N - 1, Math.floor(f)); return lerp(A[i], A[i + 1], f - i); } }; };
export const keyed = (keys, p = 2) => t => { let i = 1; while (i < keys.length - 1 && t > keys[i][0]) i++; const [a, x] = keys[i - 1], [b, y] = keys[i]; return lerp(x, y, easeInOut((t - a) / (b - a || 1), p)); };

// Camera: list of [time, position, target, fov], eased between keys. Two keys at the same time make a hard cut.
export const rail = keys => t => { let i = 1; while (i < keys.length - 1 && t >= keys[i][0]) i++; const [a, p, l, f] = keys[i - 1], [b, p2, l2, f2, e = 2] = keys[i], k = e === 1 ? clamp((t - a) / (b - a || 1)) : easeInOut((t - a) / (b - a || 1), e); return { pos: V(...p).lerp(V(...p2), k), look: V(...l).lerp(V(...l2), k), fov: lerp(f, f2, k) }; };
export const aim = (cam, s, sh = [0, 0, 0]) => { cam.fov = s.fov; cam.position.copy(s.pos); cam.position.x += sh[0] * .06; cam.position.y += sh[1] * .06; cam.lookAt(s.look); cam.rotateZ(sh[2] * .03); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); };

// Rubbery landing for on-screen words: overshoots, rings and settles in about half a second. q = seconds since it landed.
export const boing = (q, amp = .45) => q < 0 ? 0 : 1 + amp * Math.exp(-6.5 * q) * Math.cos(2 * Math.PI * 4.2 * q);
export const squash = (q, amp = .22) => q < 0 ? 1 : 1 - amp * Math.exp(-7 * q) * Math.sin(2 * Math.PI * 4.2 * q);
export const wob = (q, amp = .07) => q < 0 ? 0 : amp * Math.exp(-5.5 * q) * Math.sin(2 * Math.PI * 3.4 * q);

// Any label with that landing; q = seconds since it landed. hop() is the same bounce for a tag that is already on screen.
export const popLabel = (c, text, x, y, q, o = {}) => { if (q >= 0) label(c, text, x, y, { ...o, size: (o.size || 110) * boing(q, .35), squash: squash(q), rot: (o.rot || 0) + wob(q), maxW: (o.maxW || 960) * 1.04 }); };
export const hop = (t, t0, amp = .38) => t < t0 ? 1 : 1 + amp * Math.exp(-5.5 * (t - t0)) * Math.sin(2 * Math.PI * 3 * (t - t0));

// Overlay pieces: a name tag that rides above its contestant, and the big number with a jump on the hit.
export const tag = (c, text, p, cam, color, { size = 62, k = 1, a = 1, dy = 0 } = {}) => { const q = project(p, cam); label(c, text, q[0], q[1] + dy, { size, color, k, a }); };
export const big = (c, text, color, t, t0, { y = 440, size = 200, end = 1e9, maxW = 940 } = {}) => { if (t < t0 || t > end) return; const q = t - t0; label(c, text, 540, y, { size: size * boing(q, .4), color, k: 1, maxW: maxW * 1.04, squash: squash(q), rot: wob(q) }); };
export const winner = (c, text, color, t, t0, { y = 420, size = 150 } = {}) => { if (t < t0) return; const q = t - t0; label(c, text, 540, y, { size: size * boing(q, .5), color, k: 1, squash: squash(q), rot: -.03 + wob(q) }); check(c, 540, y + 190, 76, seg(t, t0 + .1, t0 + .34)); };
export { clamp, lerp, seg, easeOut, easeInOut, C };
