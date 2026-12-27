// Flat 2D effects for the overlay pass. Units are always 1080 x 1920, whatever the preview size.
// Every function depends only on its arguments, so any frame can be drawn on its own, in any order.
//   Drawn over the picture ....... speedLines recFrame dial bar ring counter confetti stamp arrow underline spotlight letterbox lightLeak grain
//   Redraw the picture itself .... warp vhs     (call these FIRST in overlay(), labels after them)
//   Returns a Path2D ............. splitWipe
// The host (film.html) already adds film grain, vignette and the colour grade, steered by look(t). Do not stack grain() or a second vignette on top of it;
//   use grain, lightLeak and letterbox only as a short, deliberate effect (an archive shot, a flashback, a transition).
// x, y is the CENTRE for dial, ring, counter, stamp, underline, spotlight. x, y is the TOP LEFT corner for bar and recFrame.
// k is always 0..1 progress. Colours are any CSS colour.
import { W, H, C, FONT, rng, noise1, clamp, lerp, seg, smooth, easeIn, easeOut, back } from './ui.js';

const TAU = Math.PI * 2, _t = {}, _rgb = {};
// Reusable scratch canvases. They are fully redrawn on every use, so nothing leaks from one frame to the next.
const tmp = (id, w, h) => { let c = _t[id]; if (!c || c.width !== w || c.height !== h) { c = _t[id] = document.createElement('canvas'); c.width = w; c.height = h; c.g = c.getContext('2d', { willReadFrequently: true }); c.g.imageSmoothingQuality = 'medium'; } return c; };
const once = (id, w, h, draw) => { let c = _t[id]; if (!c) { c = _t[id] = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); } return c; };
const rgb = c => { if (_rgb[c]) return _rgb[c]; const g = tmp('rgb', 1, 1).g; g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; return _rgb[c] = [d[0], d[1], d[2]]; };
const tint = (c, a = 1, white = 0) => { const v = rgb(c); return `rgba(${v.map(x => Math.round(white >= 0 ? lerp(x, 255, white) : x * (1 + white))).join(',')},${clamp(a)})`; };

// ---------------------------------------------------------------------------------------------- over the picture

// Radial anime speed lines rushing out from (cx, cy). strength 0..1 = how far in they reach and how many there are.
export function speedLines(ctx, t, { cx = W / 2, cy = H * .42, strength = 1, color = '#ffffff', n = 90, fps = 15, seed = 1, hole = 330 } = {}) {
  const s = clamp(strength); if (s <= .01) return; const r = rng(seed * 977 + Math.floor(t * fps + 1e-4) * 31 + 5), R = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)) + 40, m = Math.round(n * (.35 + .65 * s)), p = new Path2D(), q = new Path2D();
  for (let i = 0; i < m; i++) { const a = (i + r() * .9) / m * TAU, w = (.006 + .034 * r() * r()) * (.5 + .5 * s), d = hole * (1.05 + 1.7 * r()) * (1.9 - .9 * s), ca = Math.cos(a), sa = Math.sin(a), g = i % 3 === 0 ? q : p, k = R * w; g.moveTo(cx + ca * d, cy + sa * d); g.lineTo(cx + ca * R - sa * k, cy + sa * R + ca * k); g.lineTo(cx + ca * R + sa * k, cy + sa * R - ca * k); g.closePath(); }
  ctx.save(); const f = (c, a) => { const g = ctx.createRadialGradient(cx, cy, hole, cx, cy, R); g.addColorStop(0, tint(c, 0)); g.addColorStop(.3, tint(c, a * .85)); g.addColorStop(1, tint(c, a)); return g; };
  ctx.fillStyle = f('#0a0b0f', .55 * s); ctx.fill(q); ctx.fillStyle = f(color, .95 * s); ctx.fill(p); ctx.restore();
}

