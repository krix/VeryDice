// Material themes for the dice. A theme describes the base color, ink color and
// surface type (resin, glass, crystal, metal). Simply add your own themes here.
//
// The numbers are stored as a distance field (one texture per die type, shared by all
// themes). From it the shader computes color, roughness, metalness, engraving depth
// and glass transmission – with a sharp edge at every zoom level.
import * as THREE from 'three';
import { drawAtlas } from './faceAtlas.js';
import { maskToSdf } from './sdf.js';

export const THEMES = [
  { id: 'ivory', name: 'Ivory', body: '#efe5cf', ink: '#24201b', kind: 'resin', rough: 0.3 },
  { id: 'obsidian', name: 'Obsidian', body: '#121216', ink: '#d9b45f', kind: 'resin', rough: 0.22, inkMetal: true },
  // ruby crystal in a gem cut with a gilded serif engraving
  { id: 'ruby', name: 'Ruby Crystal', body: '#ff2414', deep: '#9e0010', ink: '#e8bd62', kind: 'crystal', cut: 'gem', font: 'serif', inkMetal: true },
  { id: 'sapphire', name: 'Sapphire Glass', body: '#2d63d8', ink: '#ffffff', kind: 'glass' },
  { id: 'jade', name: 'Jade', body: '#2f8a68', ink: '#f2ecd9', kind: 'resin', rough: 0.38 },
  { id: 'brass', name: 'Brass', body: '#d2a64e', ink: '#1d150a', kind: 'metal', rough: 0.3 },
  {
    id: 'mixed', name: 'Mixed Colors', kind: 'resin', rough: 0.28, ink: '#ffffff',
    perType: { d4: '#e0533d', d6: '#f0a430', d8: '#3faa5c', d10: '#2f86c9', d100: '#1f5f99', d12: '#7b4fc4', d20: '#c93f86' },
  },
];

const SDF_SCALE = 0.5;  // distance field at half atlas resolution: 4× faster, edges stay sharp
const SDF_SPREAD = 5;   // px in the downscaled atlas
const sdfCache = new Map();
const matCache = new Map();

/** Distance-field texture with the labels of a die type (created once per type and font). */
export function labelTexture(type, font = 'sans') {
  const key = `${type.id}|${font}`;
  if (!sdfCache.has(key)) {
    const mask = drawAtlas(type, '#ffffff', '#000000', font);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(mask.width * SDF_SCALE);
    canvas.height = Math.round(mask.height * SDF_SCALE);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(mask, 0, 0, canvas.width, canvas.height); // gray levels = edge coverage
    maskToSdf(canvas, SDF_SPREAD);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.NoColorSpace; // measurements, not colors
    t.anisotropy = 8;
    sdfCache.set(key, t);
  }
  return sdfCache.get(key);
}

// ── Shader extension ────────────────────────────────────────────────
const PARS = /* glsl */`
uniform vec3 uBody;
uniform vec3 uInk;
uniform vec2 uRough;   // body, engraving
uniform vec2 uMetal;   // body, engraving
uniform float uIor;
uniform vec3 uDeep;
// height profile of the engraving: body on top (1), text recessed (0), short slope at the edge
float engrave( float d ) { return smoothstep( 0.44, 0.56, d ); }
`;

function patchShader(shader, u) {
  Object.assign(shader.uniforms, u);
  let fs = shader.fragmentShader;
  fs = fs.replace('#include <common>', `#include <common>\n${PARS}`);
  fs = fs.replace('#include <map_fragment>', /* glsl */`
    float sdf = texture2D( map, vMapUv ).r;
    float aa = max( fwidth( sdf ) * 0.7, 1e-4 );     // edge width ≈ 1 screen pixel
    float inkMask = 1.0 - smoothstep( 0.5 - aa, 0.5 + aa, sdf );
    diffuseColor.rgb = mix( uBody, uInk, inkMask );
  `);
  fs = fs.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( uRough.x, uRough.y, inkMask );');
  fs = fs.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix( uMetal.x, uMetal.y, inkMask );');
  fs = fs.replace('#include <bumpmap_pars_fragment>',
    THREE.ShaderChunk.bumpmap_pars_fragment.replace(/texture2D\( bumpMap, ([^)]+) \)\.x/g, 'engrave( texture2D( bumpMap, $1 ).x )'));
  fs = fs.replace('#include <emissivemap_fragment>', /* glsl */`
    totalEmissiveRadiance *= 1.0 - inkMask;
    #if defined( CRYSTAL ) && defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )
    {
      // Sparkle in the crystal: light enters through a facet, is totally reflected at the
      // back facets and returns towards the viewer. Approximation: the refracted ray,
      // mirrored at the view direction, gathers light from the environment. Since every facet
      // is flat, each one glows with a different brightness – the typical mosaic of cut stones.
      // A fixed view axis instead of per-pixel view: each flat facet gets ONE shade,
      // just like real stones – no gradient across the face.
      vec3 V = normalize( mix( vec3( 0.0, 0.0, 1.0 ), normalize( vViewPosition ), 0.15 ) );
      vec3 Nn = normalize( normal );
      vec3 inside = refract( - V, Nn, 1.0 / uIor );
      vec3 back = reflect( inside, V );
      vec3 wDir = transformDirectionByInverseViewMatrix( back, viewMatrix );
      vec3 env = textureLod( envMap, envMapRotation * wDir, roughnessToMip( 0.2 ) ).rgb * 0.85;
      float lum = clamp( dot( env, vec3( 0.299, 0.587, 0.114 ) ), 0.0, 3.0 );
      // color range of a ruby: deep blood red → glowing red → orange, never white
      float k = smoothstep( 0.05, 1.6, lum );
      vec3 glow = mix( uDeep * 0.22, uBody * 1.05, smoothstep( 0.05, 0.6, k ) );
      // (colors in linear color space: vec3(1.0, 0.06, 0.008) is a glowing orange-red)
      glow = mix( glow, vec3( 1.2, 0.06, 0.008 ), smoothstep( 0.65, 1.0, k ) * 0.5 );
      totalEmissiveRadiance += glow * 0.55 * ( 1.0 - inkMask );
    }
    #endif
  `);
  fs = fs.replace('#include <transmission_fragment>',
    THREE.ShaderChunk.transmission_fragment.replace('material.transmission = transmission;', 'material.transmission = transmission * ( 1.0 - inkMask );'));
  shader.fragmentShader = fs;
}

