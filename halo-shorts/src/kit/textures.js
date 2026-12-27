// PBR materials made in code. Nothing is downloaded; every texture is seeded, tileable, mipmapped and built once, on first use.
//
//   import { pbr, maps, studioEnv, skyEnv } from '../kit/textures.js';
//   mesh.material = pbr('titanium');                                   // ready material, shared by everyone who asks for the same options
//   mesh.material = pbr('paint', { color: '#e4572e' });                // colour of the lacquer
//   road.material = pbr('asphalt', { repeat: [6, 60] });               // how often the tile repeats over the UVs, [u, v] or one number
//   rail.material = pbr('galvanised', { box: .8 });                    // NO UVs NEEDED: projected from the sides, one tile = .8 m. Never stretches on scaled boxes.
//   scene.environment = studioEnv(renderer);   scene.environment = skyEnv(renderer, 'sunset');
//
// pbr(name, options)
//   color    base colour. For asphalt, concrete, wood, gravel, grass, cardboard it multiplies the picture (default white).
//   repeat   tiles over the UVs, number or [u, v].          box    metres per tile, projected, ignores the UVs.
//   turn     true = texture turned 90 degrees (streaks and planks run along U; TubeGeometry: along the tube. CylinderGeometry: use turn).
//   rough    average roughness you want, 0 to 1.            metal  metalness.          normal  strength of the relief, 1 = normal.
//   env      number = reflections of this material x env.   clearcoat (paint, carbon, visor).       heat  0 to 1, blue-gold heat tint (titanium).
//   fresh    true = a private copy. Do that (or .clone()) before you change a material, the others are shared.
//   anything else (side, opacity, emissive, vertexColors, ...) goes straight to the material.
// maps(name) = { map, normalMap, roughnessMap, metalnessMap?, normalScale } for your own material.
// Real size of one tile: carbon 3 cm (exaggerate to 10 to 20 cm), asphalt 2 m, gravel .5 m, grass .6 m, concrete 2 m, wood 1 m = 4 boards,
//   galvanised .5 m, cardboard .4 m, fabric 10 cm, rubber .3 m, paint .2 m, titanium, steel .3 m.
import * as T from 'three';

// ---------- small maths ----------
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, TAU = Math.PI * 2;
const rnd = s => { let a = s >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

// Tileable smooth noise, cx by cy cells over the tile, added to out with weight w.
function addNoise(out, N, cx, cy, w, seed) {
  const r = rnd(seed), g = new Float32Array(cx * cy), L = new Float32Array(cx + 1), ix = new Int32Array(N), fx = new Float32Array(N); for (let i = 0; i < g.length; i++) g[i] = r();
  for (let x = 0; x < N; x++) { const X = x * cx / N, i = Math.floor(X), f = X - i; ix[x] = i; fx[x] = f * f * (3 - 2 * f); }
  for (let y = 0, p = 0; y < N; y++) { const Y = y * cy / N, j = Math.floor(Y), q = Y - j, f = q * q * (3 - 2 * q), a = j * cx, b = (j + 1) % cy * cx; for (let i = 0; i < cx; i++) L[i] = (g[a + i] + (g[b + i] - g[a + i]) * f) * w; L[cx] = L[0]; for (let x = 0; x < N; x++, p++) { const i = ix[x]; out[p] += L[i] + (L[i + 1] - L[i]) * fx[x]; } }
}
function fbm(N, cx, cy, oct, seed, gain = .5) { const o = new Float32Array(N * N); let a = 1, s = 0; for (let k = 0; k < oct; k++) s += a, a *= gain; a = 1 / s; for (let k = 0; k < oct; k++) { addNoise(o, N, Math.min(cx << k, N), Math.min(cy << k, N), a, seed + k * 101); a *= gain; } return o; }

// One rounded stone into a wrapped height field (N is a power of two). id remembers which stone is on top.
function stone(N, h, id, k, cx, cy, r, z, flat, cs, sn, asp) { const M = N - 1, R = Math.ceil(r), X = Math.floor(cx), Y = Math.floor(cy); for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const dx = X + i - cx, dy = Y + j - cy, u = (dx * cs + dy * sn) / r, v = (dy * cs - dx * sn) / r * asp, d = u * u + v * v; if (d >= 1) continue; const q = z * Math.min(1, (1 - d) * flat), p = ((Y + j) & M) * N + ((X + i) & M); if (q > h[p]) { h[p] = q; id[p] = k; } } }
// A thin wandering line (cracks, scratches, fibres), wrapped, max-blended.
function line(N, c, x, y, a, L, w, wob, r) { const M = N - 1; let b = a; for (let s = 0; s < L; s++) { b = a + (b - a) * .97 + (r() - .5) * wob; x += Math.cos(b); y += Math.sin(b); const f = w * Math.min(1, (L - s) / (L * .3)), X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y; for (const [i, j, q] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) { const p = ((Y + j) & M) * N + ((X + i) & M), t = f * Math.min(1, q * 1.6); if (t > c[p]) c[p] = t; } } return [x, y, b]; }