// Broadcast camera frame: corner brackets, blinking REC dot, running timecode. (x, y, w, h) = the frame, top left corner first.
export function recFrame(ctx, t, { x = 60, y = 190, w = 960, h = 1180, color = '#ffffff', rec = true, code = true, start = 3725, a = 1, text = 'REC' } = {}) {
  if (a <= 0) return; const s = clamp(Math.min(w / 820, h / 560), .5, 1), L = Math.min(110 * s, w * .2, h * .2), i = 6 * s, f = Math.floor(Math.max(0, t) * 30 + 1e-4), sec = start + Math.floor(f / 30), z = v => String(v).padStart(2, '0');
  ctx.save(); ctx.globalAlpha *= clamp(a); ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
  const p = new Path2D(); for (const [cx, cy, dx, dy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) { p.moveTo(cx + dx * L, cy + dy * i / 2); p.lineTo(cx + dx * i / 2, cy + dy * i / 2); p.lineTo(cx + dx * i / 2, cy + dy * L); }
  const mx = x + w / 2, my = y + h / 2, c = 26 * s; p.moveTo(mx - c, my); p.lineTo(mx - c * .35, my); p.moveTo(mx + c * .35, my); p.lineTo(mx + c, my); p.moveTo(mx, my - c); p.lineTo(mx, my - c * .35); p.moveTo(mx, my + c * .35); p.lineTo(mx, my + c);
  ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = i + 6 * s; ctx.stroke(p); ctx.strokeStyle = color; ctx.lineWidth = i; ctx.stroke(p);
  ctx.font = `${50 * s}px ${FONT.cap}`; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; const say = (m, tx, ty, al, col) => { ctx.textAlign = al; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 11 * s; ctx.strokeText(m, tx, ty); ctx.fillStyle = col; ctx.fillText(m, tx, ty); };
  if (rec) { const dx = x + 58 * s, dy = y + 62 * s; if (((t % 1) + 1) % 1 < .6) { ctx.beginPath(); ctx.arc(dx, dy, 19 * s, 0, TAU); ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fill(); ctx.beginPath(); ctx.arc(dx, dy, 16 * s, 0, TAU); ctx.fillStyle = '#ff2d2d'; ctx.fill(); } say(text, dx + 34 * s, dy + 2 * s, 'left', color); }
  if (code) { const m = [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60, f % 30].map(z), cw = 62 * s, ex = x + w - 46 * s, ey = y + 62 * s; m.forEach((v, j) => { const px = ex - (3 - j) * (cw + 14 * s); [...v].forEach((d, u) => say(d, px - cw * .75 + u * cw * .5, ey + 2 * s, 'center', color)); if (j < 3) say(':', px + 7 * s, ey - 1 * s, 'center', color); }); }
  ctx.restore();
}

// Round gauge. k = needle 0..1. label = big text under the needle, marks = texts spaced evenly round the scale, e.g. ['0','4','8','12'].
export function dial(ctx, x, y, r, k, { label = '', color = C.orange, marks = [], face = '#12151d', rim = '#f3f5f8', ticks = 40, danger = 0, a = 1 } = {}) {
  if (a <= 0) return; k = clamp(k, -.02, 1.03); const A = v => Math.PI * .75 + v * Math.PI * 1.5, P = (v, q) => [Math.cos(A(v)) * q, Math.sin(A(v)) * q]; ctx.save(); ctx.globalAlpha *= clamp(a); ctx.translate(x, y); ctx.lineCap = 'butt';
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = r * .16; ctx.shadowOffsetY = r * .05; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = rim; ctx.fill(); ctx.restore();
  let g = ctx.createLinearGradient(0, -r, 0, r); g.addColorStop(0, '#ffffff'); g.addColorStop(.5, '#8b93a3'); g.addColorStop(1, '#e9edf4'); ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = g; ctx.fill(); ctx.beginPath(); ctx.arc(0, 0, r * .925, 0, TAU); g = ctx.createRadialGradient(0, -r * .4, r * .1, 0, 0, r); g.addColorStop(0, tint(face, 1, .16)); g.addColorStop(1, face); ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = r * .13; ctx.beginPath(); ctx.arc(0, 0, r * .8, A(0), A(1)); ctx.strokeStyle = 'rgba(255,255,255,.13)'; ctx.stroke(); if (danger > 0) { ctx.beginPath(); ctx.arc(0, 0, r * .8, A(1 - danger), A(1)); ctx.strokeStyle = 'rgba(255,59,59,.55)'; ctx.stroke(); }
  if (k > .002) { ctx.beginPath(); ctx.arc(0, 0, r * .8, A(0), A(Math.min(1, k))); ctx.strokeStyle = color; ctx.stroke(); }
  for (let i = 0; i <= ticks; i++) { const big = i % 5 === 0, v = i / ticks, [ax, ay] = P(v, r * .87), [bx, by] = P(v, r * (big ? .68 : .75)); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineWidth = r * (big ? .024 : .01); ctx.strokeStyle = big ? '#ffffff' : 'rgba(255,255,255,.6)'; ctx.stroke(); }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#ffffff'; ctx.font = `${r * .17}px ${FONT.big}`; marks.forEach((m, i) => { const [mx, my] = P(marks.length > 1 ? i / (marks.length - 1) : 0, r * .52); ctx.fillText(m, mx, my); });
  if (label) { let fs = r * .27; ctx.font = `${fs}px ${FONT.big}`; const mw = ctx.measureText(label).width; if (mw > r * 1.02) ctx.font = `${fs *= r * 1.02 / mw}px ${FONT.big}`; ctx.fillStyle = tint(color, 1, .25); ctx.fillText(label, 0, r * .69); }
  ctx.save(); ctx.rotate(A(k)); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = r * .05; ctx.shadowOffsetY = r * .03; ctx.beginPath(); ctx.moveTo(-r * .16, -r * .035); ctx.lineTo(r * .77, -r * .011); ctx.lineTo(r * .77, r * .011); ctx.lineTo(-r * .16, r * .035); ctx.closePath(); ctx.fillStyle = '#ff4136'; ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.arc(0, 0, r * .105, 0, TAU); g = ctx.createRadialGradient(-r * .03, -r * .04, 0, 0, 0, r * .11); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#6d7585'); ctx.fillStyle = g; ctx.fill(); ctx.restore();
}

// Progress bar, (x, y) = top left corner. parts = number of equal steps marked on it, label = text in the middle.
export function bar(ctx, x, y, w, h, k, { color = C.green, bg = '#12151d', border = '#ffffff', parts = 0, label = '', a = 1 } = {}) {
  if (a <= 0) return; k = clamp(k); const R = h * .5, b = h * .1; ctx.save(); ctx.globalAlpha *= clamp(a); ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = h * .35; ctx.shadowOffsetY = h * .1; ctx.beginPath(); ctx.roundRect(x, y, w, h, R); ctx.fillStyle = border; ctx.fill(); ctx.restore();
  ctx.beginPath(); ctx.roundRect(x + b, y + b, w - 2 * b, h - 2 * b, R - b); ctx.fillStyle = bg; ctx.fill(); ctx.save(); ctx.clip(); const fw = (w - 2 * b) * k; if (k > 0) { const g = ctx.createLinearGradient(0, y + b, 0, y + h - b); g.addColorStop(0, tint(color, 1, .45)); g.addColorStop(.45, color); g.addColorStop(1, tint(color, 1, -.25)); ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(x + b - R, y + b, fw + R, h - 2 * b, R - b); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.roundRect(x + b + h * .15, y + b + h * .09, Math.max(0, fw - h * .4), h * .11, h * .05); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,.55)'; for (let i = 1; i < parts; i++) ctx.fillRect(x + b + (w - 2 * b) * i / parts - h * .025, y + b, h * .05, h - 2 * b); ctx.restore();
  if (label) { ctx.font = `${h * .52}px ${FONT.big}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = C.ink; ctx.lineWidth = h * .14; ctx.strokeText(label, x + w / 2, y + h * .53); ctx.fillStyle = '#ffffff'; ctx.fillText(label, x + w / 2, y + h * .53); } ctx.restore();
}

// Countdown ring with a number in it. k = how much of the ring is left (1 = full, 0 = empty). kick 1 -> 0 = pop of the number.
export function ring(ctx, x, y, r, k, text = '', { color = C.yellow, track = 'rgba(10,11,15,.78)', kick = 0, a = 1 } = {}) {
  if (a <= 0) return; k = clamp(k); ctx.save(); ctx.globalAlpha *= clamp(a); ctx.translate(x, y); ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = r * .16; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fillStyle = track; ctx.fill(); ctx.restore();
  ctx.lineWidth = r * .17; ctx.beginPath(); ctx.arc(0, 0, r * .84, 0, TAU); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.stroke(); ctx.lineCap = 'round'; const e = -Math.PI / 2 + TAU * k; if (k > .003) { ctx.beginPath(); ctx.arc(0, 0, r * .84, -Math.PI / 2, e); ctx.strokeStyle = color; ctx.stroke(); ctx.beginPath(); ctx.arc(Math.cos(e) * r * .84, Math.sin(e) * r * .84, r * .05, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); }
  if (text !== '') { const s = 1 + .5 * clamp(kick); ctx.scale(s, s); let fs = r * 1.02; ctx.font = `${fs}px ${FONT.big}`; const m = ctx.measureText(text).width; if (m > r * 1.2) ctx.font = `${fs * r * 1.2 / m}px ${FONT.big}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = tint('#ffffff'); ctx.fillText(text, 0, r * .05); } ctx.restore();
}

// Big number that jumps when it changes. kick: 1 at the hit, falling to 0 (or pass since = seconds after the hit and it is worked out for you).
export function counter(ctx, text, x, y, { size = 300, color = C.yellow, kick = 0, since = null, stroke = C.ink, rays = true, seed = 1, a = 1, maxW = 940 } = {}) {
  if (a <= 0) return; const q = since === null ? 0 : since < 0 ? 0 : Math.exp(-since * 9), k = clamp(Math.max(kick, q)), e = 1 - k; text = String(text); ctx.save(); ctx.globalAlpha *= clamp(a); ctx.translate(x, y - size * .05 * k); ctx.font = `${size}px ${FONT.big}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; const m = ctx.measureText(text).width, fit = Math.min(1, maxW / m), hw = Math.max(m * fit, size * .7) / 2;
  if (rays && k > .1) { ctx.lineCap = 'round'; const r = rng(seed * 71 + 3); for (let i = 0; i < 16; i++) { const an = (i + .5 * r()) / 16 * TAU, d0 = 1.12 + .75 * e, d1 = d0 + .55 * k * (.6 + .6 * r()), cx = Math.cos(an) * (hw + size * .12), cy = Math.sin(an) * size * .56; ctx.beginPath(); ctx.moveTo(cx * d0, cy * d0); ctx.lineTo(cx * d1, cy * d1); ctx.strokeStyle = C.ink; ctx.lineWidth = size * .075 * k + 6; ctx.stroke(); ctx.strokeStyle = i % 2 ? '#ffffff' : color; ctx.lineWidth = size * .045 * k + 1; ctx.stroke(); } }
  const s = fit * (1 + .42 * k); ctx.rotate(-.05 * k); ctx.scale(s * (1 + .06 * k), s * (1 - .04 * k)); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = size * .14; ctx.shadowOffsetY = size * .05; ctx.strokeStyle = stroke; ctx.lineWidth = size * .19; ctx.strokeText(text, 0, 0); ctx.shadowColor = 'transparent'; ctx.fillStyle = tint(color, 1, .85 * k); ctx.fillText(text, 0, 0); ctx.restore();
}

// Two confetti cannons in the lower corners, then it flutters down. tau = seconds since the pop. Lasts about 4 s.
export function confetti(ctx, tau, { seed = 1, n = 170, colors = [C.yellow, C.green, C.blue, C.pink, C.orange, '#ffffff'], y = 1380, power = 1, size = 1 } = {}) {
  if (tau < 0 || tau > 4.2) return; const r = rng(seed * 131 + 7), D = 2.1; ctx.save(); for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1, sp = (1500 + 2300 * r()) * power, an = (.98 + .5 * (r() - .35)), d = r() * .12, w = (22 + 22 * r()) * size, h = w * (.45 + .5 * r()), vt = 260 + 260 * r(), f = 5 + 8 * r(), ph = r() * TAU, sway = 26 + 50 * r(), rot = (r() - .5) * 7, kind = r(), c = colors[Math.floor(r() * colors.length)], q = tau - d; if (q <= 0) continue; const e = (1 - Math.exp(-D * q)) / D, vx = Math.cos(an) * sp * -side, vy = -Math.sin(an) * sp, px = (side > 0 ? W + 20 : -20) + vx * e + Math.sin(q * 2.4 + ph) * sway * Math.min(1, q), py = y + vt * q + (vy - vt) * e; if (py > H + 40 || px < -60 || px > W + 60) continue; const fl = Math.cos(q * f + ph);
    ctx.save(); ctx.globalAlpha *= 1 - smooth(seg(q, 3.3, 4)); ctx.translate(px, py); ctx.rotate(rot * q + ph); ctx.scale(1, Math.abs(fl) * .92 + .08); ctx.fillStyle = tint(c, 1, fl > 0 ? 0 : -.32); if (kind < .22) { ctx.beginPath(); ctx.arc(0, 0, w * .42, 0, TAU); ctx.fill(); } else if (kind < .36) { ctx.beginPath(); ctx.moveTo(-w * 1.2, 0); ctx.quadraticCurveTo(-w * .5, -h * 1.4, 0, 0); ctx.quadraticCurveTo(w * .5, h * 1.4, w * 1.2, 0); ctx.lineWidth = w * .3; ctx.strokeStyle = ctx.fillStyle; ctx.stroke(); } else ctx.fillRect(-w / 2, -h / 2, w, h); ctx.restore(); } ctx.restore();
}

// Rubber stamp. k 0..1: comes at the lens, slams down at k = .5, settles. About 0.35 s for the whole move looks right.
export function stamp(ctx, text, x, y, k, { color = C.red, rot = -.14, size = 150, seed = 1, a = 1, border = true } = {}) {
  if (k <= 0 || a <= 0) return; const id = `stamp|${text}|${color}|${size}|${seed}|${border}`; let c = _t[id];
  if (!c) { const m = tmp('m', 8, 8).g; m.font = `${size}px ${FONT.big}`; const tw = m.measureText(text).width, w = Math.ceil(tw + size * 1.1), h = Math.ceil(size * 1.72), P = Math.ceil(size * .3); c = _t[id] = document.createElement('canvas'); c.width = w + P * 2; c.height = h + P * 2; const g = c.getContext('2d'), r = rng(seed * 47 + text.length); g.translate(P, P); g.strokeStyle = g.fillStyle = color;
    if (border) { g.lineWidth = size * .1; g.beginPath(); g.roundRect(size * .07, size * .07, w - size * .14, h - size * .14, size * .2); g.stroke(); g.lineWidth = size * .028; g.beginPath(); g.roundRect(size * .2, size * .2, w - size * .4, h - size * .4, size * .11); g.stroke(); } g.font = `${size}px ${FONT.big}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + size * .04);
    g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 26; i++) { const px = r() * w, py = r() * h, q = size * (.12 + .45 * r()), gr = g.createRadialGradient(px, py, 0, px, py, q); gr.addColorStop(0, `rgba(0,0,0,${.2 + .3 * r()})`); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(px - q, py - q, q * 2, q * 2); }
    for (let i = 0; i < w * h / 130; i++) { const px = r() * w, py = r() * h, q = size * (.004 + .017 * r() ** 3); g.fillStyle = `rgba(0,0,0,${.35 + .65 * r()})`; g.beginPath(); g.ellipse(px, py, q * (1 + r()), q, r() * 3, 0, TAU); g.fill(); } g.globalCompositeOperation = 'source-over'; g.fillStyle = color; for (let i = 0; i < 34; i++) { const an = r() * TAU, d = .5 + .1 * r(), q = size * (.006 + .02 * r() ** 2); g.beginPath(); g.arc(w / 2 + Math.cos(an) * w * d, h / 2 + Math.sin(an) * h * d * 1.06, q, 0, TAU); g.fill(); } }
  const dn = easeIn(seg(k, 0, .5), 2.2), up = seg(k, .5, 1), s = k < .5 ? lerp(2.7, .965, dn) : 1 - .035 * Math.exp(-6 * up) * Math.cos(up * 14); ctx.save(); ctx.globalAlpha *= clamp(a) * smooth(seg(k, 0, .22)) * (k < .5 ? .9 : 1); ctx.translate(x, y); ctx.rotate(rot + (1 - dn) * .22); ctx.scale(s, s); if (k < .5) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 50 * (1 - dn); ctx.shadowOffsetX = 60 * (1 - dn); ctx.shadowOffsetY = 90 * (1 - dn); }
  ctx.drawImage(c, -c.width / 2, -c.height / 2); ctx.restore();
}

