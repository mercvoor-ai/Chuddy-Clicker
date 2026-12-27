// Post chain of the film host: HDR picture in, finished picture on the canvas. Owner: head-eng. Films steer it with look(t), see BRIEF section 10.
// hdr target -> bright pass (1/4) -> light shafts (1/4) -> blur pyramid (1/8 .. 1/64) -> final pass: sharpen, bloom, shafts, exposure, filmic curve, grade, vignette, grain
import * as T from 'three';
import { rng } from './ui.js';
const OFF = { contrast: 1, saturation: 1, temp: 0, tint: 0, lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], shadows: '#808080', highlights: '#808080', split: 0, vignette: 0, grain: 0 };
let GRADES = {}; try { GRADES = (await import('./grades.js')).GRADES; } catch (e) { console.log('grades.js is broken, using a neutral grade: ' + e.message); }

// look(t) -> plain numbers. Shared by the 3D and the 2D path.
export function resolveLook(L, flat = false) {
  L = L || {}; const g = typeof L.grade === 'string' ? { preset: L.grade } : L.grade || {}, p = { ...OFF, ...(GRADES[g.preset || 'clean'] || GRADES.clean), ...g }, one = v => v === undefined || Number.isNaN(v) ? undefined : v;
  return { ...p, bloom: one(L.bloom) ?? p.bloom ?? .35, threshold: one(L.threshold) ?? (flat ? .72 : p.threshold ?? 1), exposure: (one(L.exposure) ?? 1) * (p.exposure ?? 1), vignette: one(L.vignette) ?? p.vignette, grain: one(L.grain) ?? p.grain, rays: L.rays && (L.rays.strength ?? .6) > .004 ? { x: 540, y: 300, strength: .6, color: '#fff0d0', length: .9, ...L.rays } : null };
}
const hex = h => { const n = parseInt(String(h).slice(1), 16); return String(h).length === 4 ? [(n >> 8 & 15) / 15, (n >> 4 & 15) / 15, (n & 15) / 15] : [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const LUM = [.2126, .7152, .0722], lum = c => c[0] * LUM[0] + c[1] * LUM[1] + c[2] * LUM[2];
export const chroma = h => { const c = Array.isArray(h) ? h : hex(h), y = lum(c); return c.map(v => v - y); };      // the tint without its brightness
export const balance = (temp, tint) => { const c = [1 + .2 * temp + .06 * tint, 1 - .1 * tint, 1 - .2 * temp + .06 * tint], y = lum(c); return c.map(v => v / y); };

const V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }', OK = 'vec3 ok(vec3 c){ return vec3(c.r >= 0. ? min(c.r, 64.) : 0., c.g >= 0. ? min(c.g, 64.) : 0., c.b >= 0. ? min(c.b, 64.) : 0.); }\n';
const BRIGHT = OK + `uniform sampler2D t; uniform vec2 px; uniform float thr, expo; varying vec2 vUv; vec3 s = vec3(0.); float w = 0., y = 0.;
  void tap(vec2 o){ vec3 c = ok(texture2D(t, vUv + px * o).rgb) * expo; float l = max(c.r, max(c.g, c.b)), k = 1. / (1. + .2 * l), q = clamp(l - thr, 0., 1.), g = max(q * q * .5, l - thr - .5) / max(l, 1e-4); y += l * .25; s += c * g * k; w += k; }
  void main(){ tap(vec2(-1., -1.)); tap(vec2(1., -1.)); tap(vec2(-1., 1.)); tap(vec2(1., 1.)); gl_FragColor = vec4(s / w, y); }`;
const DOWN = 'uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main(){ vec3 s = texture2D(t, vUv).rgb * 4.; for (int i = 0; i < 4; i++) s += texture2D(t, vUv + px * vec2(i == 0 || i == 2 ? -1. : 1., i < 2 ? -1. : 1.)).rgb; gl_FragColor = vec4(s / 8., 1.); }';
const UP = 'uniform sampler2D t; uniform vec2 px; uniform float a; varying vec2 vUv; void main(){ vec3 s = vec3(0.); s += texture2D(t, vUv + px * vec2(-1., 0.)).rgb + texture2D(t, vUv + px * vec2(1., 0.)).rgb + texture2D(t, vUv + px * vec2(0., -1.)).rgb + texture2D(t, vUv + px * vec2(0., 1.)).rgb; s += 2. * (texture2D(t, vUv + px * vec2(-.5, -.5)).rgb + texture2D(t, vUv + px * vec2(.5, -.5)).rgb + texture2D(t, vUv + px * vec2(-.5, .5)).rgb + texture2D(t, vUv + px * vec2(.5, .5)).rgb); gl_FragColor = vec4(s / 12., a); }';
const RAYS = `uniform sampler2D t; uniform vec2 sun; uniform float asp, len; varying vec2 vUv;
  void main(){ const float N = 28.; vec2 d = (sun - vUv) * len / N, p = vUv + d * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); vec3 s = vec3(0.); float w = 1.;
    for (int i = 0; i < 28; i++) { vec4 c = texture2D(t, p); vec2 q = (p - sun) * vec2(1., asp); float m = exp(-dot(q, q) * 9.) * step(0., min(min(p.x, 1. - p.x), min(p.y, 1. - p.y))); s += (min(c.rgb, 4.) * .7 + smoothstep(.35, 1., c.a)) * m * w; w *= .97; p += d; }
    gl_FragColor = vec4(s / N, 1.); }`;
const FINAL = OK + `uniform sampler2D tH, tB, tR, tN; uniform vec2 px, bx, nOff, nScl; uniform float expo, kB, kR, neutral, hue, vig, asp, grain, con, sat, spl, shp; uniform vec3 wb, lift, igam, gain, shC, hiC, rC; varying vec2 vUv;
  float mx(vec3 c){ return max(c.r, max(c.g, c.b)); }
  vec3 sq(vec2 o){ vec3 c = ok(texture2D(tH, vUv + px * o).rgb); return c / (1. + mx(c)); }                                            // squeezed to 0..1 so that sharpening cannot ring around lamps
  vec3 fit(vec3 x){ return (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .432951) + .238081); }
  vec3 film(vec3 c){ c /= .6; const mat3 I = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777), O = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
    vec3 a = clamp(O * fit(I * c), 0., 1.); float m = max(mx(c), 1e-4); return mix(a, c * (clamp(fit(vec3(m)).x, 0., 1.) / m), hue); }     // fitted ACES, mixed with a version that keeps hue and saturation
  vec3 neut(vec3 c){ float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o; float p = mx(c); if (p < .76) return max(c, 0.); float n = 1. - .0576 / (p - .52); c *= n / p; return mix(max(c, 0.), vec3(n), 1. - 1. / (.15 * (p - n) + 1.)); }
  void main(){ vec3 c = sq(vec2(0.));
    #ifdef SHARP
      vec3 a = sq(vec2(1., 0.)), b = sq(vec2(-1., 0.)), d = sq(vec2(0., 1.)), e = sq(vec2(0., -1.)), lo = min(c, min(min(a, b), min(d, e))), hi = max(c, max(max(a, b), max(d, e))); c = clamp(c + (c - (a + b + d + e) * .25) * shp, lo, hi);
    #endif
    c /= max(1. - mx(c), .015); c *= expo;
    #ifdef BLOOM
      c += (texture2D(tB, vUv + bx * vec2(-.5, -.25)).rgb + texture2D(tB, vUv + bx * vec2(.25, -.5)).rgb + texture2D(tB, vUv + bx * vec2(.5, .25)).rgb + texture2D(tB, vUv + bx * vec2(-.25, .5)).rgb) * kB;
    #endif
    #ifdef SHAFTS
      c += (texture2D(tR, vUv + bx * vec2(-.5, -.25)).rgb + texture2D(tR, vUv + bx * vec2(.25, -.5)).rgb + texture2D(tR, vUv + bx * vec2(.5, .25)).rgb + texture2D(tR, vUv + bx * vec2(-.25, .5)).rgb) * kR * rC;
    #endif
    vec2 q = (vUv - .5) * vec2(1., asp); c *= wb * (1. - vig * smoothstep(.12, 1.02, dot(q, q)));
    c = neutral > .5 ? neut(c) : film(c); c = clamp(mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(.4166667)) - .055, step(.0031308, c)), 0., 1.);
    c = pow(clamp(c * gain + lift * (1. - c), 0., 1.), igam); c = con >= 1. ? mix(c, c * c * (3. - 2. * c), (con - 1.) * 2.) : (c - .5) * con + .5;
    float y = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(y), c, sat); c += spl * (shC * (1. - y) * (1. - y) * smoothstep(0., .16, y + .03) + hiC * y * y * (1.6 - y));
    c += (texture2D(tN, gl_FragCoord.xy * nScl + nOff).r - .5) * grain * (1.25 - y);
    gl_FragColor = vec4(c, 1.); }`;

// R = the film's renderer, W x H = size of the 3D picture. Wraps the renderer so that films keep drawing "to the canvas" while they really draw into the HDR target.
export function createPost(R, W, H, { samples = 4, sharpen = .2 } = {}) {
  const gl = R.getContext(), raw = {}; for (const k of ['setRenderTarget', 'setViewport', 'setScissor', 'setScissorTest']) raw[k] = R[k].bind(R);
  const rt = (w, h, o) => new T.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, generateMipmaps: false, stencilBuffer: false, depthBuffer: false, ...o });
  const hdr = rt(W, H, { depthBuffer: true, samples, resolveDepthBuffer: false }), B = [4, 8, 16, 32, 64].map(k => rt(W / k, H / k)); let acc = null, ray = null;
  // null means "the picture", never the canvas; the three view calls also reach the bound target, because three takes them from there
  R.setRenderTarget = (t, f, m) => raw.setRenderTarget(t || hdr, f, m); const bound = () => R.getRenderTarget(), put = (v, a) => a[0].isVector4 ? v.copy(a[0]) : v.set(...a);
  R.setViewport = (...a) => { raw.setViewport(...a); const t = bound(); if (t) put(t.viewport, a); }; R.setScissor = (...a) => { raw.setScissor(...a); const t = bound(); if (t) put(t.scissor, a); }; R.setScissorTest = b => { raw.setScissorTest(b); const t = bound(); if (t) t.scissorTest = b; };
  // three resolves the MSAA picture after every render() call; once per picture is enough
  let hold = false; if (samples) { const blit = gl.blitFramebuffer.bind(gl); gl.blitFramebuffer = (...a) => { if (!(hold && bound() === hdr)) blit(...a); }; }
  // older film shaders: toneMapping() does not exist in a target, and shaders that write screen colours directly need them in linear light
  const post = { legacy: false, hdr }, src = gl.shaderSource.bind(gl); gl.shaderSource = (sh, s) => { if (/\btoneMapping\s*\(/.test(s) && !/vec3 toneMapping\s*\(/.test(s)) s = s.replace(/(#define SHADER_NAME[^\n]*\n)/, '$1vec3 toneMapping(vec3 c){ return c; }\n');
    if (post.legacy && /gl_FragColor/.test(s) && /#define SHADER_TYPE ShaderMaterial/.test(s) && /#define SHADER_NAME *\n/.test(s) && !/VSM_SAMPLES/.test(s) && s.split('linearToOutputTexel').length < 3) s = s.replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void film_main()') + '\nvoid main(){ film_main(); gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.), vec3(2.2)); }'; src(sh, s); };

  const tri = new T.BufferGeometry(); tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); tri.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new T.Mesh(tri), qs = new T.Scene(), empty = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
  const u = v => ({ value: v }), v2 = () => u(new T.Vector2()), v3 = () => u(new T.Vector3()), mat = (name, fragmentShader, uniforms, o = {}) => new T.ShaderMaterial({ name: 'post-' + name, vertexShader: V, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...o });
  const mBright = mat('bright', BRIGHT, { t: u(null), px: u(new T.Vector2(1 / W, 1 / H)), thr: u(1), expo: u(1) }), mDown = mat('down', DOWN, { t: u(null), px: v2() }), mUp = mat('up', UP, { t: u(null), px: v2(), a: u(1) }, { transparent: true, blending: T.AdditiveBlending }), mRays = mat('rays', RAYS, { t: u(null), sun: v2(), asp: u(H / W), len: u(.9) }), mAdd = mat('mix', 'uniform sampler2D t; uniform float a; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(t, vUv).rgb, a); }', { t: u(null), a: u(1) }, { transparent: true });
  const N = 256, noise = new Uint8Array(N * N), rn = rng(77); { const a = new Float32Array(N * N).map(() => Math.sqrt(-2 * Math.log(1 - rn() * .9999)) * Math.cos(6.2831853 * rn())); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const g = (i, j) => a[((y + j) & 255) * N + ((x + i) & 255)]; noise[y * N + x] = Math.max(0, Math.min(255, 128 + 46 * (g(0, 0) + .35 * (g(1, 0) + g(-1, 0) + g(0, 1) + g(0, -1))))); } }
  const tN = new T.DataTexture(noise, N, N, T.RedFormat, T.UnsignedByteType); tN.wrapS = tN.wrapT = T.RepeatWrapping; tN.minFilter = tN.magFilter = T.LinearFilter; tN.unpackAlignment = 1; tN.needsUpdate = true;
  const F = { tH: u(null), tB: u(B[0].texture), tR: u(null), tN: u(tN), px: u(new T.Vector2(1 / W, 1 / H)), bx: u(new T.Vector2(1 / B[0].width, 1 / B[0].height)), nOff: v2(), nScl: u(new T.Vector2(1 / N, 1 / N)), expo: u(1), kB: u(0), kR: u(0), neutral: u(0), hue: u(.4), vig: u(0), asp: u(H / W), grain: u(0), con: u(1), sat: u(1), spl: u(0), shp: u(sharpen), wb: v3(), lift: v3(), igam: v3(), gain: v3(), shC: v3(), hiC: v3(), rC: v3() }, finals = {};
  const final = (bloom, shafts) => finals[+bloom + 2 * +shafts] ||= mat('final' + (+bloom + 2 * +shafts), FINAL, F, { defines: { ...(sharpen > 0 && { SHARP: 1 }), ...(bloom && { BLOOM: 1 }), ...(shafts && { SHAFTS: 1 }) } });
  const draw = (m, target) => { quad.material = m; if (target) { target.viewport.set(0, 0, target.width, target.height); target.scissorTest = false; } raw.setRenderTarget(target); if (!target) { raw.setScissorTest(false); raw.setViewport(0, 0, W, H); } R.render(qs, qc); };
  const quiet = f => { const auto = R.autoClear, vp = hdr.viewport.clone(), st = hdr.scissorTest; R.autoClear = false; f(); R.autoClear = auto; hdr.viewport.copy(vp); hdr.scissorTest = st; raw.setRenderTarget(hdr); };
  const resolve = () => { if (!samples) return; hold = false; hdr.viewport.set(0, 0, W, H); hdr.scissorTest = false; raw.setRenderTarget(hdr); R.render(empty, qc); };

  // clean slate for one picture
  post.begin = () => { hdr.viewport.set(0, 0, W, H); hdr.scissor.set(0, 0, W, H); hdr.scissorTest = false; raw.setRenderTarget(null); raw.setViewport(0, 0, W, H); raw.setScissor(0, 0, W, H); raw.setScissorTest(false); raw.setRenderTarget(hdr); R.clear(true, true, false); hold = true; };
  // motion blur: mean of the sub-frames, in linear light
  post.accumulate = k => quiet(() => { resolve(); acc ||= rt(W, H); mAdd.uniforms.t.value = hdr.texture; mAdd.uniforms.a.value = 1 / (k + 1); draw(mAdd, acc); });
  // run the chain and put the result on the canvas. L = resolveLook(...), frame = frame number (moves the grain), blurred = take the accumulated picture
  post.finish = (L, frame, blurred = false) => quiet(() => {
    if (!blurred) resolve(); const S = (blurred ? acc : hdr).texture, ex = L.exposure * R.toneMappingExposure, bloom = L.bloom > .004, rays = L.rays, step = (m, s, d, a) => { m.uniforms.t.value = s.texture; m.uniforms.px.value.set(1 / s.width, 1 / s.height); if (a !== undefined) m.uniforms.a.value = a; draw(m, d); };
    if (bloom || rays) { mBright.uniforms.t.value = S; mBright.uniforms.thr.value = L.threshold; mBright.uniforms.expo.value = ex; draw(mBright, B[0]); }
    if (rays) { ray ||= rt(W / 4, H / 4); mRays.uniforms.t.value = B[0].texture; mRays.uniforms.sun.value.set(rays.x / 1080, 1 - rays.y / 1920); mRays.uniforms.len.value = rays.length; draw(mRays, ray); F.tR.value = ray.texture; const c = new T.Color(rays.color); F.rC.value.set(c.r, c.g, c.b); F.kR.value = rays.strength * .25 * 2.6; }
    if (bloom) { for (let i = 1; i < B.length; i++) step(mDown, B[i - 1], B[i]); for (let i = B.length - 1; i > 0; i--) step(mUp, B[i], B[i - 1], .85); F.kB.value = L.bloom * .25 * .3; }
    const f = F; f.tH.value = S; f.expo.value = ex; f.neutral.value = R.toneMapping === T.NeutralToneMapping ? 1 : 0; f.vig.value = L.vignette; f.grain.value = L.grain; f.con.value = L.contrast; f.sat.value = L.saturation; f.spl.value = L.split; f.wb.value.set(...balance(L.temp, L.tint)); f.lift.value.set(...L.lift); f.gain.value.set(...L.gain); f.igam.value.set(1 / L.gamma[0], 1 / L.gamma[1], 1 / L.gamma[2]); f.shC.value.set(...chroma(L.shadows)); f.hiC.value.set(...chroma(L.highlights)); f.nOff.value.set((frame * 97 % 256) / 256 + .37, (frame * 57 % 251) / 256 + .11);
    draw(final(bloom, !!rays), null); });
  raw.setRenderTarget(hdr); return post;
}
