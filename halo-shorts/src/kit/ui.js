// Timing, easing and flat 2D label helpers shared by every film.
// All 2D coordinates are in a fixed 1080 x 1920 space, whatever the preview size is.
import * as T from 'three';

export const W = 1080, H = 1920;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a));            // 0..1 progress of t through [a, b]
export const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
export const easeIn = (x, p = 3) => clamp(x) ** p;
export const easeOut = (x, p = 3) => 1 - (1 - clamp(x)) ** p;
export const easeInOut = (x, p = 3) => { x = clamp(x); return x < .5 ? .5 * (2 * x) ** p : 1 - .5 * (2 - 2 * x) ** p; };
export const back = (x, s = 1.9) => { x = clamp(x) - 1; return 1 + (s + 1) * x * x * x + s * x * x; };   // overshoot pop
export const spring = (x, f = 3, d = 5) => x <= 0 ? 0 : 1 - Math.exp(-d * x) * Math.cos(2 * Math.PI * f * x);
export const bump = (t, a, b, fade = .15) => smooth(seg(t, a, a + fade)) * (1 - smooth(seg(t, b - fade, b))); // on between a and b

export function rng(seed = 1) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let x = Math.imul(s ^ (s >>> 15), 1 | s); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
export function noise1(x, seed = 0) { const h = n => { const s = Math.sin((n + seed * 57.3) * 127.1) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; }; const i = Math.floor(x), f = x - i; return lerp(h(i), h(i + 1), f * f * (3 - 2 * f)); }

// Camera shake offset [x, y, roll] that decays after a hit at t0. Pure function of t.
export function shake(t, t0, amp = 1, dur = .5, freq = 26) {
  const k = t < t0 ? 0 : Math.exp(-(t - t0) / dur * 3.2) * amp;
  return [noise1(t * freq, 1) * k, noise1(t * freq, 2) * k, noise1(t * freq, 3) * k * .5];
}

// World position -> [x, y, depth] in 1080 x 1920 label space.
const _v = new T.Vector3();
export function project(p, camera, w = W, h = H) { _v.copy(p).project(camera); return [(_v.x * .5 + .5) * w, (-_v.y * .5 + .5) * h, _v.z]; }

export const FONT = { big: '"Archivo Black"', cap: '"Cap Sans"', hand: '"Noodle Hand"' };
export const C = { white: '#ffffff', ink: '#0a0b0f', red: '#ff3b3b', green: '#35e06f', blue: '#4aa8ff', yellow: '#ffd32a', orange: '#ff9a3c', pink: '#ff3d7f' };

// Big outlined label, the channel's look. k = 0..1 pop-in progress (uses overshoot), a = alpha.
export function label(ctx, text, x, y, { size = 110, color = C.white, stroke = C.ink, width = .2, k = 1, a = 1, rot = 0, font = FONT.big, align = 'center', maxW = 960, squash = 1, shadow = true } = {}) {
  if (k <= 0 || a <= 0) return; ctx.save(); ctx.globalAlpha *= clamp(a); ctx.translate(x, y); ctx.rotate(rot);
  const s = back(k); ctx.scale(s, s * squash); ctx.font = `${size}px ${font}`; ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const m = ctx.measureText(text).width; if (m > maxW) ctx.scale(maxW / m, maxW / m);
  if (shadow) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = size * .18; ctx.shadowOffsetY = size * .06; }
  ctx.strokeStyle = stroke; ctx.lineWidth = size * width; ctx.strokeText(text, 0, 0); ctx.shadowColor = 'transparent'; ctx.fillStyle = color; ctx.fillText(text, 0, 0); ctx.restore();
}

// Rounded tag with text inside.
export function pill(ctx, text, x, y, { size = 54, color = C.white, bg = 'rgba(8,10,16,.82)', border = null, k = 1, a = 1, rot = 0, font = FONT.big, pad = .55 } = {}) {
  if (k <= 0 || a <= 0) return; ctx.save(); ctx.globalAlpha *= clamp(a); ctx.translate(x, y); ctx.rotate(rot); const s = back(k); ctx.scale(s, s);
  ctx.font = `${size}px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const w = ctx.measureText(text).width + size * pad * 2, h = size * 1.6;
  ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, h * .32); ctx.fillStyle = bg; ctx.fill(); if (border) { ctx.lineWidth = size * .1; ctx.strokeStyle = border; ctx.stroke(); }
  ctx.fillStyle = color; ctx.fillText(text, 0, size * .05); ctx.restore();
}

// Hand-drawn style check and cross. k = 0..1 draw-on progress.
export function check(ctx, x, y, r, k, color = C.green) { stroke(ctx, [[-.75, .05], [-.2, .6], [.85, -.6]], x, y, r, k, color); }
export function cross(ctx, x, y, r, k, color = C.red) { stroke(ctx, [[-.7, -.7], [.7, .7]], x, y, r, clamp(k * 2), color); stroke(ctx, [[.7, -.7], [-.7, .7]], x, y, r, clamp(k * 2 - 1), color); }
function stroke(ctx, pts, x, y, r, k, color) {
  if (k <= 0) return; const L = []; let tot = 0; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); L.push(d); tot += d; }
  for (const [c, w] of [[C.ink, .5], [color, .3]]) { ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = c; ctx.lineWidth = r * w; ctx.beginPath(); ctx.moveTo(x + pts[0][0] * r, y + pts[0][1] * r); let left = tot * clamp(k);
    for (let i = 1; i < pts.length && left > 0; i++) { const f = Math.min(1, left / L[i - 1]); ctx.lineTo(x + lerp(pts[i - 1][0], pts[i][0], f) * r, y + lerp(pts[i - 1][1], pts[i][1], f) * r); left -= L[i - 1]; } ctx.stroke(); ctx.restore(); }
}

export function vignette(ctx, a = .45) { const g = ctx.createRadialGradient(W / 2, H * .46, H * .3, W / 2, H * .5, H * .68); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
export function flash(ctx, a, color = '255,255,255') { if (a > .004) { ctx.fillStyle = `rgba(${color},${clamp(a)})`; ctx.fillRect(0, 0, W, H); } }

// Start time of the n-th word (0 = first) that matches `text`, from words.json. Cue shots with this, not with typed-in numbers.
export const at = (words, text, n = 0) => { const k = text.toLowerCase(); const m = words.filter(w => w[0].toLowerCase().replace(/[^a-z0-9'-]/g, '') === k); if (!m[n]) throw new Error('no word ' + text + ' #' + n); return m[n][1]; };