// One rough pen stroke through pts, drawn on by k. Width swells and thins like a marker.
function ink(ctx, pts, k, width, color, outline, seed) {
  const n = pts.length - 1, m = clamp(k) * n; if (m <= 0) return; for (const [c, add] of outline ? [[C.ink, width * .75], [color, 0]] : [[color, 0]]) { ctx.strokeStyle = c; for (let i = 0; i < m; i++) { const f = Math.min(1, m - i), a = pts[i], b = pts[i + 1], q = i / n; ctx.lineWidth = Math.max(1, width * (.72 + .34 * Math.sin(q * Math.PI) + .1 * noise1(i * .35, seed))) + add; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(lerp(a[0], b[0], f), lerp(a[1], b[1], f)); ctx.stroke(); } }
}

// Hand-drawn curved arrow from (x1, y1) to (x2, y2). bend = how far it bows sideways (share of its length, + or -).
export function arrow(ctx, x1, y1, x2, y2, k, { color = C.yellow, width = 23, bend = .28, head = 1, outline = true, seed = 1, a = 1 } = {}) {
  if (k <= 0 || a <= 0) return; const L = Math.hypot(x2 - x1, y2 - y1) || 1, nx = -(y2 - y1) / L, ny = (x2 - x1) / L, mx = (x1 + x2) / 2 + nx * L * bend * 2, my = (y1 + y2) / 2 + ny * L * bend * 2, N = 36, P = []; for (let i = 0; i <= N; i++) { const u = i / N, v = 1 - u, w = Math.sin(u * Math.PI) * L * .012; P.push([v * v * x1 + 2 * u * v * mx + u * u * x2 + noise1(u * 5, seed) * w, v * v * y1 + 2 * u * v * my + u * u * y2 + noise1(u * 5, seed + 9) * w]); }
  const an = Math.atan2(P[N][1] - P[N - 4][1], P[N][0] - P[N - 4][0]), hl = Math.min(L * .32, width * 5.2) * head, side = s => { const Q = []; for (let i = 0; i <= 8; i++) { const u = i / 8, b = an + Math.PI + s * (.5 + .16 * u); Q.push([x2 + Math.cos(b) * hl * u, y2 + Math.sin(b) * hl * u]); } return Q; };
  ctx.save(); ctx.globalAlpha *= clamp(a); ctx.lineCap = ctx.lineJoin = 'round'; const k1 = easeOut(seg(k, 0, .68), 1.6), k2 = seg(k, .64, .84), k3 = seg(k, .8, 1); if (outline) for (const [q, v] of [[P, k1], [side(1), k2], [side(-1), k3]]) ink(ctx, q, v, width * 1.75, C.ink, false, seed); for (const [q, v] of [[P, k1], [side(1), k2], [side(-1), k3]]) ink(ctx, q, v, width, color, false, seed); ctx.restore();
}