/** Returns the (cached) material for a die type + theme. */
export function dieMaterial(type, theme) {
  const key = `${type.id}|${theme.id}`;
  if (matCache.has(key)) return matCache.get(key);

  const tex = labelTexture(type, theme.font);
  const tint = new THREE.Color(theme.perType?.[type.id] ?? theme.body);
  let body = tint, rough, metal, mat;

  if (theme.kind === 'crystal') {
    // Crystal: high refraction, dispersion, deep red in thick areas.
    // The gilded engraving is opaque (see transmission_fragment in the shader).
    body = tint;
    rough = [0.015, 0.22];
    metal = [0, 1];
    mat = new THREE.MeshPhysicalMaterial({
      transmission: 1,
      ior: 1.78,                         // like lead crystal/zirconia: strong refraction
      dispersion: 0.9,                   // color fringes at the facets
      thickness: type.size * 1.6,
      attenuationColor: new THREE.Color(theme.deep),
      attenuationDistance: type.size * 0.75,
      specularIntensity: 1,
      envMapIntensity: 0.55,              // subtle surface reflection, otherwise it looks like candy
      clearcoat: 0.25,
      clearcoatRoughness: 0.02,
      emissive: tint,
      emissiveIntensity: 0.05,
    });
    mat.defines.CRYSTAL = '';   // enables the facet sparkle in the shader
  } else if (theme.kind === 'glass') {
    body = tint.clone().lerp(new THREE.Color('#ffffff'), 0.1);
    rough = [0.06, 0.55];
    metal = [0, 0];
    mat = new THREE.MeshPhysicalMaterial({
      transmission: 0.88,
      // Glass glows from light scattering inside – rasterization can't capture that,
      // hence a slight self-illumination in the glass color (otherwise it looks almost black on felt)
      emissive: tint,
      emissiveIntensity: 0.22,
      thickness: type.size * 0.9,
      ior: 1.52,
      attenuationColor: tint,
      attenuationDistance: type.size * 4,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    });
  } else {
    rough = [theme.rough ?? 0.3, theme.inkMetal ? 0.3 : 0.75];
    metal = [theme.kind === 'metal' ? 1 : 0, theme.inkMetal ? 1 : 0];
    mat = new THREE.MeshPhysicalMaterial({
      clearcoat: theme.kind === 'metal' ? 0 : 0.6,
      clearcoatRoughness: 0.12,
    });
  }
  mat.map = tex;
  mat.bumpMap = tex;
  mat.bumpScale = 1.6;
  mat.roughness = 1;
  mat.metalness = 1;
  const uniforms = {
    uBody: { value: body },
    uInk: { value: new THREE.Color(theme.ink) },
    uRough: { value: new THREE.Vector2(...rough) },
    uMetal: { value: new THREE.Vector2(...metal) },
    uIor: { value: mat.ior ?? 1.5 },
    uDeep: { value: new THREE.Color(theme.deep ?? theme.body) },
  };
  mat.onBeforeCompile = (shader) => patchShader(shader, uniforms);
  mat.customProgramCacheKey = () => `dicework-sdf-${theme.kind}`;
  matCache.set(key, mat);
  return mat;
}

const innerCache = new Map();

/**
 * Back facets inside a crystal die: the same shape, only the inner sides
 * visible, reflective like the underside of a cut stone. The transparent
 * front refracts this image – creating real depth instead of a flat color.
 */
export function crystalInnerMaterial(theme) {
  if (!innerCache.has(theme.id)) {
    innerCache.set(theme.id, new THREE.MeshStandardMaterial({
      side: THREE.BackSide,
      color: new THREE.Color(theme.deep ?? theme.body),
      metalness: 1,
      roughness: 0.12,
      emissive: new THREE.Color(theme.body),
      emissiveIntensity: 0.12,
      envMapIntensity: 1.6,
    }));
  }
  return innerCache.get(theme.id);
}
