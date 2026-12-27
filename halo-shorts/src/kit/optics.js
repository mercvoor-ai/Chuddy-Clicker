// Optics: planar reflections, visible light, dust, mist, contact shadows. No GPU here, so everything is built for few pixels and few draw calls.
//
//   const floor = makeMirrorFloor({ width: 60, depth: 60, strength: .7, rough: .14, base: '#12141a' });         // polished stage
//   const floor = makeMirrorFloor({ width: 40, depth: 120, strength: 1, rough: .3, tile: 2, base: pbr('asphalt'), puddles: .3, pools: [[1.5, 3, 1.1]] });   // damp road
//   const floor = makeMirrorFloor({ width: 30, depth: 20, strength: .8, rough: .2, tile: 6, base: pbr('wood', { rough: .3 }) });      // varnished desk
//   const road  = makeMirrorFloor({ mesh: someFlatMesh, strength: .8, damp: .5 });                             // turns a mesh you already have into a mirror (returns it)
//   scene.add(floor); floor.userData.only([car]);                 // ONLY these show in the mirror. Keep it short: every object in it is drawn twice.
//   render(t, R) { ...move everything, set the camera...; floor.userData.update(R, scene, camera); R.render(scene, camera); }
//   LAW: update() comes directly before R.render() of the same scene and camera, once per scissor band (after setViewport), after everything has moved.
//   It also draws the shadow maps, and the R.render() right after it reuses them, so shadows are not paid for twice.
//   strength 0 to 1.4   rough .05 polished, .15 stage, .25 satin, .35 damp   fresnel .35 = share left when you look straight down   res .33 = size of the mirror picture
//   puddles 0 to 1 = how much of the floor is wet   pools [[x, z, radius], ...] = a puddle exactly there (up to 6)   damp 0 to 1 = wet film between them
//   sky = how much puddles show the scene.environment   tile = metres per texture repeat   warp = how much the floor's relief shakes the picture   mask = texture, white = mirror
//   userData.skip([...]) hides things from the mirror (without only(), everything is in it)   userData.set({ strength, rough, puddles, damp, tint })   userData.scroll(metres) moves the floor under a parked car
//   A roughnessMap breaks the mirror up by itself (breakup: 0 turns that off). The mirror shows the sides that face the camera from below: light them, or it stays black.
//
//   const s = spot({ from: [-3, 6, -2], to: [0, 0, 0], r1: 2, power: 5, beam: .5, shadow: true }); scene.add(s);   // real SpotLight + visible beam + glowing lamp
//   s.userData.at(t); s.userData.level(k); s.userData.aim(from, to);          // drift the haze, dim everything together, swing the lamp
//   makeBeam({ from, to, r0, r1, color, intensity, haze })                    // the beam alone (headlight, torch). It passes BEHIND whatever stands in it and dies out above floor (y, default 0).
//   makeSunShafts({ dir, count, length, width, color, intensity, area })      // dir points AT the sun, like MOOD.day.dir. Shows best against something darker than the sky.
//   makeGodCurtain({ width, height, color, intensity, source })               // upright sheet of rays, put it 3 to 8 m behind the subject, facing +z
//   makeDust({ box, count, size, color, beam: s })                            // motes; bright inside the beam(s), faint outside. Position it at the middle of its box.
//   makeHaze({ y, height, color, density, size })                             // low mist, best with the camera more than .3 m above it
//   makeContactShadow({ car: true })  or  ({ size: [x, z], strength })        // soft dark blob; add it to the scene (or the car), not to the mirror list
//   Everything has userData.at(t) (pure function of t) and userData.level(0..1) to fade it. Values above 1 glow.
//
// Extra time per picture at 1080 x 1920, full 3D size, fastest of 3, while other renders shared the 4 cores (about half of it at the final --gs .72, less on a quiet machine):
//   dark stage, car, 2 spot lights    337 ms   + mirror 153   + 2 beams 104   + dust 12   + contact shadow 26   everything together + 211
//   road, car, sky                    452 ms   + mirror with puddles 131   + 7 sun shafts 94   + haze 77
//   desk, 3 boards, car               308 ms   + mirror 129   + god curtain 56
// Cheaper: fewer things in only([...]), res .25, beams that fill less of the picture, 1 haze sheet.
import * as T from 'three';
import { rng } from './ui.js';
const V3 = T.Vector3, v3 = a => a && a.isVector3 ? a.clone() : new V3(...a), lin = (c, k = 1) => new T.Color(c ?? '#ffffff').multiplyScalar(k), UP = new V3(0, 1, 0);

