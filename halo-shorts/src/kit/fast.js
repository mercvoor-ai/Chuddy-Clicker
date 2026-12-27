// Cheaper lighting for every three.js material in the page (we render on a CPU). Import it before the first render; car.js does.
//  * soft shadows: five samples decide whether a pixel is fully lit or fully shaded, only the edge pays for the full 16-sample filter. Same look.
//  * no shadow lookup on surfaces that face away from the light.
//  * reflections: one blurred lookup instead of two, and none on matt surfaces (roughness above 0.78), which reuse the ambient lookup.
import { ShaderChunk as C } from 'three';
const swap = (name, a, b) => { if (C[name].includes(a)) C[name] = C[name].replace(a, b); else console.log('fast.js: three.js changed, skipped', name); };
if (!C.halo_fast) {
  C.halo_fast = '';
  const s = C.shadowmap_pars_fragment, i = s.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )'), j = s.indexOf('shadow = (', i), k = s.indexOf('#elif defined( SHADOWMAP_TYPE_VSM )', i);
  if (i > 0 && j > i && k > j) C.shadowmap_pars_fragment = s.slice(0, j) + `
      float sA = texture2DCompare( shadowMap, uv - texelSize, shadowCoord.z ) + texture2DCompare( shadowMap, uv + 2. * texelSize, shadowCoord.z ) + texture2DCompare( shadowMap, uv + vec2( 2. * dx, - dy ), shadowCoord.z ) + texture2DCompare( shadowMap, uv + vec2( - dx, 2. * dy ), shadowCoord.z ) + texture2DCompare( shadowMap, uv + f * texelSize, shadowCoord.z );
      if ( sA < .5 ) shadow = 0.; else if ( sA > 4.5 ) shadow = 1.; else ` + s.slice(j, k) + s.slice(k);
  swap('lights_fragment_begin', '( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ]', '( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0. ) ? getShadow( directionalShadowMap[ i ]');
  swap('cube_uv_reflection_fragment', 'float mipF = fract( mip );', 'mip = floor( mip + .5 ); float mipF = 0.;');
  swap('lights_fragment_maps', 'radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );', 'radiance += material.roughness > .78 ? iblIrradiance * RECIPROCAL_PI : getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );');
}