// ---------- from numbers to textures ----------
const tex = (d, N, srgb) => { const t = new T.DataTexture(d, N, N, T.RGBAFormat, T.UnsignedByteType); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.needsUpdate = true; return t; };
// col(i,x,y,o) writes sRGB 0..1 into o, rgh(i,x,y) returns roughness, h = height field, k = relief, al(i) = alpha of the normal map. G = roughness, B = metalness (always 1, scale it with metalness).
function bake(N, { col, cap = .85, rgh, h, k = 1, al, metal = false, ns = 1 }) {
  const n = N * N, o = [0, 0, 0], M = N - 1, out = { ns }; let sum = 0;
  if (col) { const d = new Uint8Array(n * 4); for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { col(i, x, y, o); const p = i * 4; for (let c = 0; c < 3; c++) d[p + c] = clamp(o[c], 0, cap) * 255 + .5; d[p + 3] = 255; } out.map = tex(d, N, true); }
  { const d = new Uint8Array(n * 4); for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const v = clamp(rgh(i, x, y), .02, 1), p = i * 4; sum += v; d[p] = 255; d[p + 1] = v * 255 + .5; d[p + 2] = 255; d[p + 3] = 255; } out.roughnessMap = tex(d, N, false); out.mean = sum / n; if (metal) out.metalnessMap = out.roughnessMap; }
  { const d = new Uint8Array(n * 4); for (let y = 0, i = 0; y < N; y++) { const a = ((y + 1) & M) * N, b = ((y - 1) & M) * N, r = y * N; for (let x = 0; x < N; x++, i++) { const dx = (h[r + ((x + 1) & M)] - h[r + ((x - 1) & M)]) * k, dy = (h[a + x] - h[b + x]) * k, q = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), p = i * 4; d[p] = 128 - dx * q; d[p + 1] = 128 - dy * q; d[p + 2] = 127.5 + q; d[p + 3] = al ? al(i) * 255 : 255; } } out.normalMap = tex(d, N, false); }
  return out;
}

const HEAT = [[0, 1, 1, 1], [.3, 1, .97, .9], [.5, .98, .84, .56], [.66, .86, .6, .46], [.78, .62, .46, .72], [.9, .38, .5, .86], [1, .52, .7, .9]];
const ramp = (S, t, o) => { let k = 1; while (k < S.length - 1 && t > S[k][0]) k++; const a = S[k - 1], b = S[k], f = clamp((t - a[0]) / (b[0] - a[0])); for (let c = 0; c < 3; c++) o[c] = mix(a[c + 1], b[c + 1], f); };