// One small tiling noise picture shared by everything (r, g: cloudy noise, b: large soft patches for puddles).
let _n; function noiseTex() {
  if (_n) return _n; const N = 128, d = new Uint8Array(N * N * 4), r = rng(77), ch = (cells, amps) => { const g = cells.map(n => Float32Array.from({ length: n * n }, () => r())), o = new Float32Array(N * N); let lo = 9, hi = -9;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let v = 0; cells.forEach((n, k) => { const a = x / N * n, b = y / N * n, i = a | 0, j = b | 0; let u = a - i, w = b - j; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const G = (p, q) => g[k][(p % n) + (q % n) * n]; v += amps[k] * ((G(i, j) * (1 - u) + G(i + 1, j) * u) * (1 - w) + (G(i, j + 1) * (1 - u) + G(i + 1, j + 1) * u) * w); }); o[y * N + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return o.map(v => (v - lo) / (hi - lo)); };
  const A = ch([6, 12, 24], [1, .55, .3]), B = ch([5, 11, 22], [1, .5, .3]), P = ch([4, 9, 18, 40], [1, .6, .3, .12]); for (let i = 0; i < N * N; i++) { d[i * 4] = A[i] * 255; d[i * 4 + 1] = B[i] * 255; d[i * 4 + 2] = P[i] * 255; d[i * 4 + 3] = 255; }
  _n = new T.DataTexture(d, N, N); _n.wrapS = _n.wrapT = T.RepeatWrapping; _n.magFilter = T.LinearFilter; _n.minFilter = T.LinearMipmapLinearFilter; _n.generateMipmaps = true; _n.needsUpdate = true; return _n;
}

// ---------------------------------------------------------------- mirror floor
// Shadow maps are drawn once per picture: the mirror pass draws them (with the film camera's layers) and the render() right after it reuses them.
function shadowOnce(R) { const sm = R.shadowMap; if (sm._once) return sm._once; const st = sm._once = { scene: null, frame: -9, cam: null }, run = sm.render; sm.render = function (lights, scene, cam) { if (st.scene === scene && st.frame === R.info.render.frame - 1) return; run.call(sm, lights, scene, st.cam || cam); }; return st; }
const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), TAPS = 12, KERNEL = Array.from({ length: TAPS }, (_, i) => { const f = Math.sqrt((i + .5) / TAPS), a = i * 2.39996323 + .6; return `vec3(${(Math.cos(a) * f).toFixed(5)},${(Math.sin(a) * f).toFixed(5)},${f.toFixed(5)})`; });
let _blur; function blurPass() {
  if (_blur) return _blur; const m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tC: { value: null }, tD: { value: null }, uC: { value: new T.Vector4() }, uP: { value: new T.Vector4() }, uR: { value: new T.Vector2() }, uMax: { value: .1 }, uPx: { value: new T.Vector2() } }, vertexShader: 'varying vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy,0.,1.); }',
    fragmentShader: `uniform sampler2D tC, tD; uniform vec4 uC, uP; uniform vec2 uR, uPx; uniform float uMax; varying vec2 vUv; const vec3 K[${TAPS}] = vec3[${TAPS}](${KERNEL.join(',')});
      // share of the ray's path that lies behind the mirror: 0 where a thing touches the floor, towards 1 far above it
      float gap(vec2 u){ float z = textureLod(tD, u, 0.).r; if (z > .999999) return 1.; vec3 d = vec3((u*2.-1.+uP.zw)*uP.xy, -1.); return clamp(2.*z/max(dot(uC.xyz, d), 1e-5), 0., 1.); }
      void main(){ float g0 = gap(vUv); if (g0 > .99) { vec2 e = uPx*2.2; g0 = min(g0, min(min(gap(vUv+e), gap(vUv-e)), min(gap(vUv+vec2(e.x,-e.y)), gap(vUv+vec2(-e.x,e.y))))); } vec2 R = uR*g0; R *= min(1., uMax/max(R.x, 1e-6)); R = max(R, uPx*.8); float side = sqrt(3.1416*R.x*R.y/(uPx.x*uPx.y)/${TAPS}.), lod = max(0., log2(side)); vec4 s = min(textureLod(tC, vUv, lod*.6), 24.)*.6; float W = .6;
        for (int i=0;i<${TAPS};i++){ vec2 q = vUv + K[i].xy*R; float reach = clamp((min(uR.x*gap(q), uMax) + uPx.x)/(K[i].z*R.x + uPx.x*.5), 0., 1.), w = reach*reach; s += min(textureLod(tC, q, lod), 24.)*w; W += w; } gl_FragColor = s/W; }` });
  const q = new T.Mesh(new T.PlaneGeometry(2, 2), m); q.frustumCulled = false; const s = new T.Scene(); s.add(q); return _blur = { s, m };
}
let nextLayer = 31;
export function makeMirrorFloor({ width = 40, depth = 40, y = 0, strength = .5, rough = .25, tint = '#ffffff', res = .33, base, tile = 0, puddles = 0, pools = [], damp = puddles || pools.length ? .4 : 0, warp = .02, fresnel = .35, mask = null, breakup = 1, sky = puddles || pools.length ? .45 : 0, mesh = null } = {}) {
  let src = base && base.isMaterial ? base : mesh && base === undefined ? mesh.material : new T.MeshStandardMaterial({ color: base ?? '#15171c', roughness: Math.min(.9, .25 + rough), metalness: 0 });
  const mat = src.clone(), prev = src.onBeforeCompile, key = src.customProgramCacheKey; const floor = mesh || new T.Mesh(new T.PlaneGeometry(width, depth), mat); floor.material = mat; floor.receiveShadow = true;
  if (!mesh) { floor.rotation.x = -Math.PI / 2; floor.position.y = y; if (tile) { const uv = floor.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width / tile, uv.getY(i) * depth / tile); } }
  const wet = !!(puddles || pools.length || damp), np = Math.min(6, pools.length), U = { uMirPool: { value: pools.slice(0, 6).map(p => new V3(...p)) }, tMir: { value: null }, tMirRaw: { value: null }, uMirM: { value: new T.Matrix4() }, uMirK: { value: strength }, uMirF: { value: fresnel }, uMirTint: { value: lin(tint) }, uMirWarp: { value: warp }, uMirPud: { value: puddles }, uMirDamp: { value: damp }, uMirBreak: { value: breakup }, uMirSky: { value: sky }, uMirN: { value: noiseTex() }, uMirMask: { value: mask } };
  mat.customProgramCacheKey = () => `${key ? key.call(src) : ''}|mirror${wet ? 'P' + np : ''}${mask ? 'M' : ''}`;
  mat.onBeforeCompile = (sh, R) => {
    if (prev) prev.call(mat, sh, R); Object.assign(sh.uniforms, U); const def = `${wet ? '#define MIR_PUD\n' : ''}${mask ? '#define MIR_MASK\n' : ''}`;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform mat4 uMirM; varying vec4 vMir; varying vec2 vMirL, vMirUv;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\nvMir = uMirM * modelMatrix * vec4(transformed, 1.); vMirL = (modelMatrix * vec4(transformed, 1.)).xz - modelMatrix[3].xz; vMirUv = uv;');
    sh.fragmentShader = def + sh.fragmentShader.replace('void main() {', `uniform sampler2D tMir, tMirRaw, uMirN, uMirMask; uniform float uMirK, uMirF, uMirWarp, uMirPud, uMirDamp, uMirBreak, uMirSky; uniform vec3 uMirTint; varying vec4 vMir; varying vec2 vMirL, vMirUv; ${np ? `uniform vec3 uMirPool[${np}];` : ''}\nvec4 mirTex(vec2 u){ vec2 s = vec2(textureSize(tMir, 0)), p = u*s-.5, f = fract(p), f2 = f*f, f3 = f2*f; p -= f; vec2 w0 = (1.-3.*f+3.*f2-f3)/6., w1 = (4.-6.*f2+3.*f3)/6., w3 = f3/6., g0 = w0+w1, g1 = 1.-g0, a = (p+w1/g0-.5)/s, b = (p+w3/g1+1.5)/s; return g0.y*(g0.x*texture2D(tMir, a) + g1.x*texture2D(tMir, vec2(b.x, a.y))) + g1.y*(g0.x*texture2D(tMir, vec2(a.x, b.y)) + g1.x*texture2D(tMir, b)); }\nvoid main() {\nfloat mirPud = 0.;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        #ifdef MIR_PUD
          float pn = texture2D(uMirN, vMirL*.0417).b*.5 + texture2D(uMirN, vMirL*.125+.3).r*.42 + texture2D(uMirN, vMirL*.5).g*.08; ${np ? `for (int i=0;i<${np};i++){ vec2 e = (vMirL-uMirPool[i].xy)/uMirPool[i].z; pn += .75*exp(-1.4*dot(e, e)) - .02; }` : ''} mirPud = smoothstep(.86-uMirPud*.72, .92-uMirPud*.72, pn); diffuseColor.rgb *= mix(1.-.45*uMirDamp, .4, mirPud); roughnessFactor = mix(roughnessFactor*(1.-.5*uMirDamp), .07, mirPud);
        #endif`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, mirPud*.96));')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef MIR_PUD
          material.specularColor = mix(material.specularColor, vec3(uMirSky), mirPud);
        #else
          material.specularColor = max(material.specularColor, vec3(uMirSky));
        #endif`)
      .replace('#include <opaque_fragment>', `{ vec2 mq = vMir.xy/vMir.w + (normal - nonPerturbedNormal).xy*uMirWarp; float mc = clamp(dot(normalize(vViewPosition), nonPerturbedNormal), 0., 1.), mf = mix(uMirF, 1., pow(1.-mc, 3.)), mm = 1.;
        #ifdef USE_ROUGHNESSMAP
          mm = mix(1., 1. - .85*smoothstep(.12, .8, roughnessFactor), uMirBreak);
        #endif
        #ifdef MIR_PUD
          mm = mix(uMirDamp*(.6+.4*mm), 1., mirPud);
        #endif
        #ifdef MIR_MASK
          mm *= texture2D(uMirMask, vMirUv).r;
        #endif
        vec4 mr = mirTex(mq);
        #ifdef MIR_PUD
          mr = mix(mr, textureLod(tMirRaw, mq, .6), mirPud*.85);
        #endif
        mm *= uMirK*mf; outgoingLight = outgoingLight*(1. - min(1., mm)*clamp(mr.a, 0., 1.)) + mr.rgb*uMirTint*mm; }
        #include <opaque_fragment>`);
  };
  // --- the mirror pass
  const layer = nextLayer--; if (nextLayer < 12) nextLayer = 31;
  const cam = new T.PerspectiveCamera(), sets = new Map(), n = new V3(), p0 = new V3(), eye = new V3(), dir = new V3(), look = new V3(), rot = new T.Matrix4(), plane = new T.Plane(), clip = new T.Vector4(), q = new T.Vector4(), oldC = new T.Color(), cur = new T.Vector4(), vp = new T.Vector4(), sc = new T.Vector4(), M = new T.Matrix4(), box = [new T.Vector4(), new T.Vector4(), new T.Vector4(), new T.Vector4()];
  if (!floor.geometry.boundingBox) floor.geometry.computeBoundingBox(); const bb = floor.geometry.boundingBox, flat = bb.max.z - bb.min.z < 1e-3 * (bb.max.x - bb.min.x); let list = null, skip = [];
  const targets = (w, h) => { const k = w + 'x' + h; let s = sets.get(k); if (s) { sets.delete(k); sets.set(k, s); return s; } if (sets.size > 3) { const [k0, o] = sets.entries().next().value; o.a.depthTexture.dispose(); o.a.dispose(); o.b.dispose(); sets.delete(k0); }
    const a = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true, samples: rough < .35 || wet ? 4 : 0, depthTexture: new T.DepthTexture(w, h, T.UnsignedIntType) }), b = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, depthBuffer: false }); s = { a, b }; sets.set(k, s); return s; };
  // part of the mirror picture the floor can show, in 0..1; null when the floor is out of view
  const bounds = () => { const b = bb; [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([i, j], k) => { const x = i ? b.max.x : b.min.x; if (flat) box[k].set(x, j ? b.max.y : b.min.y, 0, 1); else box[k].set(x, b.max.y, j ? b.max.z : b.min.z, 1); }); box.forEach(v => v.applyMatrix4(M)); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; const put = (x, y2, w) => { x0 = Math.min(x0, x / w); x1 = Math.max(x1, x / w); y0 = Math.min(y0, y2 / w); y1 = Math.max(y1, y2 / w); }, e = .01;
    for (let i = 0; i < 4; i++) { const a = box[i], c = box[(i + 1) % 4]; if (a.w > e) put(a.x, a.y, a.w); if ((a.w > e) !== (c.w > e)) { const k = (e - a.w) / (c.w - a.w); put(a.x + (c.x - a.x) * k, a.y + (c.y - a.y) * k, e); } } const m = .03; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(1, x1 + m); y1 = Math.min(1, y1 + m); return x1 > x0 && y1 > y0 ? [x0, y0, x1, y1] : null; };
  floor.userData.only = a => { list = a ? [].concat(a) : null; return floor; }; floor.userData.skip = a => { skip = [].concat(a || []); return floor; };
  floor.userData.set = o => { if (o.strength !== undefined) U.uMirK.value = strength = o.strength; if (o.rough !== undefined) rough = o.rough; if (o.puddles !== undefined) U.uMirPud.value = o.puddles; if (o.damp !== undefined) U.uMirDamp.value = o.damp; if (o.tint !== undefined) U.uMirTint.value.copy(lin(o.tint)); if (o.warp !== undefined) U.uMirWarp.value = o.warp; return floor; };
  floor.userData.scroll = d => { const L = 24; floor.position.z = -(((d % L) + L) % L); return floor; };
  floor.userData.uniforms = U;
  floor.userData.update = (R, scene, camera) => {
    floor.updateWorldMatrix(true, false); camera.updateWorldMatrix(true, false); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); if (flat) { p0.set(0, 0, bb.max.z).applyMatrix4(floor.matrixWorld); n.set(0, 0, 1).transformDirection(floor.matrixWorld); } else { p0.copy(floor.geometry.boundingBox.max).applyMatrix4(floor.matrixWorld); n.set(0, 1, 0).transformDirection(floor.matrixWorld); } eye.setFromMatrixPosition(camera.matrixWorld);
    if (!floor.visible || strength <= 0 || eye.clone().sub(p0).dot(n) <= 1e-4) { U.uMirK.value = 0; return false; } U.uMirK.value = strength;
    // the film camera reflected in the plane
    rot.extractRotation(camera.matrixWorld); dir.subVectors(p0, eye).reflect(n).negate().add(p0); look.set(0, 0, -1).applyMatrix4(rot).add(eye); look.subVectors(p0, look).reflect(n).negate().add(p0); cam.position.copy(dir); cam.up.set(0, 1, 0).applyMatrix4(rot).reflect(n); cam.lookAt(look); cam.near = camera.near; cam.far = camera.far; cam.updateMatrixWorld(); cam.projectionMatrix.copy(camera.projectionMatrix);
    U.uMirM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse); M.multiplyMatrices(U.uMirM.value, floor.matrixWorld); const B = bounds(); if (!B) return false;
    // near plane = the floor, so nothing below it can show
    plane.setFromNormalAndCoplanarPoint(n, p0).applyMatrix4(cam.matrixWorldInverse); clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant); const P = cam.projectionMatrix.elements; q.set((Math.sign(clip.x) + P[8]) / P[0], (Math.sign(clip.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); clip.multiplyScalar(2 / clip.dot(q)); P[2] = clip.x; P[6] = clip.y; P[10] = clip.z + 1; P[14] = clip.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const old = R.getRenderTarget(), face = R.getActiveCubeFace(), mip = R.getActiveMipmapLevel(), test = R.getScissorTest(); R.getCurrentViewport(cur); R.getViewport(vp); R.getScissor(sc);
    const up = x => Math.max(32, Math.ceil(x * res / 16) * 16), w = up(cur.z), h = up(cur.w), S = targets(w, h), bg = scene.background, auto = R.autoClear, alpha = R.getClearAlpha(), vis = floor.visible, hid = skip.filter(o => o.visible); R.getClearColor(oldC);
    if (list) { cam.layers.set(layer); list.forEach(o => o && o.traverse(c => c.layers.enable(layer))); scene.traverse(o => { if (o.isLight) o.layers.enable(layer); }); } else cam.layers.mask = camera.layers.mask;
    const st = shadowOnce(R); st.cam = camera; floor.visible = false; hid.forEach(o => { o.visible = false; }); scene.background = null; R.autoClear = true; R.setClearColor(0x000000, 0);
    const X = Math.floor(B[0] * w), Y = Math.floor(B[1] * h), WW = Math.ceil(B[2] * w) - X, HH = Math.ceil(B[3] * h) - Y; for (const t of [S.a, S.b]) { t.scissor.set(X, Y, WW, HH); t.scissorTest = true; }
    R.setRenderTarget(S.a); R.render(scene, cam); st.cam = null; floor.visible = vis; hid.forEach(o => { o.visible = true; }); scene.background = bg;
    const bl = blurPass(), u = bl.m.uniforms, tan = rough * rough * 1.6; u.tC.value = S.a.texture; u.tD.value = S.a.depthTexture; u.uC.value.copy(clip); u.uP.value.set(1 / P[0], 1 / P[5], P[8], P[9]); u.uR.value.set(.5 * P[0] * tan, .5 * P[5] * tan * 1.6); u.uMax.value = .1; u.uPx.value.set(1 / w, 1 / h); R.setRenderTarget(S.b); R.render(bl.s, quadCam);
    U.tMir.value = S.b.texture; U.tMirRaw.value = S.a.texture; st.scene = scene; st.frame = R.info.render.frame;
    R.autoClear = auto; R.setClearColor(oldC, alpha); R.setRenderTarget(old, face, mip); const now = R.getCurrentViewport(q); if (!now.equals(cur)) { R.setViewport(vp); R.setScissor(sc); R.setScissorTest(test); }
    return true;
  };
  return floor;
}