// Marker underline, centred on x, w wide. Goes across, then flicks back below.
export function underline(ctx, x, y, w, k, { color = C.yellow, width = 20, outline = true, twice = true, seed = 1, a = 1 } = {}) {
  if (k <= 0 || a <= 0) return; const N = 30, A = [], B = []; for (let i = 0; i <= N; i++) { const u = i / N; A.push([x - w / 2 + w * u, y - Math.sin(u * Math.PI) * w * .018 + (0.5 - u) * w * .012 + noise1(u * 4, seed) * width * .2]); B.push([x + w / 2 - w * .74 * u, y + (0.5 - 1) * w * .012 + width * (.25 + 1.75 * u ** .8) + noise1(u * 4, seed + 5) * width * .2]); }
  ctx.save(); ctx.globalAlpha *= clamp(a); ctx.lineCap = ctx.lineJoin = 'round'; const k1 = easeOut(seg(k, 0, twice ? .62 : 1), 2), k2 = twice ? easeOut(seg(k, .6, 1), 2) : 0; if (outline) { ink(ctx, A, k1, width * 1.7, C.ink, false, seed); ink(ctx, B, k2, width * 1.35, C.ink, false, seed + 1); } ink(ctx, A, k1, width, color, false, seed); ink(ctx, B, k2, width * .68, color, false, seed + 1); ctx.restore();
}