const GEN = {
  titanium(heat = 0) { const N = 512, s = fbm(N, 2, 96, 3, 11, .8), f = fbm(N, 3, 3, 3, 12), b = fbm(N, 2, 2, 2, 13); return bake(N, { cap: 1, h: s, k: 1.1, rgh: i => .3 + .34 * (s[i] - .5) + .16 * (f[i] - .5),
    col: (i, x, y, o) => { const v = .9 + .2 * (s[i] - .5) + .08 * (f[i] - .5); if (heat) { ramp(HEAT, clamp((.5 - .5 * Math.cos(TAU * x / N)) * 1.05 + (b[i] - .5) * .5), o); for (let c = 0; c < 3; c++) o[c] = mix(1, o[c], heat) * v; } else o[0] = o[1] = o[2] = v; } }); },
  steel() { const N = 512, s = fbm(N, 6, 48, 3, 21, .7), f = fbm(N, 4, 4, 4, 22), c = new Float32Array(N * N), r = rnd(23); for (let k = 0; k < 170; k++) line(N, c, r() * N, r() * N, (r() - .5) * (r() < .7 ? .5 : 6), 30 + r() * 150, .25 + .75 * r() * r(), .02, r); const h = s.map((v, i) => v * .5 - c[i] * .5);
    return bake(N, { cap: 1, h, k: .8, rgh: i => .26 + .16 * (s[i] - .5) + .2 * (f[i] - .5) + .16 * c[i], col: (i, x, y, o) => { o[0] = o[1] = o[2] = .92 + .1 * (s[i] - .5) + .16 * (f[i] - .5) - .06 * c[i]; } }); },
  galvanised() { const N = 512, C = 13, r = rnd(31), P = Array.from({ length: C * C }, () => [r(), r(), r(), r() * Math.PI, r() - .5, r() - .5]), f = fbm(N, 3, 3, 4, 32), g = fbm(N, 40, 40, 2, 33), h = new Float32Array(N * N), v = new Float32Array(N * N), q = new Float32Array(N * N), w = N / C;
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const X = x / w + (g[i] - .5) * .5, Y = y / w + (f[i] - .5) * .5, a = Math.floor(X), b = Math.floor(Y); let d1 = 9, d2 = 9, B = null, bx = 0, by = 0; for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const c = P[(b + j + C) % C * C + (a + k + C) % C], dx = a + k + c[0] - X, dy = b + j + c[1] - Y, d = dx * dx + dy * dy; if (d < d1) { d2 = d1; d1 = d; B = c; bx = dx; by = dy; } else if (d < d2) d2 = d; }
      const feather = Math.sin((bx * Math.cos(B[3]) + by * Math.sin(B[3])) * 46 + g[i] * 7) * .5 + .5, e = sm(0, .1, d2 - d1); v[i] = B[2] * e + (1 - e) * .5 + (feather - .5) * .22; q[i] = B[2]; h[i] = (bx * B[4] + by * B[5]) * 1.4 + feather * .05 + g[i] * .12; }
    return bake(N, { cap: 1, h, k: 1.6, rgh: i => .46 + .2 * (v[i] - .5) + .22 * (f[i] - .5), col: (i, x, y, o) => { const t = .84 + .2 * (v[i] - .5) - .28 * sm(.5, .8, f[i]); o[0] = t * .985; o[1] = t; o[2] = t * 1.01; } }); },
  carbon() { const N = 512, K = 16, w = N / K, h = new Float32Array(N * N), wp = new Float32Array(N * N), v = new Float32Array(N * N), fx = fbm(N, 160, 5, 1, 41), fy = fbm(N, 5, 160, 1, 42), r = rnd(43), tone = Array.from({ length: K * 2 }, () => r());
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const a = Math.floor(x / w), b = Math.floor(y / w), u = x / w - a, t = y / w - b, d = (a - b + K) % 4, warp = d < 2, s = warp ? ((1 - d) + t) / 2 : (d - 2 + u) / 2, c = (warp ? u : t) * 2 - 1, up = Math.sin(Math.PI * s), fib = warp ? fx[i] : fy[i]; h[i] = up ** .7 * (1 - .32 * c * c - .4 * c ** 8) + (fib - .5) * .1; wp[i] = warp ? 1 : 0; v[i] = (.55 + .45 * up ** .5) * (1 - .55 * c ** 10) * (.86 + .28 * fib) * (.9 + .2 * tone[warp ? a : K + b]); }
    return bake(N, { cap: 1, h, k: 3.2, al: i => wp[i], rgh: i => .5 - .16 * v[i], col: (i, x, y, o) => { o[0] = o[1] = o[2] = v[i]; } }); },
  paint() { const N = 512, r = rnd(51), h = new Float32Array(N * N), id = new Int32Array(N * N), nx = new Float32Array(9000), C = 90; for (let k = 0; k < 8100; k++) { nx[k] = r(); stone(N, h, id, k, (k % C + r()) * N / C, ((k / C | 0) + r()) * N / C, 2.5 + 2.5 * r(), .5 + r(), 9, 1, 0, 1); } const f = h.map((v, i) => nx[id[i]]); return bake(N, { cap: 1, h: f, k: .5, rgh: () => .42 }); },
  peel() { const N = 256, f = fbm(N, 14, 14, 2, 55, .45); return bake(N, { h: f, k: 3, rgh: () => .1 }); },
  rubber() { const N = 512, g = fbm(N, 128, 128, 2, 61, .8), f = fbm(N, 4, 4, 4, 62), s = fbm(N, 4, 64, 3, 63), c = new Float32Array(N * N), r = rnd(64); for (let k = 0; k < 90; k++) line(N, c, r() * N, r() * N, (r() - .5) * .7, 14 + r() * 60, .3 + .7 * r() * r(), .06, r); const h = g.map((v, i) => v * .8 + s[i] * .5 - c[i] * .3);
    return bake(N, { cap: 1, h, k: 1.5, rgh: i => .8 + .18 * (f[i] - .5) + .16 * (g[i] - .5) + .08 * c[i], col: (i, x, y, o) => { const v = .8 + .2 * (g[i] - .5) + .26 * (f[i] - .5) + .16 * (s[i] - .5) + .12 * c[i]; o[0] = v; o[1] = v * .992; o[2] = v * .985; } }); },
  asphalt(wet = 0) { const S = ground(), N = S.N, { h, id, tone, f, g, c } = S, pud = wet ? fbm(N, 3, 3, 5, 79) : null, mk = wet ? pud.map(v => sm(.5, .585, v)) : null;
    return bake(N, { ns: 1, k: 1.5, h: wet ? h.map((v, i) => (v - c[i] * .7) * (1 - .985 * mk[i])) : h.map((v, i) => v - c[i] * .7), rgh: i => wet ? mix(.42 + .3 * (g[i] - .5) - .1 * h[i], .035, mk[i]) : .9 + .14 * (g[i] - .5) - .1 * (h[i] > .5 ? 1 : 0),
      col: (i, x, y, o) => { const t = tone[id[i]], q = h[i], b = .235 + .1 * (g[i] - .5), a = q > .12 ? mix(b, .27 + .3 * t, sm(.12, .5, q)) : b, v = (a + .09 * (f[i] - .5)) * (1 - .5 * c[i]), hue = q > .3 ? (t * 37 % 1 - .5) * .05 : 0, w = wet ? mix(.62, .42, mk[i]) : 1; o[0] = (v + hue) * w; o[1] = v * w; o[2] = (v - hue * .8 + .008) * w; } }); },
  asphalt_wet() { return GEN.asphalt(1); },
  concrete() { const N = 512, f = fbm(N, 3, 3, 5, 81, .6), g = fbm(N, 96, 96, 3, 82, .7), h = new Float32Array(N * N), id = new Int32Array(N * N), r = rnd(83), c = new Float32Array(N * N); for (let k = 0; k < 420; k++) stone(N, h, id, 0, r() * N, r() * N, 1 + 3.2 * r() ** 4, .5 + .5 * r(), 3, 1, 0, 1); for (let k = 0; k < 4; k++) line(N, c, r() * N, r() * N, r() * 6, 120 + r() * 160, .35, .3, r);
    return bake(N, { k: 1.3, h: g.map((v, i) => v * .55 - h[i] - c[i] * .5), rgh: i => .88 + .14 * (g[i] - .5) + .1 * (f[i] - .5), col: (i, x, y, o) => { const v = (.62 + .24 * (f[i] - .5) + .09 * (g[i] - .5)) * (1 - .34 * h[i]) * (1 - .4 * c[i]); o[0] = v * 1.01; o[1] = v; o[2] = v * .965; } }); },
  wood() { const N = 512, B = 4, W = N / B, s = fbm(N, 2, 40, 4, 91, .7), d = fbm(N, 2, 5, 3, 92, .5), p = fbm(N, 20, 256, 1, 93), r = rnd(94), P = Array.from({ length: B }, () => ({ o: r() * N | 0, t: r(), k: 3 + 3 * r(), e: r() })), A = [.2, .098, .045], M = [.42, .235, .115], Z = [.6, .385, .2], h = new Float32Array(N * N), q = new Float32Array(N * N), gap = new Float32Array(N * N), po = new Float32Array(N * N), pk = new Uint8Array(N * N);
    for (let y = 0, i = 0; y < N; y++) { const b = y / W | 0, v = (y % W) / W, e = Math.min(v, 1 - v) * W, Q = P[b]; for (let x = 0; x < N; x++, i++) { const j = y * N + ((x + Q.o) & N - 1), ring = .5 + .5 * Math.sin(TAU * (v * Q.k + d[j] * 5 + Q.e)); q[i] = clamp(.42 * ring ** 1.6 + .75 * (s[j] - .22) + (Q.t - .5) * .3); po[i] = sm(.7, .86, p[j]); gap[i] = 1 - sm(.6, 2.4, e); pk[i] = b; h[i] = -gap[i] * 1.6 - po[i] * .22 + s[j] * .25; } }
    return bake(N, { k: 1.1, h, rgh: i => .34 + .12 * (s[i] - .5) + .2 * po[i] + .4 * gap[i], col: (i, x, y, o) => { const t = q[i], m = (1 - .3 * po[i]) * (1 - .8 * gap[i]) * (.92 + .16 * P[pk[i]].e); for (let c = 0; c < 3; c++) o[c] = (t < .5 ? mix(Z[c], M[c], t * 2) : mix(M[c], A[c], t * 2 - 1)) * m; } }); },
  gravel() { const N = 512, r = rnd(101), h = new Float32Array(N * N), id = new Int32Array(N * N), t = [0]; let k = 1; for (const [n, a, b, z] of [[5200, 3, 5, .4], [2300, 5, 9, .75], [300, 9, 13, 1]]) for (let i = 0; i < n; i++, k++) { const an = r() * 6.283; t[k] = r(); stone(N, h, id, k, r() * N, r() * N, a + (b - a) * r(), z * (.65 + .35 * r()), 1.5, Math.cos(an), Math.sin(an), 1.05 + .5 * r()); } const g = fbm(N, 128, 128, 2, 102), f = fbm(N, 3, 3, 3, 103);
    return bake(N, { k: 4.2, h: h.map((v, i) => v + g[i] * .08), rgh: i => .9 + .12 * (g[i] - .5), col: (i, x, y, o) => { const q = t[id[i]], v = (.42 + .3 * q) * (.34 + .72 * sm(.02, .5, h[i])) * (.92 + .16 * g[i]) * (.94 + .12 * f[i]), w = q * 53 % 1; o[0] = v * (1.04 + .1 * w); o[1] = v * (1 + .02 * w); o[2] = v * (.95 - .2 * w); } }); },
  grass() { const N = 512, r = rnd(111), h = new Float32Array(N * N), t = new Float32Array(N * N), M = N - 1, f = fbm(N, 3, 3, 4, 112); for (let k = 0; k < 15000; k++) { let x = r() * N, y = r() * N; const a = r() * TAU, L = 10 + 18 * r(), z = .25 + .75 * k / 15000, q = r(), bend = (r() - .5) * .08; let b = a; for (let s = 0; s < L; s++) { b += bend; x += Math.cos(b); y += Math.sin(b); const u = s / L, e = z * (.45 + .55 * u); for (const j of [0, 1]) { const p = (Math.floor(y + j * Math.cos(b)) & M) * N + (Math.floor(x - j * Math.sin(b)) & M); if (e * (1 - j * .12) > h[p]) { h[p] = e * (1 - j * .12); t[p] = q * .7 + .3 * u; } } } }
    return bake(N, { k: 2.2, h, rgh: i => .82 + .1 * t[i], col: (i, x, y, o) => { const e = .3 + .7 * sm(.1, .95, h[i]), q = t[i], d = (f[i] - .5) * .25; o[0] = (.2 + .2 * q + d * .6) * e; o[1] = (.4 + .17 * q + d * .3) * e; o[2] = (.12 + .06 * q) * e; } }); },
  fabric() { const N = 512, K = 96, w = N / K, h = new Float32Array(N * N), f = fbm(N, 3, 4, 3, 121), g = fbm(N, 200, 200, 1, 122); for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const a = Math.floor(x / w), b = Math.floor(y / w), u = x / w - a, v = y / w - b, over = (a + b) & 1; h[i] = over ? Math.sin(Math.PI * u) ** .6 * (.45 + .55 * Math.sin(Math.PI * v)) : Math.sin(Math.PI * v) ** .6 * (.45 + .55 * Math.sin(Math.PI * u)); }
    return bake(N, { cap: 1, k: .9, h: h.map((v, i) => v + f[i] * 3 + g[i] * .3), rgh: i => .86 + .1 * (g[i] - .5), col: (i, x, y, o) => { o[0] = o[1] = o[2] = .72 + .24 * h[i] + .1 * (f[i] - .5) + .08 * (g[i] - .5); } }); },
  plastic() { const N = 256, g = fbm(N, 64, 64, 2, 131, .6), f = fbm(N, 4, 4, 3, 132); return bake(N, { h: g, k: .8, rgh: i => .44 + .16 * (g[i] - .5) + .14 * (f[i] - .5) }); },
  visor() { const N = 256, f = fbm(N, 3, 3, 4, 141, .6), s = fbm(N, 6, 40, 2, 142), h = fbm(N, 2, 2, 2, 143); return bake(N, { h, k: .5, rgh: i => .07 + .16 * sm(.5, .8, f[i]) + .07 * sm(.55, .85, s[i]) }); },
  glass() { const N = 512, f = fbm(N, 3, 3, 4, 151, .6), s = fbm(N, 3, 48, 3, 152, .7), h = fbm(N, 2, 2, 2, 153); return bake(N, { h, k: .4, rgh: i => .04 + .24 * sm(.5, .82, f[i]) * (.4 + 1.2 * s[i]) + .06 * sm(.6, .85, s[i]) }); },
  cardboard() { const N = 512, K = 48, r = rnd(161), a = new Float32Array(N * N), b = new Float32Array(N * N), f = fbm(N, 3, 3, 4, 162), g = fbm(N, 100, 50, 2, 163); for (let k = 0; k < 900; k++) line(N, k & 1 ? a : b, r() * N, r() * N, r() * 6.28, 6 + 26 * r(), .2 + .8 * r() * r(), .16, r); const cor = y => .5 + .5 * Math.cos(TAU * y * K / N);
    return bake(N, { k: 1, h: g.map((v, i) => v * .35 + a[i] * .18 + cor(i / N | 0) * .22), rgh: i => .9 + .1 * (g[i] - .5), col: (i, x, y, o) => { const v = 1 + .22 * (f[i] - .5) + .1 * (g[i] - .5) + .13 * a[i] - .17 * b[i] + .035 * (cor(y) - .5); o[0] = .66 * v; o[1] = .5 * v; o[2] = .345 * v; } }); },
};
// Aggregate shared by dry and wet asphalt.
let _ground; const ground = () => _ground || (_ground = (() => { const N = 1024, C = 236, r = rnd(71), h = new Float32Array(N * N), id = new Int32Array(N * N), tone = new Float32Array(C * C + 1), c = new Float32Array(N * N), w = N / C; for (let k = 0; k < C * C; k++) { const a = r() * 6.283; tone[k + 1] = r(); stone(N, h, id, k + 1, (k % C + r()) * w, ((k / C | 0) + r()) * w, 1.7 + 2.3 * r() ** 2, .45 + .55 * r(), 2.2, Math.cos(a), Math.sin(a), 1 + .5 * r()); }
  for (let k = 0; k < 7; k++) { const L = 160 + 300 * r(), [x, y, b] = line(N, c, r() * N, r() * N, r() * 6.283, L, .8, .55, r); if (r() < .6) line(N, c, x, y, b + 1, L * .4, .5, .5, r); }
  return { N, h, id, tone, c, f: fbm(N, 3, 3, 5, 72, .55), g: fbm(N, 256, 256, 2, 73, .7) }; })());

