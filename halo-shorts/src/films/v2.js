// v2 "The bar he can't see": myth-buster. Golden sunset, close-ups, on-board views.
// LEFT EYE = blue, RIGHT EYE = red, both together = white.
// The eye views are real renders from DIM.eyeL and DIM.eyeR (63 mm apart, both looking parallel far down the track).
// All pictures are drawn into render targets first and put together by a full-screen quad, so views can slide, blend and blur.
import { makeCar, DIM, loft, MAT } from '../kit/car.js';
import { makeTrack } from '../kit/world.js';
import { makeFinger } from '../kit/props.js';
import { pbr, skyEnv } from '../kit/textures.js';
import { makeMirrorFloor, makeDust } from '../kit/optics.js';
import { recFrame } from '../kit/fx2d.js';
import { clamp, lerp, seg, smooth, easeIn, easeOut, easeInOut, back, bump, noise1, rng, label, pill, vignette, flash, at, C, FONT } from '../kit/ui.js';

const BLUE = '#4aa8ff', RED = '#ff4b3e', WHITE = '#ffffff', FULL = [0, 0, 1080, 1920];

// Golden hour sky, all round. Straight down the track (+z) is u = .75; the low sun hangs a little to the driver's left. The lower half is only seen in reflections.
const SUN = { az: 0, el: 7.6, u: .75 };                                             // dead ahead: hidden by the bar for one lens, in the gap between the two bars for two eyes
function golden(T) {
  const w = 2048, h = 1024, cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), Y = e => h * (.5 - e / 180), grad = (stops, x0, x1, a) => { const q = g.createLinearGradient(0, Y(90), 0, Y(0)); for (const [e, col] of stops) q.addColorStop(1 - e / 90, col); g.globalAlpha = a; g.fillStyle = q; g.fillRect(x0, 0, x1 - x0, h / 2 + 1); g.globalAlpha = 1; };
  grad([[90, '#141c52'], [48, '#2f3a86'], [30, '#6a55a0'], [18, '#c06a93'], [9, '#f08a6c'], [3, '#ffb067'], [0, '#ffc77d']], 0, w, 1);
  const sx = w * SUN.u, sy = Y(SUN.el), glow = (r, a, col) => { for (const dx of [-w, 0, w]) { const q = g.createRadialGradient(sx + dx, sy, 0, sx + dx, sy, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(.45, `rgba(${col},${a * .38})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(sx + dx - r, sy - r, 2 * r, 2 * r); } };
  g.save(); g.translate(0, sy * .45); g.scale(1, .55); glow(620, .7, '255,166,66'); g.restore(); glow(330, .55, '255,186,84'); glow(150, .45, '255,206,120');
  const r = rng(21); for (let i = 0; i < 46; i++) { const cx = r() * w, e = 7 + 26 * r() ** 1.4, cy = Y(e), len = 90 + 260 * r(), th = 5 + 11 * r(), near = 1 - Math.min(1, Math.abs(cx - sx) / 700); for (let k = 0; k < 26; k++) { const x = cx + (r() - .5) * len, y = cy + (r() - .5) * th * 1.6, q = th * (1 + 2.2 * r()), b = g.createRadialGradient(x, y, 0, x, y, q); const top = `255,${190 + 40 * near | 0},${150 + 50 * near | 0}`; b.addColorStop(0, `rgba(${k % 3 ? top : '150,84,130'},${.16 + .1 * near})`); b.addColorStop(1, 'rgba(255,190,150,0)'); g.fillStyle = b; g.save(); g.translate(x, y); g.scale(3.2, 1); g.translate(-x, -y); g.fillRect(x - q, y - q, 2 * q, 2 * q); g.restore(); } }
  const gr = g.createLinearGradient(0, h / 2, 0, h); gr.addColorStop(0, '#c98d62'); gr.addColorStop(.05, '#7d5a55'); gr.addColorStop(.3, '#4a3b46'); gr.addColorStop(1, '#2a2430'); g.fillStyle = gr; g.fillRect(0, h / 2, w, h / 2); g.fillStyle = 'rgba(40,28,44,.85)'; for (const u of [.12, .38, .62, .88]) g.fillRect(w * u - 90, h * .475, 180, h * .028);
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.mapping = T.EquirectangularReflectionMapping; t.anisotropy = 8; return t;
}

// Close-up helmet: one shell with a chin bar, a gold mirror visor in a rubber seal, a sun strip and vents. Same centre and size as the kit's.
// P(az, el, out) is a point on it: az from straight ahead towards the driver's left, el up, out = metres above the surface.
function heroHelmet(T) {
  const g = new T.Group(), c = DIM.helmet, rad = (az, el) => { const ce = Math.cos(el), f = Math.max(0, Math.cos(az)), x = ce * Math.sin(az) / .126, y = Math.sin(el) / .142, z = ce * Math.cos(az) / (az * az < 2.4 ? .149 : .154); return 1 / Math.sqrt(x * x + y * y + z * z) + .024 * f ** 2.4 * Math.exp(-(((el + .64) / .3) ** 2)) - .004 * Math.exp(-(((el + .98) / .2) ** 2)); };
  const P = (az, el, o = 0) => { const r = rad(az, el) + o; return [c.x + r * Math.cos(el) * Math.sin(az), c.y + r * Math.sin(el), c.z + r * Math.cos(el) * Math.cos(az)]; };
  const patch = (a0, a1, bot, top, o, nu = 64, nv = 20) => { const pos = [], uv = [], idx = []; for (let i = 0; i <= nu; i++) { const a = lerp(a0, a1, i / nu), b = bot(a), t = top(a); for (let j = 0; j <= nv; j++) { pos.push(...P(a, lerp(b, t, j / nv), o)); uv.push(i / nu, j / nv); } } for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = i * (nv + 1) + j, r = q + nv + 1; idx.push(q, r, q + 1, r, r + 1, q + 1); } const G = new T.BufferGeometry(); G.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); G.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); G.setIndex(idx); G.computeVertexNormals(); return G; };
  const add = (G, m, cast = true) => { const o = new T.Mesh(G, m); o.castShadow = cast; o.receiveShadow = true; g.add(o); return o; };
  const shell = new T.MeshPhysicalMaterial({ color: '#ffffff', roughness: .3, metalness: .05, clearcoat: 1, clearcoatRoughness: .06 }); shell.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; float cu(float d){ float w = fwidth(d) + 1e-5; return smoothstep(-w, w, d); }').replace('#include <color_fragment>', `#include <color_fragment>
      vec3 o = vO - vec3(0., ${c.y}, ${c.z}); float el = atan(o.y, length(o.xz)), az = abs(atan(o.x, o.z)); vec3 col = vec3(.93, .92, .89), teal = vec3(.0, .19, .21), gold = vec3(1., .5, .06);
      float cap = el - .80 - .18 * cos(az * 2.) + .12 * smoothstep(1., 2.4, az), back = az - 1.62 + (el + .1) * .55; float d = max(cap, back); col = mix(col, gold, cu(d + .05)); col = mix(col, teal, cu(d)); float str = .10 - abs(abs(o.x) - .0) / .125; col = mix(col, gold, cu(str + .03) * cu(el - .5) ); col = mix(col, vec3(.93, .92, .89), cu(str) * cu(el - .5)); float jaw = -.80 - el; col = mix(col, teal, cu(jaw)); diffuseColor.rgb *= col;`); };
  add(patch(-Math.PI, Math.PI, () => -.98, () => Math.PI / 2 - .001, 0, 120, 60), shell);
  const mid = .075, A = 1.27, hh = (a, h, w) => h * Math.max(0, 1 - Math.abs(a / w) ** 5) ** .42, rubber = new T.MeshStandardMaterial({ color: '#0c0d11', roughness: .55, metalness: .1 });
  add(patch(-A - .06, A + .06, a => mid - hh(a, .335, A + .06), a => mid + hh(a, .335, A + .06), .0016, 90, 12), rubber, false);
  const vis = new T.MeshStandardMaterial({ color: '#ffb545', metalness: 1, roughness: .07, envMapIntensity: 1.25 }), run = { value: 0 }, sunAt = { value: new T.Vector2(.62, .17) }; vis.onBeforeCompile = s => { s.uniforms.run = run; s.uniforms.sunAt = sunAt; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO; uniform float run; uniform vec2 sunAt;').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.;').replace('#include <opaque_fragment>', `vec3 o = vO - vec3(0., ${c.y}, ${c.z}); float el = atan(o.y, length(o.xz)), az = atan(o.x, o.z), q = abs(az);
      float hor = .085 - .05 * q * q; float road = 1. - smoothstep(-.012, .012, el - hor); outgoingLight = mix(outgoingLight, outgoingLight * vec3(.34, .25, .24) + vec3(.012, .008, .012), road * .85);
      float u = pow(q, .62) * 9. - run, st = smoothstep(.55, .62, fract(u)) * smoothstep(1., .93, fract(u)) * smoothstep(.12, .3, q); float band = smoothstep(-.004, .004, el - hor) * (1. - smoothstep(.0, .012, el - hor - .035 - .11 * q)); outgoingLight = mix(outgoingLight, outgoingLight * vec3(.35, .26, .30), band * (.35 + .55 * st)); float edge = smoothstep(-.003, .003, el - hor + .10 * q) * (1. - smoothstep(.003, .009, el - hor + .10 * q)); outgoingLight += vec3(1., .75, .45) * edge * .35 * smoothstep(.1, .3, q);
      float sd = length(vec2((az - sunAt.x) * .9, el - sunAt.y)); outgoingLight += vec3(1., .80, .50) * (5. * exp(-pow(sd / .034, 2.)) + .55 * exp(-sd / .075));
      #include <opaque_fragment>`); }; const visor = add(patch(-A, A, a => mid - hh(a, .292, A), a => mid + hh(a, .292, A), .0042, 110, 30), vis, false);
  add(patch(-A * .93, A * .93, a => mid + hh(a, .292, A) - .085 * (1 - Math.abs(a / A) ** 6), a => mid + hh(a, .292, A), .0052, 90, 6), new T.MeshStandardMaterial({ color: '#0b0c10', roughness: .3, metalness: .3 }), false);
  for (const [a0, a1, e0, e1] of [[-.16, .16, -.70, -.60], [.26, .52, -.66, -.55], [-.52, -.26, -.66, -.55]]) add(patch(a0, a1, () => e0, () => e1, .0008, 12, 4), rubber, false);
  for (const s of [1, -1]) { const o = add(new T.CylinderGeometry(.0125, .0135, .006, 28), new T.MeshStandardMaterial({ color: '#d9a441', metalness: .9, roughness: .25 }), false), p = P(s * 1.40, mid, .002); o.position.set(...p); o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(p[0] - c.x, 0, p[2] - c.z).normalize()); }
  add(loft([{ z: .17, y: .585, w: .17, h: .05 }, { z: .02, y: .60, w: .215, h: .075 }, { z: -.16, y: .60, w: .2, h: .07 }], { seg: 28, steps: 12 }), new T.MeshStandardMaterial({ color: '#17324a', roughness: .85 }));
  add(new T.CylinderGeometry(.085, .1, .07, 30), new T.MeshStandardMaterial({ color: '#15171d', roughness: .9 })).position.set(0, .645, .0);
  g.userData = { P, run, sunAt, visor }; return g;
}

export default async function ({ T, W, H, words, duration, getRenderer }) {
  const R = getRenderer(), V = (x, y, z) => new T.Vector3(x, y, z), K = W / 1080;
  const w = (s, n = 0) => at(words, s, n);
  // ------------------------------------------------------------------ cuts and cues, all taken from the voice
  const c = { isnt: w("isn't"), orbit: w("it's") - .06, notice: w('and', 0) - .05, left: w('his', 2) - .05, leftW: w('left'), right: w('his', 3) - .02, rightW: w('right', 1), brain: w('his', 4) - .06, merges: w('merges'), two: w('two'), fades: w('fades'), ghost: w('ghost'), tv: w('the', 3) - .05, leftP: w('past', 0) - .12, rightP: w('past', 1) - .12, one: w('one', 1), so: w('so') - .03, he: w('he', 1), try: w('try') - .06, hold: w('hold'), finger: w('finger'), close: w('close'), look: w('look'), past: w('past', 2), end: duration };

  // ------------------------------------------------------------------ world
  const scene = new T.Scene(), skyTex = golden(T); R.shadowMap.autoUpdate = false; scene.background = skyTex;
  const softEnv = new T.PMREMGenerator(R).fromEquirectangular(skyTex).texture; scene.environment = skyEnv(R, 'sunset', { dir: [5.5, 5.2, 7] }); scene.environmentIntensity = .8; scene.backgroundIntensity = 1.12; scene.fog = new T.Fog('#e9a06f', 60, 330);
  const sun = new T.DirectionalLight('#ffd7a0', 3.5), hemi = new T.HemisphereLight('#a7a5e6', '#6d5348', .95), rim = new T.DirectionalLight('#8f9dff', .9); sun.position.set(5.5, 5.2, 7); rim.position.set(-6, 5, -7); scene.add(sun, sun.target, hemi, rim);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -3.4, right: 3.4, top: 3.4, bottom: -3.4, near: .5, far: 30 }); sun.shadow.bias = -.0003; sun.shadow.normalBias = .012; sun.shadow.radius = 3;
  // the real sun: a small disc far brighter than white, so it blooms and throws shafts past the bar
  const disc0 = new T.Mesh(new T.CircleGeometry(7, 48), new T.MeshBasicMaterial({ color: new T.Color(34, 22, 10), fog: false })), SD = V(Math.sin(SUN.az), Math.tan(SUN.el * Math.PI / 180), Math.cos(SUN.az)); disc0.position.copy(SD).multiplyScalar(372); disc0.lookAt(0, 1, 0); scene.add(disc0);
  const sunOn = (f, cx, cy) => [cx - f * Math.tan(SUN.az), cy - f * Math.tan(SUN.el * Math.PI / 180) / Math.cos(SUN.az)];                              // where it lands in an eye view
  const track = makeTrack({ gantry: false, wet: true }); scene.add(track);
  const car = makeCar({ base: '#f4efe6', accent: '#0c8288', line: '#ffb52e', haloColor: '#1b1e25' }); scene.add(car);
  const rival = makeCar({ base: '#12357d', accent: '#ffd32a', helmet: { base: '#35e06f', stripe: '#ffffff' } }); rival.position.set(0, 0, 36); scene.add(rival);
  const streak = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 p; void main(){ float g = exp(-p.x * p.x * 9.) * exp(-p.y * p.y * 4.2); gl_FragColor = vec4(vec3(1., .62, .27) * 5.5 * g + vec3(1., .8, .5) * 5. * exp(-p.x * p.x * 60.) * exp(-p.y * p.y * 9.), g); }' })); streak.scale.set(26, 52, 1); streak.position.copy(SD).multiplyScalar(371); streak.lookAt(0, 1, 0); streak.layers.disable(0); streak.frustumCulled = false; scene.add(streak);
  // damp road: the planar mirror sits on the track's own asphalt
  // (the road is made of several tiles, so one big unseen plane does the mirror sums and lends its material to every tile)
  const tiles = []; track.traverse(o => { const m = o.isMesh && o.material.map; if (m && m.image && m.image.height === 2048) tiles.push(o); }); let road = null;
  if (tiles.length) { const m = tiles[0].material; m.envMap = scene.environment; m.envMapIntensity = .30; if (m.normalScale) m.normalScale.set(.30, .30); m.color.set('#cfc6d0'); road = makeMirrorFloor({ width: 13, depth: 330, base: m, strength: 1, rough: .30, puddles: 0, sky: 0, damp: .8, res: .3, warp: .03, fresnel: .5, breakup: .35 }); road.position.z = 130; tiles.forEach(o => { o.material = road.material; }); road.userData.only([rival, streak, track]).userData.skip(tiles); }
  const wet = on => { if (road) { road.userData.set({ strength: on ? 1 : 0 }); if (!on) road.userData.uniforms.uMirK.value = 0; } };
  // dust in the light, drawn last, always between the lens and the subject
  const air = new T.Scene(), motes = makeDust({ box: [.62, .95, .55], count: 70, size: .0019, color: '#ffdca0', intensity: 2.2, drift: [.05, .03, .06], seed: 5 }), motes2 = makeDust({ box: [2.4, 3.2, 2.4], count: 60, size: .007, color: '#ffdca0', intensity: 1.6, drift: [.05, .03, .06], seed: 8 }); air.add(motes, motes2);
  const U = car.userData, halo = U.guards.halo; let post = null;
  halo.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; if (b.max.x - b.min.x < .12 && b.max.x > 0 && b.min.x < 0 && b.min.y < .7) post = o; } });
  // carbon fairing on the hoop, dark titanium for the bar itself
  const weave = pbr('carbon', { box: .05, fresh: true, color: '#3c3f46', normal: .55, env: .8 }), tita = new T.MeshPhysicalMaterial({ color: '#1f2229', metalness: .9, roughness: .34, clearcoat: .5, clearcoatRoughness: .25, envMapIntensity: .9 }); halo.traverse(o => { if (o.isMesh) o.material = o === post ? tita : weave; });
  const camBox = []; { const bb = new T.Box3(), q = V(0, 0, 0); car.updateWorldMatrix(true, true); car.children.forEach(o => { if (!o.isMesh) return; bb.setFromObject(o); bb.getSize(q); if (bb.min.y > .95 && q.x < .3 && q.z < .3) camBox.push(o); }); }
  const hoopMats = new Set(); halo.traverse(o => { if (o.isMesh && o !== post) hoopMats.add(o.material); }); hoopMats.forEach(m => { m.transparent = true; });

  const head = heroHelmet(T); car.add(head); const ride = head.userData; ride.visor.material.envMap = softEnv; ride.visor.material.envMapIntensity = 1.05;

  // cartoon eyes that sit on the visor: blue iris = left, red iris = right
  const eyes = new T.Group(); car.add(eyes); const flat = (col, o = {}) => new T.MeshBasicMaterial({ color: col, ...o }), disc = new T.CircleGeometry(1, 48), eye = {};
  for (const [k, s, col] of [['L', 1, BLUE], ['R', -1, RED]]) {
    const g = new T.Group(), p = ride.P(s * .275, .06, .0095), q = ride.P(s * .275, .06, .05); g.position.set(...p); g.lookAt(q[0], q[1], q[2]); const put = (m, z, sx, sy, x = 0, y = 0) => { const o = new T.Mesh(disc, m); o.position.set(x, y, z); o.scale.set(sx, sy, 1); g.add(o); return o; };
    put(flat('#0b0d12'), 0, .0345, .0385); put(flat('#ffffff'), .0008, .031, .035); const iris = new T.Group(); g.add(iris); for (const [m, r, z, x, y] of [[flat('#0b0d12'), .0208, .0012, 0, 0], [flat(col), .0188, .0016, 0, 0], [flat('#0a0b10'), .0098, .0021, 0, 0], [flat('#ffffff'), .0052, .0026, .0062, .0085]]) { const o = new T.Mesh(disc, m); o.position.set(x, y, z); o.scale.setScalar(r); iris.add(o); }
    const lid = put(new T.ShaderMaterial({ uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 p; void main(){ p = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec2 p; uniform float k; void main(){ float d = p.y - (1. - 2. * k) - .10 * p.x * p.x; if (d < 0.) discard; gl_FragColor = vec4(d < .09 ? vec3(.004) : vec3(.72, .24, .045), 1.); }' }), .0032, .0345, .0385);
    eyes.add(g); eye[k] = { g, iris, lid };
  }

  // on-board broadcast camera on top of the air box: dark pod, one black glass lens, one red light
  const pod = new T.Group(); car.add(pod); { const Y = 1.03, body = new T.MeshPhysicalMaterial({ color: '#23262e', roughness: .42, metalness: .35, clearcoat: .7, clearcoatRoughness: .2 }), dark = new T.MeshStandardMaterial({ color: '#0d0e12', roughness: .5, metalness: .5 }), steel = new T.MeshStandardMaterial({ color: '#8d929c', roughness: .28, metalness: 1 }), add = (g, m, x, y, z, rx = 0, rz = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = o.receiveShadow = true; pod.add(o); return o; };
    add(loft([{ z: -.265, y: Y, w: .050, h: .044, n: 3.2 }, { z: -.285, y: Y, w: .056, h: .050, n: 3.2 }, { z: -.36, y: Y - .002, w: .057, h: .050, n: 3 }, { z: -.46, y: Y - .012, w: .036, h: .034 }, { z: -.52, y: Y - .02, w: .008, h: .01 }], { seg: 48, steps: 30 }), body, 0, 0, 0);
    add(loft([{ z: -.31, y: .985, w: .112, h: .026, n: 3 }, { z: -.41, y: .985, w: .104, h: .022, n: 3 }], { seg: 120, steps: 10 }), body, 0, 0, 0);
    for (const x of [-.036, .036]) for (const y of [-.031, .031]) add(new T.CylinderGeometry(.0034, .0034, .004, 14), steel, x, Y + y, -.263, Math.PI / 2);
    const L = [[.0285, 0], [.034, 0], [.034, .030], [.0325, .034], [.0315, .034], [.0265, .012], [.0265, 0]].map(q => new T.Vector2(...q)); add(new T.LatheGeometry(L, 64), dark, 0, Y, -.266, Math.PI / 2); for (const z of [.008, .015, .022]) add(new T.TorusGeometry(.0343, .0009, 8, 64), dark, 0, Y, -.266 + z);
    const glass = new T.MeshPhysicalMaterial({ color: '#05060a', roughness: .03, metalness: .2, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 1.5 }); glass.onBeforeCompile = q => { q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvO = position;'); q.fragmentShader = q.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vO;').replace('#include <opaque_fragment>', `float r = length(vO.xz) / .0265, a = atan(vO.z, vO.x); outgoingLight *= .55; float iris = smoothstep(.40, .44, r); outgoingLight += vec3(.035, .05, .10) * iris * (1. - smoothstep(.60, .98, r)); outgoingLight *= mix(.35, 1., iris); outgoingLight += vec3(.25, .12, .55) * .55 * exp(-pow((r - .70) / .07, 2.)) * smoothstep(.2, 1., cos(a - 2.2)); outgoingLight += vec3(.05, .42, .40) * .5 * exp(-pow((r - .52) / .05, 2.)) * smoothstep(.3, 1., cos(a + 1.0));\n#include <opaque_fragment>`); };
    const gl = add(new T.SphereGeometry(.036, 48, 20, 0, Math.PI * 2, 0, .82), glass, 0, Y, -.2805, Math.PI / 2); gl.castShadow = false;
    const tally = add(new T.SphereGeometry(.0062, 20, 14), new T.MeshBasicMaterial({ color: new T.Color(1.7, .0, .015) }), .040, Y + .040, -.262); tally.castShadow = false; pod.userData = { tally, Y }; }

  // sight fans at eye height: a glowing fan from one eye with the shadow the bar throws in it
  const fans = {}; for (const [k, e, col] of [['L', DIM.eyeL, BLUE], ['R', DIM.eyeR, RED]]) {
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { col: { value: new T.Color(col) }, reach: { value: 1 }, a: { value: 1 }, ex: { value: e.x } }, vertexShader: 'varying vec3 q; void main(){ q = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 q; uniform vec3 col; uniform float reach, a, ex; void main(){ float x = q.x - ex, z = q.y - .135, d = length(vec2(x, z)), th = atan(x, z); if (z < 0.) discard; float body = 1. - smoothstep(.30, .33, abs(th)); vec2 pc = vec2(-ex, .595 - .135); float dp = length(pc), c0 = atan(pc.x, pc.y), hw = .0155 / dp; float shade = (1. - smoothstep(hw * .85, hw * 1.15, abs(th - c0))) * step(dp - .02, d); float edge = smoothstep(.27, .315, abs(th)) * body; float f = body * (1. - shade * .96) * smoothstep(reach, reach - .06, d) * (.50 + .45 * edge + .22 * exp(-d * 3.)); float sh = body * shade * smoothstep(dp - .02, dp + .05, d) * smoothstep(reach, reach - .06, d); gl_FragColor = vec4(mix(col * 1.25, vec3(.012, .012, .03), step(f, sh)), max(f, sh * .72) * a); }` });
    const o = new T.Mesh(new T.PlaneGeometry(3, 4), m); o.geometry.translate(0, 2.1, 0); o.rotation.x = Math.PI / 2; o.position.y = .775; o.renderOrder = 9; o.frustumCulled = false; car.add(o); fans[k] = o; }

  // the viewer's finger, held in front of the viewer's own two eyes
  const hand = new T.Group(), finger = makeFinger({ skin: '#ffa24d' }); hand.add(finger); scene.add(hand);

  // ------------------------------------------------------------------ render targets and lenses
  const RT = (s = 1, o = {}) => new T.WebGLRenderTarget(Math.round(W * s), Math.round(H * s), { type: T.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, ...o });
  const flat1 = { generateMipmaps: false, minFilter: T.LinearFilter }, A = RT(1, flat1), B = RT(1, flat1), PA = RT(.5), PB = RT(.5), BG = RT(.5);     // the bar alone is out of focus anyway, half size is enough
  const cam = new T.PerspectiveCamera(30, W / H, .03, 420), camL = cam.clone(), camR = cam.clone(), camD = cam.clone(), camF = cam.clone(); camF.near = .05;
  // f, cx, cy in label units (1080 x 1920): focal length and the point the lens axis hits. r = part of the frame to draw.
  const lens = (q, pos, look, f, cx = 540, cy = 960, r = FULL, roll = 0) => { q.position.copy(pos); q.up.set(Math.sin(roll), Math.cos(roll), 0); q.lookAt(look); q.updateMatrixWorld(); const n = q.near, [x, y, a, b] = r; q.projectionMatrix.makePerspective((x - cx) / f * n, (x + a - cx) / f * n, (cy - y) / f * n, (cy - y - b) / f * n, n, q.far); q.projectionMatrixInverse.copy(q.projectionMatrix).invert(); q.userData = { f, cx, cy }; };
  const _p = V(0, 0, 0), px = (p, q) => { _p.copy(p).applyMatrix4(q.matrixWorldInverse); const { f, cx, cy } = q.userData; return [cx + f * _p.x / -_p.z, cy - f * _p.y / -_p.z, -_p.z]; };
  const shoot = (tg, q, r = FULL, keep = false, mir = false) => { const s = tg.width / 1080, h = tg.height; if (!keep) { tg.scissorTest = false; tg.viewport.set(0, 0, tg.width, h); R.setRenderTarget(tg); R.setClearColor(0, 0); R.clear(true, true, false); } tg.viewport.set(r[0] * s, h - (r[1] + r[3]) * s, r[2] * s, r[3] * s); tg.scissor.copy(tg.viewport); tg.scissorTest = true; R.setRenderTarget(tg); if (mir && road) { wet(true); road.userData.update(R, scene, q); R.setRenderTarget(tg); } const ac = R.autoClear; R.autoClear = false; R.render(scene, q); R.autoClear = ac; };

  // ------------------------------------------------------------------ putting the picture together
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), qs = new T.Scene(), qc = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad); let host = null;
  const HEAD = `varying vec2 vUv; vec4 soft(sampler2D t, vec2 uv, float r){ if (r < .6) return texture2D(t, uv); vec4 s = vec4(0.); float l = max(0., log2(r * ${K.toFixed(4)} * .5)); for (int i = 0; i < 14; i++) { float a = float(i) * 2.39996, q = sqrt((float(i) + .5) / 14.) * r; s += textureLod(t, uv + vec2(cos(a) * q / 1080., sin(a) * q / 1920.), l); } return s / 14.; }
    vec3 enc(vec3 c){ return pow(max(c, 0.), vec3(.4545)); } vec3 dec(vec3 c){ return pow(max(c, 0.), vec3(2.2)); }
    void done(vec3 c){
      #ifdef TONE_MAPPING
        c = linearToOutputTexel(vec4(toneMapping(c), 1.)).rgb;
      #endif
      gl_FragColor = vec4(c, 1.); }`;
  const pass = (frag, uniforms) => { const base = {}; for (const k in uniforms) base[k] = uniforms[k].value; const m = new T.ShaderMaterial({ uniforms: { ...uniforms, rect: { value: new T.Vector4(0, 0, 1, 1) } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; uniform vec4 rect; void main(){ vUv = mix(rect.xy, rect.zw, uv); gl_Position = vec4(vUv * 2. - 1., 0., 1.); }', fragmentShader: HEAD + frag }); m.userData.base = base; return m; };
  const put = (m, set, r = FULL) => { for (const k in m.userData.base) m.uniforms[k].value = k in set ? set[k] : m.userData.base[k];     // every setting is written every time, so no frame leaks into the next
    m.uniforms.rect.value.set(r[0] / 1080, 1 - (r[1] + r[3]) / 1920, (r[0] + r[2]) / 1080, 1 - r[1] / 1920); quad.material = m; R.setRenderTarget(host); const ac = R.autoClear; R.autoClear = false; R.render(qs, qc); R.autoClear = ac; };
  const u = v => ({ value: v });
  // far picture (can be out of focus) with a sharp layer over it
  const over = pass(`uniform sampler2D far, near; uniform float fb, nb, na; void main(){ vec3 f = soft(far, vUv, fb).rgb; vec4 n = soft(near, vUv, nb) * na; done(f * (1. - clamp(n.a, 0., 1.)) + n.rgb); }`, { far: u(null), near: u(null), fb: u(0), nb: u(0), na: u(1) });
  // two eye pictures: L and R without the bar, PL and PR = the bar alone. Each sits in a window (x0, x1) and can slide sideways. The average is taken as the eye sees it, not in raw light.
  const two = pass(`uniform sampler2D L, Rr, PL, PR; uniform vec2 wl, wr; uniform float ol, or, bar, bb, fl, ft; vec3 eye(sampler2D t, sampler2D p, vec2 uv){ vec3 c = enc(soft(t, uv, fl).rgb); vec4 q = soft(p, uv, bb); float a = clamp(q.a, 0., 1.); return mix(c, enc(q.rgb / max(q.a, .004)), a * bar); }
    void main(){ float x = vUv.x * 1080.; float a = step(wl.x, x) * step(x, wl.y), b = step(wr.x, x) * step(x, wr.y); float fa = a * smoothstep(0., ft, wl.y - x + .01), fb = b * smoothstep(0., ft, x - wr.x + .01); if (ft < 1.) { fa = a; fb = b; } float g = max(fa + fb, .001); vec3 c = vec3(0.); if (fa > 0.) c += fa * eye(L, PL, vec2(vUv.x - ol / 1080., vUv.y)); if (fb > 0.) c += fb * eye(Rr, PR, vec2(vUv.x - or / 1080., vUv.y)); done(dec(c / g)); }`, { L: u(null), Rr: u(null), PL: u(null), PR: u(null), wl: u(new T.Vector2()), wr: u(new T.Vector2()), ol: u(0), or: u(0), bar: u(1), bb: u(0), fl: u(0), ft: u(0) });

  // ------------------------------------------------------------------ one switchboard for what is visible
  const blind = new T.MeshBasicMaterial({ colorWrite: false });
  const show = o => { const d = { sky: 1, track: 1, car: 1, driver: 1, post: 1, hoop: 1, eyes: 0, pod: 0, fanL: 0, fanR: 0, rival: 0, hand: 0, ...o }; scene.background = d.sky ? skyTex : null; disc0.visible = !!d.sky; track.visible = !!d.track; car.visible = !!d.car; U.driver.visible = false; head.visible = !!d.driver; if (post) post.visible = !!d.post; hoopMats.forEach(m => { m.opacity = d.hoop; m.depthWrite = d.hoop > .9; }); eyes.visible = !!d.eyes; pod.visible = !!d.car; camBox.forEach(o => { o.visible = false; }); fans.L.visible = !!d.fanL; fans.R.visible = !!d.fanR; if (post) { post.renderOrder = d.top ? 12 : 0; post.material.depthTest = !d.top; post.material.transparent = !!d.top; } rival.visible = !!d.rival; hand.visible = !!d.hand; };
  const shadowNow = () => { R.shadowMap.needsUpdate = true; };
  // a full eye picture: the world without the bar into tg, the bar alone (hidden where the car hides it) into pt
  const eyeShot = (q, tg, pt, r, o = {}, mir = true) => { show({ driver: 0, post: 0, rival: 1, ...o }); shoot(tg, q, r, false, mir); show({ driver: 0, post: 0, sky: 0, track: 0, ...o, rival: 0 }); scene.overrideMaterial = blind; shoot(pt, q, r); scene.overrideMaterial = null; show({ driver: 0, sky: 0, track: 0, hoop: 1, ...o, rival: 0 }); halo.children.forEach(m => { m.userData.v = m.visible; m.visible = m === post; }); const hid = []; for (const k of car.children) if (k !== halo) { hid.push([k, k.visible]); k.visible = false; } shoot(pt, q, r, true); hid.forEach(([k, v]) => { k.visible = v; }); halo.children.forEach(m => { m.visible = true; }); };
  const EF = 1690, EY = 860, FAR = 4000;                                                  // eye lens: focal length, horizon height in frame, looking point
  const eyeCam = (q, x, r = FULL, f = EF, cy = EY) => lens(q, V(x, DIM.eyeL.y, DIM.eyeL.z), V(x, DIM.eyeL.y, FAR), f, 540, cy, r);

  // ------------------------------------------------------------------ hero close-up: orbit round the helmet
  const key = (t, K) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const [a, A, p = 2.4] = K[i], [b, B] = K[i + 1], k = easeInOut(seg(t, a, b), p); return A.map((v, j) => lerp(v, B[j], k)); };
  //                     time              angle  dist  height  look z  look y  focal  cy
  const HERO = [[0, [0, .96, .742, .17, .742, 2800, 1115], 1.6], [c.orbit - .1, [0, 1.0, .742, .17, .742, 2800, 1115], 2.2], [c.orbit + 1.35, [1.24, 1.95, 1.06, .30, .775, 2350, 960], 1.6], [c.notice - .02, [1.27, 1.93, 1.06, .30, .775, 2350, 960], 2.2], [c.notice + 1.0, [.40, 1.12, .80, .17, .782, 3050, 960], 1.4], [c.left, [.36, 1.02, .79, .17, .784, 3050, 960], 1]];
  const heroCam = t => { const [a, d, y, lz, ly, f, cy] = key(t, HERO), n = smooth(seg(t, 0, .8)) * .004; lens(cam, V(Math.sin(a) * d + n * noise1(t * .8, 3), y + n * noise1(t * .7, 5), lz + Math.cos(a) * d), V(0, ly, lz), f, 540, cy); ride.sunAt.value.set(.60 + .42 * a, .17); };
  const SPEED = 24;
  const dust = (t, q, k, big = false) => { motes.visible = !big; motes2.visible = big; const m = big ? motes2 : motes; m.userData.at(t + 20); m.position.set(0, 0, big ? -1.7 : -.42).applyMatrix4(q.matrixWorld); m.quaternion.copy(q.quaternion); m.userData.level(k); R.setRenderTarget(host); const ac = R.autoClear; R.autoClear = false; R.render(air, q); R.autoClear = ac; };

  // ------------------------------------------------------------------ finger: matched to the bar in frame 0
  const FD = .3, FS = 1.17, FSY = 1.42, eyeH = 1.15, TIP = 575, FY = 860;                    // TIP = height in frame where the bar leaves the hoop

  return {
    sub(t) { return (t > c.orbit + .22 && t < c.orbit + 1.05) || (t > c.notice + .18 && t < c.notice + .82) ? 4 : 1; },
    render(t) {
      host = R.getRenderTarget(); t = clamp(t, 0, duration); wet(false); track.userData.scroll(t * SPEED + 11); U.roll(t * SPEED); ride.run.value = t * 5.5; rival.userData.roll(t * SPEED); rival.position.x = .25 * Math.sin(t * .8); U.steer(.03 * Math.sin(t * 1.3)); U.setGuard('halo'); shadowNow(); eyes.scale.setScalar(1);
      draw(t); R.setRenderTarget(host);
    },
    look(t) {
      const L = { grade: 'golden', bloom: .5, threshold: 1, vignette: .28, grain: .025, exposure: .98 }, ray = ([x, y], strength, color = '#ffcf8c') => ({ ...L, rays: { x, y, strength, color, length: .9 } });
      if (t < c.left) { const k = smooth(seg(t, c.orbit, c.orbit + 1.3)); return ray([lerp(1190, 1120, k), lerp(330, 420, k)], .34); }
      if (t < c.brain) return ray(sunOn(1500, 540, 566), .06);
      if (t < c.tv) { const k = easeInOut(seg(t, c.merges - .04, c.merges + .62), 2.6), [x, y] = sunOn(EF, 540, EY); return ray([x, y], .07 + .13 * smooth(seg(t, c.fades, c.ghost))); }
      if (t < c.so) return ray([1180, 300], .3);
      if (t < c.try) return { ...L, bloom: .45 };
      return { ...ray(sunOn(1650, 540, FY), .13), exposure: .9 };
    },
    overlay(t, ctx) {
      if (!host) vignette(ctx, .38);
      if (t < c.orbit) { const x = easeOut(seg(t, c.isnt, c.isnt + .22), 2); label(ctx, 'BLOCKED?', 540, 232, { size: 152, color: WHITE }); strike(ctx, 540, 232, 830, x); }
      else if (t < c.notice) { const k = seg(t, w('right', 0), w('right', 0) + .2); label(ctx, 'RIGHT IN FRONT', 540, 300, { size: 100, color: WHITE, k }); gap(ctx, easeOut(seg(t, w('front') - .05, w('front') + .3), 2) * (1 - seg(t, c.notice - .14, c.notice - .02))); }
      else if (t < c.left) { label(ctx, 'BARELY NOTICES', 540, 300, { size: 100, color: C.yellow, k: seg(t, w('barely'), w('barely') + .2) }); }
      else if (t < c.brain) { const m = t >= c.right + .14, col = m ? RED : BLUE; frame(ctx, [0, 0, 1080, 800], col); label(ctx, m ? 'RIGHT EYE' : 'LEFT EYE', 540, 236, { size: 138, color: col, k: seg(t, (m ? c.rightW : c.leftW) - .06, (m ? c.rightW : c.leftW) + .14) }); marks(ctx, t, m); }
      else if (t < c.tv) { const k = easeInOut(seg(t, c.merges - .04, c.merges + .62), 2.6); const la = 1 - smooth(seg(k, .02, .4)); label(ctx, 'LEFT', 270, 250, { size: 124, color: BLUE, a: la }); label(ctx, 'RIGHT', 810, 250, { size: 124, color: RED, a: la, maxW: 470 }); const ra = 1 - smooth(seg(k, .55, .97)); if (ra > 0) { ctx.save(); ctx.globalAlpha = ra; const q = 540 * k; ctx.lineWidth = 14; ctx.strokeStyle = BLUE; ctx.beginPath(); ctx.moveTo(536 + q - 3, 0); ctx.lineTo(536 + q - 3, 1920); ctx.stroke(); ctx.strokeStyle = RED; ctx.beginPath(); ctx.moveTo(544 - q + 3, 0); ctx.lineTo(544 - q + 3, 1920); ctx.stroke(); ctx.restore(); } label(ctx, 'BOTH EYES', 540, 250, { size: 140, k: seg(t, c.two - .08, c.two + .12), a: 1 - seg(t, c.ghost - .12, c.ghost) }); label(ctx, 'GHOST', 540, 250, { size: 180, k: seg(t, c.ghost, c.ghost + .2), a: .62 }); }
      else if (t < c.so) { label(ctx, '1 LENS', 540, 352, { size: 150, k: seg(t, c.one - .02, c.one + .18) }); }
      else if (t < c.try) { const k = easeInOut(seg(t, c.so + .02, c.so + .5), 2.6), mid = lerp(1080, 540, k); recFrame(ctx, t, { x: 36, y: 180, w: mid - 72, h: 1180 }); if (k > .02) { ctx.fillStyle = '#fff'; ctx.fillRect(mid - 5, 0, 10, 1920); } label(ctx, '1 LENS', mid / 2, 352, { size: lerp(150, 108, k), maxW: lerp(900, 430, k) }); label(ctx, '2 EYES', mid + 266, 352, { size: 108, k: seg(t, c.he - .5, c.he - .3), maxW: 430 }); }
      else { label(ctx, 'TRY IT', 540, 280, { size: 190, color: C.yellow, k: seg(t, c.try + .04, c.try + .24), a: 1 - seg(t, c.look - .16, c.look - .04) }); label(ctx, 'LOOK PAST IT', 540, 280, { size: 128, k: seg(t, c.look - .02, c.look + .18), a: 1 - seg(t, c.end - .42, c.end - .24) }); }
    },
  };

  function draw(t) {
      if (t < c.left) {                                                                     // 1 and 2: the face, then the orbit, then the eyes behind the visor
        heroCam(t); show({ car: 0 }); shoot(BG, cam); const pop = back(seg(t, c.notice + .35, c.notice + .75), 1.4), on = t > c.notice + .35; show({ sky: 0, track: 0, eyes: on }); eyes.children.forEach(g => g.scale.setScalar(Math.max(.001, pop)));  const blink = Math.max(.9 * bump(t, w('barely') + .50, w('barely') + .66, .06), .30); for (const k of ['L', 'R']) { eye[k].lid.material.uniforms.k.value = blink; eye[k].iris.position.set(0, -.003, 0); }
        shoot(A, cam); put(over, { far: BG.texture, near: A.texture, fb: 26, nb: 0, na: 1 }); dust(t, cam, .9);
      } else if (t < c.brain) {                                                             // 3 and 4: one eye at a time, real view above, from above below
        const m = easeInOut(seg(t, c.right - .02, c.right + .3), 2.2), x = lerp(DIM.eyeL.x, DIM.eyeR.x, m), top = [0, 0, 1080, 800], bot = [0, 800, 1080, 1120]; eyeCam(camL, x, top, 1500, 566); eyeShot(camL, A, PA, top); put(two, { L: A.texture, Rr: A.texture, PL: PA.texture, PR: PA.texture, wl: new T.Vector2(0, 1080), wr: new T.Vector2(-2, -1), ol: 0, or: 0, bar: 1, bb: 1.5 }, top);
        diagram(t, m, bot); show({ hoop: .16, fanL: m < .5, fanR: m >= .5, top: 1 }); shoot(B, camD, bot); put(over, { far: B.texture, near: PB.texture, fb: 0, nb: 0, na: 0 }, bot);
      } else if (t < c.tv) {                                                                // 5: both eyes, slide together, then the bar fades to a ghost
        const k = easeInOut(seg(t, c.merges - .04, c.merges + .62), 2.6), off = 270 * (1 - k); eyeCam(camL, DIM.eyeL.x); eyeCam(camR, DIM.eyeR.x); eyeShot(camL, A, PA, FULL); eyeShot(camR, B, PB, FULL, {}, false);
        const g = lerp(1, .38, smooth(seg(t, c.fades, c.ghost + .12))); put(two, { L: A.texture, Rr: B.texture, PL: PA.texture, PR: PB.texture, wl: new T.Vector2(0, lerp(540, 1080, k)), wr: new T.Vector2(lerp(540, 0, k), 1080), ol: -off, or: off, ft: 150 * Math.min(1, k * 6) * (1 - seg(k, .9, 1)), bar: g, bb: lerp(1.5, 7, smooth(seg(t, c.fades, c.ghost))) });
      } else if (t < c.so) {                                                                // 6a: the camera pod and its single lens
        const k = easeInOut(seg(t, c.tv, c.so), 1.6), z = easeIn(seg(t, c.so - .45, c.so), 2.4); const zz = lerp(lerp(.62, .10, k), -.225, z); lens(cam, V(lerp(.15, .0, k) * (1 - z), lerp(1.17, 1.045, k) * (1 - z) + 1.03 * z, zz), V(0, lerp(1.0, 1.03, k), -.30), 2300, 540, 800); show({ car: 0 }); shoot(BG, cam); show({ sky: 0, track: 0, pod: 1 }); shoot(A, cam); put(over, { far: BG.texture, near: A.texture, fb: 24, nb: 0, na: 1 });
      } else if (t < c.try) {                                                               // 6b: one lens against two eyes
        const k = easeInOut(seg(t, c.so + .02, c.so + .5), 2.6), mid = lerp(1080, 540, k), lp = [0, 0, Math.ceil(mid), 1920], rp = [Math.floor(mid), 0, Math.ceil(1080 - mid), 1920]; show({ driver: 0, rival: 1 });
        lens(cam, V(0, DIM.eyeL.y, DIM.eyeL.z), V(0, DIM.eyeL.y, FAR), EF, mid / 2, EY, lp); show({ driver: 0, rival: 1 }); shoot(A, cam, lp, false, true); put(over, { far: A.texture, near: PB.texture, fb: 0, nb: 0, na: 0 }, lp);
        if (rp[2] > 2) { const cx = mid + (1080 - mid) / 2 + 0; for (const [q, x] of [[camL, DIM.eyeL.x], [camR, DIM.eyeR.x]]) lens(q, V(x, DIM.eyeL.y, DIM.eyeL.z), V(x, DIM.eyeL.y, FAR), EF, cx, EY, rp); eyeShot(camL, A, PA, rp); eyeShot(camR, B, PB, rp, {}, false); put(two, { L: A.texture, Rr: B.texture, PL: PA.texture, PR: PB.texture, wl: new T.Vector2(0, 1080), wr: new T.Vector2(0, 1080), ol: 0, or: 0, bar: .3, bb: 6 }, rp); }
      } else {                                                                              // 7: try it with a finger
        const far = smooth(seg(t, c.look - .02, c.look + .42)) * (1 - easeInOut(seg(t, c.end - .42, c.end - .06), 2)), up = back(seg(t, c.try + .06, c.try + .5), 1.5), near = easeInOut(seg(t, c.close - .22, c.close + .28), 2.4); const D = lerp(.46, FD, near);
        lens(cam, V(0, eyeH, 0), V(0, eyeH, FAR), 1650, 540, 860); show({ car: 0, rival: 1 }); rival.position.z = 24; shoot(BG, cam, FULL, false, true); rival.position.z = 36;
        hand.scale.set(FS, FSY, FS); hand.rotation.set(0, Math.PI, 0); hand.position.set(0, eyeH + (FY - TIP) / 1650 * D - .0904 * FSY - .34 * (1 - up), D); show({ sky: 0, track: 0, car: 0, hand: 1 });
        for (const [q, x, tg] of [[camL, DIM.eyeL.x, A], [camR, DIM.eyeR.x, B]]) { const e = x * far; lens(q, V(e, eyeH, 0), V(e, eyeH, FAR), 1650, 540, 860); shoot(tg, q); }
        put(two, { L: BG.texture, Rr: BG.texture, PL: A.texture, PR: B.texture, wl: new T.Vector2(0, 1080), wr: new T.Vector2(0, 1080), ol: 0, or: 0, bar: lerp(1, .96, far), bb: 6 * far, fl: 20 * (1 - far) }); dust(t, cam, .8, true);
      }
    }
  // double arrow from the visor to the bar
  function gap(ctx, k) { if (k <= 0) return; const a = px(V(0, .80, .185), cam), b = px(V(0, .80, .555), cam), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], P = [a, b].map(q => [lerp(m[0], q[0], k), lerp(m[1], q[1], k)]), an = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]), h = 44 * k; ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; for (const [cl, lw] of [[C.ink, 38], [C.yellow, 20]]) { ctx.strokeStyle = cl; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(...P[0]); ctx.lineTo(...P[1]); for (const [q, d] of [[P[0], 1], [P[1], -1]]) { ctx.moveTo(q[0] + d * h * Math.cos(an - .62), q[1] + d * h * Math.sin(an - .62)); ctx.lineTo(q[0], q[1]); ctx.lineTo(q[0] + d * h * Math.cos(an + .62), q[1] + d * h * Math.sin(an + .62)); } ctx.stroke(); } ctx.restore(); }
  function strike(ctx, x, y, wd, k) { if (k <= 0) return; ctx.save(); ctx.translate(x, y); ctx.rotate(-.07); ctx.lineCap = 'round'; for (const [col, lw] of [[C.ink, 46], [RED, 28]]) { ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(-wd / 2, 0); ctx.lineTo(-wd / 2 + wd * k, 0); ctx.stroke(); } ctx.restore(); }
  function frame(ctx, [x, y, a, b], col) { ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 16; ctx.strokeRect(x + 8, y + 8, a - 16, b - 16); ctx.restore(); }
  function diagram(t, m, r) { lens(camD, V(lerp(.10, -.10, m), 2.12, -.70), V(0, .75, .47), 2060, 540, 1075, r); }
  function marks(ctx, t, m) {
    const t0 = m ? c.rightP : c.leftP, k = easeInOut(seg(t, t0, t0 + .5), 2), e0 = m ? DIM.eyeR : DIM.eyeL, s = Math.sign(e0.x);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 812, 1080, 1108); ctx.clip(); ctx.lineCap = ctx.lineJoin = 'round';
    const bar = px(V(0, .775, .595), camD), tag = [bar[0] - s * -150, bar[1] - 4]; for (const [cl, lw] of [[C.ink, 16], ['#fff', 8]]) { ctx.strokeStyle = cl; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(bar[0] + s * 34, bar[1]); ctx.lineTo(tag[0], tag[1]); ctx.stroke(); }
    if (k > 0) { const a = px(V(e0.x + s * .004, e0.y, e0.z + .10), camD), b = px(V(e0.x + s * .034, e0.y, e0.z + .10 + .49 * k), camD), an = Math.atan2(b[1] - a[1], b[0] - a[0]), h = 44 * Math.min(1, k * 2); for (const [cl, lw] of [[C.ink, 34], ['#fff', 18]]) { ctx.strokeStyle = cl; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.moveTo(b[0] - h * Math.cos(an - .6), b[1] - h * Math.sin(an - .6)); ctx.lineTo(b[0], b[1]); ctx.lineTo(b[0] - h * Math.cos(an + .6), b[1] - h * Math.sin(an + .6)); ctx.stroke(); } }
    for (const [e, col, on] of [[DIM.eyeL, BLUE, !m], [DIM.eyeR, RED, m]]) { const [x, y] = px(e, camD), r = on ? 34 : 28, dot = (q, f, dy = 0) => { ctx.beginPath(); ctx.arc(x, y + dy, q, 0, 7); ctx.fillStyle = f; ctx.fill(); }; ctx.globalAlpha = on ? 1 : .6; dot(r + 7, C.ink); dot(r, on ? '#fff' : '#9a9aa2'); dot(r * .62, on ? col : '#5b5b63', -r * .22); dot(r * .30, '#0a0b10', -r * .32); }
    ctx.restore(); pill(ctx, 'BAR', tag[0] + s * 62, tag[1], { size: 46 });
  }
}