// Darkens everything except a soft circle. a = how dark (0..1).
export function spotlight(ctx, x, y, r, a = .72, { soft = .22, color = '4,5,10' } = {}) { if (a <= 0) return; const g = ctx.createRadialGradient(x, y, Math.max(0, r * (1 - soft)), x, y, r * (1 + soft)); for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, `rgba(${color},${clamp(a) * smooth(i / 6)})`); ctx.save(); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore(); }

// Clip path for a diagonal split. k 0..1 = how much of the frame it covers from the left (angle 0 = upright line, PI / 2 = from the top).
//   const p = splitWipe(ctx, .5, .2); ctx.save(); ctx.clip(p); drawB(); ctx.restore(); ctx.stroke(p.edge);     p.edge is the dividing line
export function splitWipe(ctx, k, angle = .2) {
  const ca = Math.cos(angle), sa = Math.sin(angle), R = (W * Math.abs(ca) + H * Math.abs(sa)) / 2, d = lerp(-R, R, clamp(k)), L = 2400, cx = W / 2 + ca * d, cy = H / 2 + sa * d, P = [[cx - sa * L, cy + ca * L], [cx + sa * L, cy - ca * L]], p = new Path2D(); p.moveTo(...P[0]); p.lineTo(...P[1]); p.lineTo(P[1][0] - ca * 2 * L, P[1][1] - sa * 2 * L); p.lineTo(P[0][0] - ca * 2 * L, P[0][1] - sa * 2 * L); p.closePath(); const e = new Path2D(); e.moveTo(...P[0]); e.lineTo(...P[1]); p.edge = e; return p;
}