const MAPS = new Map(), info = (name, arg = 0) => { const k = name + arg; if (!MAPS.has(k)) { if (!GEN[name]) throw new Error(`textures.js has no "${name}". Use one of: ${Object.keys(BASE).join(', ')}`); MAPS.set(k, name === 'asphalt_wet' ? GEN.asphalt(1) : GEN[name](arg)); } return MAPS.get(k); };
export function maps(name) { const m = info(name), o = { normalMap: m.normalMap, roughnessMap: m.roughnessMap, normalScale: new T.Vector2(1, 1).multiplyScalar(BASE[name].ns || 1) }; if (m.map) o.map = m.map; if (m.metalnessMap) o.metalnessMap = m.metalnessMap; return o; }

// ---------- materials ----------
const BASE = {
  carbon: { color: '#54575c', metal: .8, ns: .8, cc: 1, ccr: .05 }, titanium: { color: '#c3bbb1', metal: 1, ns: .5 }, steel: { color: '#c6c8ca', metal: 1, ns: .35 }, galvanised: { color: '#c3c8cb', metal: .9, ns: .5 }, paint: { color: '#d8262c', metal: .35, ns: .5, cc: 1, ccr: .035 },
  rubber: { color: '#2b2b2d', metal: 0, ns: .8 }, asphalt: { color: '#ffffff', metal: 0, ns: 1 }, asphalt_wet: { color: '#ffffff', metal: 0, ns: 1 }, concrete: { color: '#ffffff', metal: 0, ns: .8 }, wood: { color: '#ffffff', metal: 0, ns: .6 }, gravel: { color: '#ffffff', metal: 0, ns: 1 }, grass: { color: '#ffffff', metal: 0, ns: 1 },
  fabric: { color: '#d8dade', metal: 0, ns: .7 }, plastic: { color: '#3a3d44', metal: 0, ns: .35 }, visor: { color: '#ffffff', metal: 1, ns: .15, cc: 1, ccr: .02 }, glass: { color: '#cfe6ee', metal: 0, ns: .15 }, cardboard: { color: '#ffffff', metal: 0, ns: .8 },
};
export const NAMES = Object.keys(BASE);
const TX = new Map(), used = (t, u, v, turn) => { if (!t || u === 1 && v === 1 && !turn) return t; const k = [t.id, u, v, turn].join(); if (!TX.has(k)) { const ver = t.source.version, c = t.clone(); t.source.version = ver; c.repeat.set(u, v); if (turn) c.rotation = Math.PI / 2; TX.set(k, c); } return TX.get(k); };
const F = x => { const s = String(+(+x).toFixed(5)); return /[.e]/.test(s) ? s : s + '.'; };