// ---------------------------------------------------------------- light beams
const TAIL = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n', glow = (o) => new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, ...o });
// Visible spotlight cone from the lamp to where it lands. Soft at the sides, dies out before the floor, hidden by whatever stands in it.
export function makeBeam({ from = [0, 6, 0], to = [0, 0, 0], r0 = .12, r1 = 1.4, color = '#fff1d6', intensity = 1, haze = .5, floor = 0, fade = null, falloff = 1.6, seed = 0 } = {}) {
  const U = { uCol: { value: lin(color, intensity) }, uR: { value: new T.Vector2(r0, r1) }, uT: { value: 0 }, uHaze: { value: haze }, uFl: { value: new T.Vector2(floor, 1) }, uFall: { value: falloff }, uSeed: { value: (seed * .37) % 1 }, uN: { value: noiseTex() } };
  const m = glow({ side: T.BackSide, uniforms: U, vertexShader: 'varying vec3 vW, vA, vB; void main(){ vA = (modelMatrix*vec4(0.,.5,0.,1.)).xyz; vB = (modelMatrix*vec4(0.,-.5,0.,1.)).xyz; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
    fragmentShader: `uniform vec3 uCol; uniform vec2 uR, uFl; uniform float uT, uHaze, uFall, uSeed; uniform sampler2D uN; varying vec3 vW, vA, vB;
      void main(){ vec3 V = vW - cameraPosition; float end = length(V); V /= end; vec3 D = vB - vA; float L = length(D); D /= L; vec3 w0 = cameraPosition - vA; float b = dot(V, D), d = dot(V, w0), e = dot(D, w0), den = max(1.-b*b, 1e-3);
        float s = clamp((b*e-d)/den, 0., end); vec3 P = cameraPosition + s*V; float u = dot(P - vA, D), k = clamp(u/L, 0., 1.), r = mix(uR.x, uR.y, k); vec3 N = cross(V, D)/sqrt(den); vec3 O = P - vA - u*D; float x = length(O)/r; if (x >= 1.) discard;
        float body = 1.-x*x; body *= sqrt(body); float sn = sqrt(den), path = min(1./sn, 1.8)*smoothstep(.08, .55, sn), fall = pow(1.-k, uFall)*(.25+.75*exp(-1.6*k))*smoothstep(-.02, .015, u/L), fl = smoothstep(0., uFl.y, vW.y - uFl.x);
        float n1 = texture2D(uN, vec2(dot(O, N)/r*.2 + uSeed, uT*.012 + k*.05)).r, n2 = texture2D(uN, P.xy*.09 + P.zz*.05 + vec2(uT*.015, -uT*.01) + uSeed).g; float n = mix(1., (.35+1.3*n1)*(.4+1.2*n2), uHaze);
        gl_FragColor = vec4(uCol*body*path*fall*fl*n, 1.); ${TAIL} }` });
  const c = new T.CylinderGeometry(r0 * 1.02, r1 * 1.02, 1, 28, 1, false), o = new T.Mesh(c, m), D = new V3(); o.frustumCulled = false; o.renderOrder = 5;
  const aim = (a, b) => { a = v3(a); b = v3(b); D.subVectors(a, b); const L = D.length(); o.position.addVectors(a, b).multiplyScalar(.5); o.quaternion.setFromUnitVectors(UP, D.divideScalar(L)); o.scale.set(1, L, 1); U.uFl.value.y = fade ?? Math.max(.3, Math.abs(a.y - b.y) * .3); return o; }; aim(from, to);
  Object.assign(o.userData, { aim, r0, r1, at: t => { U.uT.value = t; return o; }, level: k => { U.uCol.value.copy(lin(color, intensity * k)); o.visible = k > .001; return o; }, ends: (a, b) => { o.updateWorldMatrix(true, false); a.set(0, .5, 0).applyMatrix4(o.matrixWorld); b.set(0, -.5, 0).applyMatrix4(o.matrixWorld); } }); return o;
}
// A real SpotLight, its visible beam and a glowing lamp in one group. power = brightness where it lands (like a DirectionalLight's intensity).
export function spot({ from = [0, 6, 0], to = [0, 0, 0], r1 = 1.6, r0 = .12, color = '#fff1d6', power = 4, beam = 1, haze = .5, shadow = false, mapSize = 1024, penumbra = .6, lamp = 6, spill = 1.15, ...rest } = {}) {
  const g = new T.Group(), L = new T.SpotLight(color, 1, 0, .5, penumbra, 2), b = makeBeam({ from, to, r0, r1, color, intensity: beam, haze, ...rest }), l = new T.Mesh(new T.CircleGeometry(r0 * .92, 20), new T.MeshBasicMaterial({ color: lin(color, lamp), side: T.DoubleSide })); g.add(L, L.target, b); if (lamp) g.add(l);
  if (shadow) { L.castShadow = true; L.shadow.mapSize.set(mapSize, mapSize); L.shadow.bias = -.0005; L.shadow.normalBias = .02; }
  let pw = power, lv = 1; const aim = (a, c) => { a = v3(a); c = v3(c); const d = a.distanceTo(c); L.position.copy(a); L.target.position.copy(c); L.angle = Math.min(1.5, Math.atan(r1 * spill / d)); L.intensity = pw * lv * d * d; if (shadow) { L.shadow.camera.near = Math.max(.1, d * .15); L.shadow.camera.far = d * 2; } b.userData.aim(a, c); l.position.copy(a).addScaledVector(c.clone().sub(a).normalize(), .01); l.lookAt(c); g.userData.d = d; return g; }; aim(from, to);
  Object.assign(g.userData, { light: L, beam: b, lamp: l, aim, at: t => { b.userData.at(t); return g; }, level: k => { lv = k; L.intensity = pw * k * g.userData.d ** 2; b.userData.level(k); l.material.color.copy(lin(color, Math.max(.05, lamp * k))); return g; } }); return g;
}