// Cinema bars closing from the top and bottom.
export function letterbox(ctx, k, { size = 150, color = '#000000' } = {}) { const h = size * smooth(k); if (h < .5) return; ctx.save(); ctx.fillStyle = color; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h); ctx.restore(); }

// Film grain, new pattern 24 times a second. a = .06 (clean) to .25 (rough).
export function grain(ctx, t, a = .12) {
  if (a <= 0) return; const c = once('grain', 320, 320, (g, w, h) => { const d = g.createImageData(w, h), r = rng(77); for (let i = 0; i < w * h; i++) { const v = 128 + (r() + r() + r() - 1.5) * 150; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, 0); });
  const r = rng(Math.floor(t * 24 + 1e-4) * 13 + 400), ox = r() * 320, oy = r() * 320; ctx.save(); ctx.globalAlpha *= clamp(a); ctx.globalCompositeOperation = 'overlay'; ctx.fillStyle = ctx.createPattern(c, 'repeat'); ctx.scale(1.6, 1.6); ctx.translate(-ox, -oy); ctx.fillRect(ox, oy, W / 1.6, H / 1.6); ctx.restore();
}

// Warm light spilling in from the edges, drifting slowly.
export function lightLeak(ctx, t, a = .5, { colors = ['255,122,36', '255,54,96', '255,206,92'], seed = 1 } = {}) {
  if (a <= 0) return; ctx.save(); ctx.globalCompositeOperation = 'screen'; const B = [[-.08, .2, 900, 0], [1.1, .55, 1000, 1], [.05, .95, 760, 2], [.98, .02, 620, 2]]; B.forEach(([bx, by, r, c], i) => { const x = (bx + noise1(t * .45 + i * 7, seed) * .16) * W, y = (by + noise1(t * .38 + i * 5, seed + 3) * .16) * H, q = r * (1 + .22 * noise1(t * .6 + i * 3, seed + 6)), v = clamp(a) * (.72 + .28 * noise1(t * .9 + i * 11, seed + 8)), g = ctx.createRadialGradient(x, y, 0, x, y, q); g.addColorStop(0, `rgba(${colors[c % colors.length]},${v})`); g.addColorStop(.45, `rgba(${colors[c % colors.length]},${v * .38})`); g.addColorStop(1, `rgba(${colors[c % colors.length]},0)`); ctx.fillStyle = g; ctx.fillRect(x - q, y - q, q * 2, q * 2); }); ctx.restore();
}