// Shader edits. All of them are a few plain instructions, no extra passes.
function patch(m, { box, env, kind, hue, uv }) {
  if (!box && env === undefined && !kind) return m; const key = JSON.stringify([box, env, kind, hue, uv]);
  m.onBeforeCompile = s => { let f = s.fragmentShader, v = s.vertexShader; const C = T.ShaderChunk, D = `#include <normal_fragment_maps>`;
    if (box) { const V = ['Map', 'NormalMap', 'RoughnessMap', 'MetalnessMap', 'ClearcoatNormalMap']; v = v.replace('#include <common>', '#include <common>\nvarying vec3 vBP; varying vec3 vBN;').replace('#include <begin_vertex>', `#include <begin_vertex>
      { mat4 bm = modelMatrix;\n#ifdef USE_INSTANCING\n bm = modelMatrix * instanceMatrix;\n#endif\n vBP = position * vec3( length( bm[0].xyz ), length( bm[1].xyz ), length( bm[2].xyz ) ); vBN = normal; }`);
      f = f.replace('#include <uv_pars_fragment>', 'varying vec3 vBP; varying vec3 vBN;\n' + V.map(n => `vec2 v${n}Uv;`).join(' ')).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n vec3 bA = abs( vBN ); vec2 bU = ( bA.x > bA.y && bA.x > bA.z ? vBP.zy : bA.y > bA.z ? vBP.xz : vBP.xy ) * ${F(1 / box)}; ${uv ? 'bU = vec2( bU.y, - bU.x );' : ''} ${V.map(n => `v${n}Uv = bU${n === 'ClearcoatNormalMap' ? ' * 2.' : ''};`).join(' ')}`); }
    if (env !== undefined) f = f.replace('#include <envmap_physical_pars_fragment>', C.envmap_physical_pars_fragment.replace(/envMapIntensity/g, `( envMapIntensity * ${F(env)} )`));
    if (kind === 'carbon') f = f.replace(D, D + `\n { float wp = texture2D( normalMap, vNormalMapUv ).a; vec3 cF = normalize( mix( tbn[0], tbn[1], wp ) ), cV = normalize( vViewPosition ), cN = normalize( cV - cF * dot( cV, cF ) ); normal = normalize( mix( normal, cN, .5 * abs( wp * 2. - 1. ) ) ); }`);
    if (kind === 'visor') f = f.replace(D, D + `\n { float nv = saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ); diffuseColor.rgb *= .16 + .68 * ( .5 + .5 * cos( 6.28318 * ( vec3( 0., .3, .62 ) + ${F(hue)} + ( 1. - nv ) * .85 ) ) ); }`);
    if (kind === 'glass') f = f.replace('#include <opaque_fragment>', `float gF = pow( 1. - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 4. ), gA = diffuseColor.a + ( 1. - diffuseColor.a ) * gF * .7; gl_FragColor = vec4( totalDiffuse * diffuseColor.a + totalSpecular * ( 1. + gF ) + totalEmissiveRadiance, gA );`).replace('#include <fog_fragment>', C.fog_fragment.replace('fogColor,', 'fogColor * gl_FragColor.a,'));
    s.fragmentShader = f; s.vertexShader = v; };
  m.customProgramCacheKey = () => key; m.clone = () => { const c = Object.getPrototypeOf(m).clone.call(m); return patch(c, { box, env, kind, hue, uv }); }; return m;
}

const MATS = new Map();
export function pbr(name, o = {}) {
  const B = BASE[name]; if (!B) throw new Error(`textures.js has no "${name}". Use one of: ${NAMES.join(', ')}`);
  const key = name + JSON.stringify(o, (k, v) => v && v.isTexture ? 'tex' + v.id : v && v.isColor ? v.getHexString() : v); if (!o.fresh && MATS.has(key)) return MATS.get(key);
  const { color = B.color, repeat = 1, rough, metal = B.metal, clearcoat = B.cc, env, turn = false, box = 0, heat = 0, normal = 1, hue = 0, fresh, ...rest } = o, M = info(name, name === 'titanium' ? Math.round(heat * 10) / 10 : 0), [u, v] = Array.isArray(repeat) ? repeat : [repeat, repeat], t = x => used(x, u, v, turn);
  const c = new T.Color(color), top = Math.max(c.r, c.g, c.b); if (top > .7 && B.color !== '#ffffff') c.multiplyScalar(.7 / top);
  const p = { color: c, metalness: metal, roughness: rough === undefined ? 1 : rough / M.mean, map: t(M.map) || null, normalMap: t(M.normalMap), normalScale: new T.Vector2(1, 1).multiplyScalar((B.ns || 1) * normal), name };
  if (name !== 'paint') p.roughnessMap = t(M.roughnessMap); else p.roughness = rough ?? .42;
  if (B.cc) { p.clearcoat = clearcoat; p.clearcoatRoughness = B.ccr; if (name === 'paint') { p.clearcoatNormalMap = used(info('peel').normalMap, u, v, false); p.clearcoatNormalScale = new T.Vector2(.05, .05); } }
  if (name === 'glass') Object.assign(p, { transparent: true, opacity: .1, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor });
  const m = patch(new (B.cc ? T.MeshPhysicalMaterial : T.MeshStandardMaterial)({ ...p, ...rest }), { box, env, kind: ['carbon', 'visor', 'glass'].includes(name) ? name : '', hue, uv: turn });
  if (!fresh) MATS.set(key, m); return m;
}

// ---------- reflections ----------
const ENV = new WeakMap(), envOnce = (R, key, make) => { let m = ENV.get(R); if (!m) ENV.set(R, m = new Map()); if (!m.has(key)) m.set(key, make()); return m.get(key); };
// paint(x, y, z, o, u, v) writes linear HDR light arriving from that direction.
function dome(R, paint, W = 1024) { const H = W / 2, d = new Uint16Array(W * H * 4), o = [0, 0, 0], hf = T.DataUtils.toHalfFloat, one = hf(1); for (let y = 0, p = 0; y < H; y++) { const el = ((y + .5) / H - .5) * Math.PI, Y = Math.sin(el), q = Math.cos(el); for (let x = 0; x < W; x++, p += 4) { const a = ((x + .5) / W - .5) * TAU; paint(q * Math.cos(a), Y, q * Math.sin(a), o, x / W, y / H); d[p] = hf(o[0]); d[p + 1] = hf(o[1]); d[p + 2] = hf(o[2]); d[p + 3] = one; } }
  const t = new T.DataTexture(d, W, H, T.RGBAFormat, T.HalfFloatType); t.mapping = T.EquirectangularReflectionMapping; t.magFilter = t.minFilter = T.LinearFilter; t.colorSpace = T.LinearSRGBColorSpace; t.needsUpdate = true; const old = R.getRenderTarget(), g = new T.PMREMGenerator(R), out = g.fromEquirectangular(t).texture; g.dispose(); t.dispose(); R.setRenderTarget(old); return out; }
const lin = c => { const k = new T.Color(c); return [k.r, k.g, k.b]; };

// A dark photo studio: big soft boxes with crisp edges and black flags between them. softboxes: how many (1 to 5) or your own list of
// { az, el, w, h, i, color } in degrees (az 0 = +z, 90 = +x, el = height), i = brightness.
export function studioEnv(renderer, { key = '#ffffff', fill = '#cfe0ff', floor = '#2a2d33', wall = '#15171b', softboxes = 4, power = 1 } = {}) {
  return envOnce(renderer, 'studio' + JSON.stringify([key, fill, floor, wall, softboxes, power]), () => { const L = Array.isArray(softboxes) ? softboxes : [{ az: 10, el: 68, w: 74, h: 40, i: 6, color: key }, { az: 68, el: 22, w: 20, h: 66, i: 8, color: key }, { az: -72, el: 18, w: 13, h: 70, i: 4.5, color: fill }, { az: 172, el: 30, w: 60, h: 12, i: 5, color: fill }, { az: -20, el: 8, w: 9, h: 44, i: 2.5, color: key }].slice(0, softboxes);
    const S = L.map(b => { const a = b.az * Math.PI / 180, e = b.el * Math.PI / 180, z = new T.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)), x = new T.Vector3(0, 1, 0).cross(z).normalize(), y = new T.Vector3().crossVectors(z, x); return { z, x, y, w: Math.tan(b.w * Math.PI / 360), h: Math.tan(b.h * Math.PI / 360), c: lin(b.color || key).map(v => v * b.i * power) }; }), fl = lin(floor), wa = lin(wall);
    return dome(renderer, (X, Y, Z, o) => { const g = Y < 0 ? sm(0, -.25, Y) : 0, up = .5 + .9 * sm(-.1, .5, Y); for (let c = 0; c < 3; c++) o[c] = mix(wa[c] * up, fl[c] * (.6 + .9 * sm(0, -1, Y)), g); for (const s of S) { const d = X * s.z.x + Y * s.z.y + Z * s.z.z; if (d < .05) continue; const a = Math.abs(X * s.x.x + Y * s.x.y + Z * s.x.z) / d / s.w, b0 = (X * s.y.x + Y * s.y.y + Z * s.y.z) / d / s.h, b = Math.abs(b0); if (a < 1.35 && b < 1.35) { const flag = Math.max(a, b), k = (1 - sm(.96, 1, a)) * (1 - sm(.97, 1, b)) * (.72 + .28 * b0) * (1 - .25 * a * a); for (let c = 0; c < 3; c++) o[c] = flag > 1 ? o[c] * sm(1.05, 1.35, flag) : mix(o[c] * .1, s.c[c], k); } } }); }); }

const SKY = { day: { top: '#1c5fc0', mid: '#5aa2ea', low: '#cfe6f8', gnd: '#6d6f68', sun: '#fff0d2', I: 70, r: 2.2, glow: 1.6, k: 1, dir: [6, 9, 5], cl: .9 }, sunset: { top: '#27356f', mid: '#c4567c', low: '#ffbe6b', gnd: '#5b4238', sun: '#ffb163', I: 55, r: 2.6, glow: 3, k: .9, dir: [5.2, 3.1, 8], cl: .5 }, overcast: { top: '#8b97a2', mid: '#a9b4be', low: '#c9d2d9', gnd: '#63686c', sun: '#ffffff', I: 0, r: 20, glow: .5, k: 1, dir: [4, 10, 3], cl: .5 }, night: { top: '#04060f', mid: '#0a1430', low: '#23345f', gnd: '#14161c', sun: '#e6eeff', I: 60, r: 1.5, glow: .12, k: .7, dir: [3, 9, 5], cl: .2 } };
// Outdoor light for reflections. The sun (or 14 floodlights at night) is a real HDR spot, in the same place as in world.js.
export function skyEnv(renderer, mood = 'day', { dir } = {}) {
  const M = SKY[mood] || SKY.day; return envOnce(renderer, 'sky' + mood + (dir || ''), () => { const c4 = [M.top, M.mid, M.low, M.gnd].map(lin), sc = lin(M.sun), s = new T.Vector3(...(dir || M.dir)).normalize(), cs = Math.cos(M.r * Math.PI / 180), N = 256, cl = fbm(N, 5, 10, 4, 171, .55), lamps = mood === 'night' ? Array.from({ length: 14 }, (_, i) => { const a = i / 14 * TAU + .1, e = .42 + .1 * (i & 1); return [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; }) : [s.toArray()];
    return dome(renderer, (X, Y, Z, o, u, v) => { const e = Math.max(0, Y), t = e ** .55, w = Y > 0 ? sm(.52, .72, cl[(v * 2.2 * N & N - 1) * N + (u * N & N - 1)]) * sm(.02, .2, Y) * (1 - .5 * sm(.6, 1, Y)) * M.cl : 0, g = sm(.01, -.03, Y); for (let c = 0; c < 3; c++) { const q = t < .5 ? mix(c4[2][c], c4[1][c], t * 2) : mix(c4[1][c], c4[0][c], t * 2 - 1); o[c] = mix(mix(q, mix(1, c4[2][c], .5) * (mood === 'night' ? .1 : .95), w * .8), c4[3][c] * (.5 + .5 * sm(-1, 0, Y)), g) * M.k; }
      let gl = 0, hit = 0; for (const l of lamps) { const d = X * l[0] + Y * l[1] + Z * l[2]; if (d > cs) hit = 1; else if (d > .5) { const f = Math.max(gl, d ** 40 * .6 + d ** 6 * .18); gl = f; } } for (let c = 0; c < 3; c++) o[c] += (gl * M.glow * (1 - g) + hit * M.I) * sc[c]; }); }); }