// Parallel soft shafts of sunlight. dir points AT the sun (same numbers as MOOD.day.dir). They land around the group's origin, spread over area = [x, z] metres.
export function makeSunShafts({ dir = [6, 9, 5], count = 7, length = 16, width = 1.2, color = '#ffe2b0', intensity = .35, area = [14, 14], floor = 0, seed = 3 } = {}) {
  const r = rng(seed), g = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(1, 1, 1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position); const a = new Float32Array(count * 4), b = new Float32Array(count * 2); for (let i = 0; i < count; i++) { a.set([((i + .2 + .6 * r()) / count - .5) * area[0], (r() - .5) * area[1], width * (.45 + 1.1 * r()), .45 + .55 * r()], i * 4); b.set([r(), .75 + .35 * r()], i * 2); }
  g.setAttribute('aS', new T.InstancedBufferAttribute(a, 4)); g.setAttribute('aQ', new T.InstancedBufferAttribute(b, 2)); g.instanceCount = count; const U = { uD: { value: v3(dir).normalize() }, uL: { value: length }, uCol: { value: lin(color, intensity) }, uT: { value: 0 }, uFl: { value: floor }, uN: { value: noiseTex() } };
  const m = glow({ side: T.DoubleSide, uniforms: U, vertexShader: 'attribute vec4 aS; attribute vec2 aQ; uniform vec3 uD; uniform float uL; varying vec3 vK; varying vec2 vP; varying float vY, vS; void main(){ float u = position.y+.5; vec3 p = (modelMatrix*vec4(aS.x, 0., aS.y, 1.)).xyz + uD*u*uL*aQ.y; vec3 V = p - cameraPosition, S = cross(uD, V); float l = length(S), sn = l/max(length(V), 1e-3); p += S/max(l, 1e-4)*position.x*aS.z*2.; vP = vec2(position.x*2., u); vY = p.y; vS = aQ.x; vK = vec3(aS.w*smoothstep(.1, .5, sn)); gl_Position = projectionMatrix*viewMatrix*vec4(p, 1.); }',
    fragmentShader: `uniform vec3 uCol; uniform float uT, uFl; uniform sampler2D uN; varying vec3 vK; varying vec2 vP; varying float vY, vS; void main(){ float b = max(0., 1.-vP.x*vP.x); b *= b; float n1 = texture2D(uN, vec2(vP.x*.18 + vS, uT*.01 + vP.y*.04)).r, n2 = texture2D(uN, vec2(vP.x*.1 + vS*3., vP.y*.5 - uT*.02)).g; gl_FragColor = vec4(uCol*vK*b*smoothstep(0., .22, vP.y)*smoothstep(1., .45, vP.y)*(.35+1.2*n1)*(.5+n2), 1.); ${TAIL} }` });
  const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; Object.assign(o.userData, { at: t => { U.uT.value = t; return o; }, level: k => { U.uCol.value.copy(lin(color, intensity * k)); o.visible = k > .001; return o; }, dir: d => { U.uD.value.copy(v3(d)).normalize(); return o; } }); return o;
}