// ---------------------------------------------------------------------------------------------- redraw the picture

// Bends the 3D canvas as if seen through a curved screen. Always fills the frame. Call before any labels.
//   mode 'lens'  = clear curved plastic: middle swollen, straight lines bowed, a slight sway.   mode 'dizzy' = the same plus waves, roll and double vision.
//   k 0..1 = strength (0 = untouched). amp = wave size in units, freq = waves over the height, bend = curve of the screen. gl = null bends whatever is already drawn.
export function warp(ctx, gl, t, { amp = null, freq = 1.5, mode = 'dizzy', k = 1, bend = null, double = 1, speed = 1 } = {}) {
  k = clamp(k); if (k <= .002) return; const dz = mode === 'dizzy', S = ctx.canvas.width / W, w = ctx.canvas.width, h = ctx.canvas.height, A = tmp('wa', w, h), B = tmp('wb', w, h), D = tmp('wd', w, h), am = (amp ?? (dz ? 40 : 9)) * S * k, bd = (bend ?? (dz ? .2 : .26)) * k, q = t * speed, st = Math.max(2, Math.round(3 * S)); A.g.drawImage(gl || ctx.canvas, 0, 0, w, h);
  // columns: middle stretched taller and wider than the sides, each one also rides up and down on a slow wave
  const my = am * .75, m0 = 1 - 2.2 * my / h, cx = dz ? Math.sin(q * 1.3) * .22 * k : Math.sin(q * .8) * .06 * k, F = u => u * (1 - bd + bd * u * u); for (let x = 0; x < w; x += st) { const d = Math.min(st, w - x), u0 = x / w * 2 - 1, u1 = (x + d) / w * 2 - 1, um = (u0 + u1) / 2 - cx, s0 = (F(u0) * .5 + .5) * w, s1 = (F(u1) * .5 + .5) * w, hh = h * m0 * (1 - bd * .95 * Math.max(0, 1 - um * um)) , sy = (h - hh) / 2 + my * Math.sin(u0 * 2.1 + q * 2.3) * (hh < h - 2 * my ? 1 : .5); B.g.drawImage(A, s0, clamp(sy, 0, h - hh), Math.max(.5, s1 - s0), hh, x, 0, d, h); }
  if (!dz) { ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(B, 0, 0); ctx.restore(); return; }
  // rows: side to side waves, always from inside the picture
  const mx = am * 1.3, W0 = w - 2 * mx; for (let y = 0; y < h; y += st) { const d = Math.min(st, h - y), v = y / h * TAU * freq, o = mx * (.68 * Math.sin(v + q * 3.1) + .32 * Math.sin(v * 1.9 - q * 2.2)), n = W0 * (1 - .035 * k * (1 + Math.sin(v * .7 + q * 1.7))); D.g.drawImage(B, clamp((w - n) / 2 + o, 0, w - n), y, n, d, 0, y, w, d); }
  // slow roll with just enough zoom to hide the corners, then a second, see-through copy that drifts apart and back
  const ro = .075 * k * Math.sin(q * 1.55), z = Math.cos(ro) + Math.abs(Math.sin(ro)) * h / w + .004, dx = 38 * S * k * double * (.55 + .45 * Math.sin(q * 2.6)), al = ctx.globalAlpha; ctx.save(); ctx.setTransform(1, 0, 0, 1, w / 2, h / 2); ctx.rotate(ro); ctx.scale(z, z); ctx.drawImage(D, -w / 2, -h / 2); if (double > 0) { ctx.globalAlpha = al * .42 * k; const z2 = 1 + 2.2 * dx / w; ctx.scale(z2, z2); ctx.drawImage(D, -w / 2 + dx, -h / 2 + dx * .3); } ctx.restore();
}

