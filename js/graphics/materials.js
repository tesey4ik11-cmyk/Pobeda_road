import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

const surfaces = new Map();
const loader = new T.TextureLoader();

function surfaceTextures(kind) {
  if (surfaces.has(kind)) return surfaces.get(kind);
  const load = (suffix) => {
    const texture = loader.load(`assets/textures/${kind}_detail_${suffix}.png`);
    texture.wrapS = texture.wrapT = T.RepeatWrapping;
    texture.anisotropy = 4;
    return texture;
  };
  const result = { normal: load('normal'), rough: load('rough') };
  if (kind === 'masonry') {
    result.normal.repeat.set(5, 5);
    result.rough.repeat.set(5, 5);
  }
  surfaces.set(kind, result);
  return result;
}

// Broad variation breaks up repeated close-up textures across the city.
export function applySurface(material, kind) {
  const maps = surfaceTextures(kind);
  material.normalMap = maps.normal;
  material.roughnessMap = maps.rough;
  material.roughness = 1;
  const strength = kind === 'asphalt' ? .5 : kind === 'grass' ? .45 : .32;
  material.normalScale.set(strength, strength);
  if (kind !== 'masonry') {
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSurfaceWorld;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurfaceWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vSurfaceWorld;
          float surfaceHash(vec2 p) {
            vec3 q = fract(vec3(p.xyx) * 0.1031);
            q += dot(q, q.yxz + 33.33);
            return fract((q.x + q.y) * q.z);
          }
          float surfaceNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(surfaceHash(i), surfaceHash(i + vec2(1.0, 0.0)), f.x),
              mix(surfaceHash(i + vec2(0.0, 1.0)), surfaceHash(i + vec2(1.0)), f.x), f.y);
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float variation = surfaceNoise(vSurfaceWorld.xz * 0.065) * 0.65
            + surfaceNoise(vSurfaceWorld.xz * 0.012) * 0.35;
          diffuseColor.rgb *= mix(0.84, 1.12, variation);`);
      if (kind === 'asphalt') {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <map_fragment>', T.ShaderChunk.map_fragment.replaceAll('vMapUv', '(vSurfaceWorld.xz / 8.0)'))
          .replace('#include <roughnessmap_fragment>', T.ShaderChunk.roughnessmap_fragment.replaceAll('vRoughnessMapUv', '(vSurfaceWorld.xz / 5.0)'))
          .replace('#include <normal_fragment_maps>', T.ShaderChunk.normal_fragment_maps.replaceAll('vNormalMapUv', '(vSurfaceWorld.xz / 5.0)'));
      }
    };
    material.customProgramCacheKey = () => `city-surface-${kind}`;
  }
  material.needsUpdate = true;
  return material;
}

export function applyRoadMarkings(material, style) {
  const compile = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    compile.call(material, shader);
    if (style === 'lane' || style === 'foot') return;
    const markings = `
      float across = vMapUv.x;
      float along = vMapUv.y * 10.0;
      float aa = max(fwidth(across), 0.001);
      float edge = 1.0 - smoothstep(0.012, 0.012 + aa, min(abs(across - 0.035), abs(across - 0.965)));
      float center = 1.0 - smoothstep(0.012, 0.012 + aa, abs(across - 0.5));
      float dash = 1.0 - smoothstep(2.8, 3.05, mod(along, 7.0));
      float mark = max(edge * 0.55, center * dash);
      ${style === 'avenue' ? 'mark = max(mark, 1.0 - smoothstep(0.009, 0.009 + aa, abs(abs(across - 0.5) - 0.026)));' : ''}
      ${style === 'divided' ? '' : 'mark *= 0.85;'}
      if (vMapUv.y < -1000.0) mark = 0.0;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.66, 0.64, 0.56), clamp(mark * 0.78, 0.0, 1.0));
    `;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', markings + '\n#include <color_fragment>');
  };
  material.customProgramCacheKey = () => `city-road-${style}`;
  return material;
}