// Backlight behind a subject: a fan of soft rays on one upright sheet facing +z, bottom edge at y = 0. source = where the rays start, in sheet units (x -1..1, y 0..1, may be outside).
export function makeGodCurtain({ width = 10, height = 6, color = '#ffd9a0', intensity = .8, source = [0, 1.05], rays = 9, spread = 1, seed = 0 } = {}) {
  const U = { uCol: { value: lin(color, intensity) }, uS: { value: new T.Vector4(source[0] * width / 2, source[1] * height, width / 2, height) }, uQ: { value: new T.Vector3(rays * .045, spread, (seed * .29) % 1) }, uT: { value: 0 }, uN: { value: noiseTex() } };
  const m = glow({ side: T.DoubleSide, uniforms: U, vertexShader: 'varying vec2 vP; uniform vec4 uS; void main(){ vP = vec2(position.x, position.y + uS.w*.5); gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `uniform vec3 uCol, uQ; uniform vec4 uS; uniform float uT; uniform sampler2D uN; varying vec2 vP; void main(){ vec2 d = vP - uS.xy; float r = length(d)/length(uS.zw), a = atan(d.x, -d.y); float n1 = texture2D(uN, vec2(a*uQ.x + uQ.z + uT*.004, uT*.013)).r, n2 = texture2D(uN, vec2(a*uQ.x*2.7 - uT*.006, .37 + r*.05 + uT*.008)).g; float ray = smoothstep(.25, .95, n1*.65 + n2*.45); vec2 e = vec2(abs(vP.x)/uS.z, vP.y/uS.w);
      float edge = smoothstep(1., .55, e.x)*smoothstep(0., .3, e.y)*smoothstep(1., .8, e.y), fan = smoothstep(1.55*uQ.y, .5*uQ.y, abs(a)); gl_FragColor = vec4(uCol*edge*fan*(.28*exp(-2.2*r) + ray*exp(-1.5*r) + .9*exp(-26.*r*r)), 1.); ${TAIL} }` });
  const o = new T.Mesh(new T.PlaneGeometry(width, height), m), g = new T.Group(); o.position.y = height / 2; o.renderOrder = 4; g.add(o); Object.assign(g.userData, { at: t => { U.uT.value = t; return g; }, level: k => { U.uCol.value.copy(lin(color, intensity * k)); g.visible = k > .001; return g; } }); return g;
}

// ---------------------------------------------------------------- air
// Floating motes in a box around the group's origin. beam = one makeBeam()/spot() or a list (up to 3): motes inside it light up, the others stay faint.
export function makeDust({ box = [6, 3, 6], count = 220, size = .012, color = '#fff0d0', intensity = 1.4, beam = null, outside = .12, drift = [.02, .012, .015], seed = 11 } = {}) {
  const r = rng(seed), g = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position); const a = new Float32Array(count * 4); for (let i = 0; i < a.length; i++) a[i] = r(); g.setAttribute('aS', new T.InstancedBufferAttribute(a, 4)); g.instanceCount = count;
  const beams = [].concat(beam || []).map(b => b.userData.beam || b).slice(0, 3), n = beams.length, U = { uBox: { value: v3(box) }, uT: { value: 0 }, uSize: { value: size }, uCol: { value: lin(color, intensity) }, uDr: { value: v3(drift) }, uOut: { value: n ? outside : 1 }, uA: { value: beams.map(() => new V3()) }, uB: { value: beams.map(() => new V3()) }, uBR: { value: beams.map(b => new T.Vector2(b.userData.r0, b.userData.r1)) } };
  const m = glow({ uniforms: U, vertexShader: `attribute vec4 aS; uniform vec3 uBox, uDr; uniform float uT, uSize, uOut; ${n ? `uniform vec3 uA[${n}], uB[${n}]; uniform vec2 uBR[${n}];` : ''} varying vec2 vP; varying float vK;
      void main(){ vec3 f = fract(aS.xyz + uDr*uT*(.5+aS.w)*vec3(aS.y>.5?1.:-1., 1., aS.x>.5?1.:-1.)), e = smoothstep(0., .1, f)*smoothstep(1., .9, f); vec3 p = (f-.5)*uBox + .05*vec3(sin(uT*.6+aS.w*40.), sin(uT*.43+aS.x*50.), cos(uT*.5+aS.y*45.)); vec4 w = modelMatrix*vec4(p, 1.); float lit = uOut;
        ${beams.map((_, i) => `{ vec3 D = uB[${i}]-uA[${i}]; float L = length(D); D /= L; vec3 o = w.xyz-uA[${i}]; float u = dot(o, D), k = u/L; lit += step(0., k)*step(k, 1.)*smoothstep(1.05, .5, length(o-u*D)/mix(uBR[${i}].x, uBR[${i}].y, k))*(1.2-.7*k); }`).join('')}
        float tw = .3+.7*pow(.5+.5*sin(uT*(.8+2.2*aS.w)+aS.x*60.), 2.); vec4 v = viewMatrix*w; float s = uSize*(.45+1.1*aS.w*aS.w), z = max(-v.z, .02), least = z*.0011/projectionMatrix[1][1]*2., s2 = max(s, least); vK = e.x*e.y*e.z*tw*lit*(s*s)/(s2*s2)*smoothstep(.1, .5, z); v.xy += position.xy*s2; vP = position.xy; gl_Position = projectionMatrix*v; }`,
    fragmentShader: `uniform vec3 uCol; varying vec2 vP; varying float vK; void main(){ float d = dot(vP, vP), a = max(0., 1.-d); gl_FragColor = vec4(uCol*vK*a*a, 1.); ${TAIL} }` });
  const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 7; Object.assign(o.userData, { at: t => { U.uT.value = t; beams.forEach((b, i) => b.userData.ends(U.uA.value[i], U.uB.value[i])); return o; }, level: k => { U.uCol.value.copy(lin(color, intensity * k)); o.visible = k > .001; return o; } }); return o.userData.at(0);
}

// Low mist: a few big soft sheets between y and y + height, thinner at the rim and right in front of the camera.
export function makeHaze({ y = .05, height = .5, color = '#cfd8e6', density = .3, size = 24, sheets = 2, speed = 1, scale = .07, seed = 0 } = {}) {
  const g = new T.Group(), U = []; for (let i = 0; i < sheets; i++) { const k = sheets > 1 ? i / (sheets - 1) : 0, u = { uCol: { value: lin(color) }, uD: { value: density * (1 - .45 * k) }, uT: { value: 0 }, uV: { value: new T.Vector4(size / 2, scale * (1 + .35 * i), i * .37 + seed * .13, speed) }, uN: { value: noiseTex() } };
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: u, vertexShader: 'varying vec3 vW; varying vec2 vP; void main(){ vP = position.xy; vec4 w = modelMatrix*vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }', fragmentShader: `uniform vec3 uCol; uniform float uD, uT; uniform vec4 uV; uniform sampler2D uN; varying vec3 vW; varying vec2 vP; void main(){ float r = length(vP)/uV.x; if (r > 1.) discard; vec2 q = vP*uV.y + uV.z, m = vec2(.011, .006)*uT*uV.w; float a = texture2D(uN, q + m).r*texture2D(uN, q*1.9 - m*1.4).g; vec3 V = vW - cameraPosition; float z = length(V); a = smoothstep(.12, .7, a)*smoothstep(1., .3, r)*smoothstep(1., 5., z)*smoothstep(0., .1, abs(V.y)/z); gl_FragColor = vec4(uCol, min(.85, a*uD*1.4)); ${TAIL} }` });
    const o = new T.Mesh(new T.PlaneGeometry(size, size), m); o.rotation.x = -Math.PI / 2; o.position.y = y + height * k; o.renderOrder = 3 + i; g.add(o); U.push(u); }
  Object.assign(g.userData, { at: t => { U.forEach(u => { u.uT.value = t; }); return g; }, level: k => { U.forEach((u, i) => { u.uD.value = density * k * (1 - .45 * (sheets > 1 ? i / (sheets - 1) : 0)); }); g.visible = k > .001; return g; } }); return g;
}

// Soft dark blob under a thing. size = metres or [x, z]. spots = extra dark patches [[x, z, w, d], ...] (up to 4), car: true puts one under each wheel of a kit car.
const WHEELS = [[.8, 1.7, .34, .5], [-.8, 1.7, .34, .5], [.76, -1.7, .44, .52], [-.76, -1.7, .44, .52]];
export function makeContactShadow({ size, strength = .7, soft = .55, color = '#000000', y = .004, spots = null, car = false } = {}) {
  if (car) spots = spots || WHEELS; size = size ?? (car ? [2.1, 5.5] : 2); const s = Array.isArray(size) ? size : [size, size], n = spots ? Math.min(4, spots.length) : 0, W = s[0] * 1.35, D = s[1] * 1.25;
  const U = { uCol: { value: lin(color) }, uK: { value: strength }, uS: { value: new T.Vector3(s[0] / 2, s[1] / 2, soft) }, uP: { value: (spots || []).slice(0, 4).map(p => new T.Vector4(...p)) } };
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: U, vertexShader: 'varying vec2 vP; void main(){ vP = vec2(position.x, -position.y); gl_Position = projectionMatrix*modelViewMatrix*vec4(position, 1.); }',
    fragmentShader: `uniform vec3 uCol, uS; uniform float uK; ${n ? `uniform vec4 uP[${n}];` : ''} varying vec2 vP; void main(){ vec2 q = abs(vP)/uS.xy; float d = pow(pow(q.x, 3.) + pow(q.y, 3.), 1./3.), a = smoothstep(1.2, 1.2-uS.z*1.2, d)*${n ? '.72' : '1.'}; ${n ? `for (int i=0;i<${n};i++){ vec2 e = (vP-uP[i].xy)/uP[i].zw; a = 1.-(1.-a)*(1.-.85*exp(-3.*dot(e, e))); }` : ''} gl_FragColor = vec4(uCol, a*uK); ${TAIL} }` });
  const o = new T.Mesh(new T.PlaneGeometry(W, D), m); o.rotation.x = -Math.PI / 2; o.position.y = y; o.renderOrder = 1; const g = new T.Group(); g.add(o); g.userData.level = k => { U.uK.value = strength * k; return g; }; return g;
}