// Tape rewind look over everything drawn so far: soft picture, colour fringes, rolling tracking bars, scan lines and a REW readout.
export function vhs(ctx, t, k = 1, { text = 'REW', code = true, x = 84, y = 250, fps = 30 } = {}) {
  k = clamp(k); if (k <= .002) return; const w = 432, h = 768, A = tmp('va', w, h), R = tmp('vr', w, h), G = tmp('vg', w, h), f = Math.floor(t * fps + 1e-4), r = rng(f * 17 + 9), sp = (4 + 3.5 * noise1(t * 7, 4)) * k; A.g.drawImage(ctx.canvas, 0, 0, w, h);
  for (const [c, col] of [[R, '#ff2020'], [G, '#00e0ff']]) { c.g.globalCompositeOperation = 'copy'; c.g.drawImage(A, 0, 0); c.g.globalCompositeOperation = 'multiply'; c.g.fillStyle = col; c.g.fillRect(0, 0, w, h); } A.g.save(); A.g.globalCompositeOperation = 'copy'; A.g.drawImage(R, -sp, 0); A.g.globalCompositeOperation = 'lighter'; A.g.drawImage(G, sp, .6); A.g.restore();
  // three tracking bars climbing the frame while the tape runs back
  const bars = [0, 1, 2].map(i => { const v = ((i * .37 + .12 - t * (.55 + .16 * i)) % 1 + 1) % 1; return [v * (H + 400) - 200, 70 + 46 * i]; }), n = 96, bh = H / n; ctx.save(); const al = ctx.globalAlpha; for (let i = 0; i < n; i++) { const yy = i * bh; let o = noise1(yy * .012 + t * 21, 3) * 7 * k; for (const [by, hh] of bars) { const e = Math.max(0, 1 - Math.abs(yy + bh / 2 - by) / hh); o += e * e * (150 + 60 * noise1(t * 14 + i * .6, 6)) * k; } ctx.globalAlpha = al * smooth(k * 1.6); const sy = i / n * h; ctx.drawImage(A, 0, sy, w, h / n, o, yy, W, bh + .6); if (Math.abs(o) > .5) ctx.drawImage(A, 0, sy, w, h / n, o - Math.sign(o) * W, yy, W, bh + .6); }
  ctx.globalAlpha = al; for (const [by, hh] of bars) for (let i = 0; i < 46; i++) { const yy = by + (r() + r() - 1) * hh * .8, ww = 30 + 330 * r() * r(); ctx.fillStyle = `rgba(255,255,255,${(.25 + .6 * r()) * k})`; ctx.fillRect(r() * (W + 200) - 100, yy, ww, 2 + 5 * r()); } for (let i = 0; i < 22 * k; i++) { ctx.fillStyle = `rgba(255,255,255,${.35 * r()})`; ctx.fillRect(r() * W, r() * H, 20 + 90 * r(), 3); }
  const line = once('scan', 4, 6, g => { g.fillStyle = 'rgba(0,0,0,.42)'; g.fillRect(0, 0, 4, 2); }); ctx.globalAlpha = al * k; ctx.fillStyle = ctx.createPattern(line, 'repeat'); ctx.fillRect(0, 0, W, H); ctx.fillStyle = 'rgba(38,70,190,.1)'; ctx.fillRect(0, 0, W, H);
  if (text) { const j = noise1(t * 12, 8) * 3, put = (dx, col) => { ctx.fillStyle = col; const s = 40; for (const q of [0, 1]) { ctx.beginPath(); ctx.moveTo(x + dx + q * s * 1.25, y); ctx.lineTo(x + dx + s * 1.25 + q * s * 1.25, y - s); ctx.lineTo(x + dx + s * 1.25 + q * s * 1.25, y + s); ctx.closePath(); ctx.fill(); } ctx.fillText(text, x + dx + s * 3.05, y + 6); if (code) { const v = Math.max(0, 5400 - Math.floor(t * 113)), z = q => String(q).padStart(2, '0'); ctx.save(); ctx.font = `62px ${FONT.cap}`; ctx.fillText(`${z(Math.floor(v / 3600))}:${z(Math.floor(v / 60) % 60)}:${z(v % 60)}`, x + dx + 2, y + 104); ctx.restore(); } }; ctx.font = `104px ${FONT.cap}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.globalAlpha = al * k; put(j + 5, 'rgba(0,0,0,.55)'); ctx.globalCompositeOperation = 'lighter'; put(j - 5, '#ff1f3d'); put(j + 5, '#0fd0ff'); ctx.globalCompositeOperation = 'source-over'; put(j, '#ffffff'); } ctx.restore();
}
