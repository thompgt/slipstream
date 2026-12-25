/**
 * Light from the circuit's lamps, for things that stand beside the road.
 *
 * The scene has one key light, and it is placed for the car. Anything behind the fence
 * is really lit from the road side, by a row of projectors eleven metres up that point
 * down and away from it: bright towards the track, dark on top and behind. This works
 * that out per vertex, so it costs less than a real light would.
 *
 * Every instance carries `toRoad`: the way to the road in x and z, and how much light
 * reaches it. A geometry may also have `part`, 1 where the instance's own colour goes
 * (a shirt, a car's body) and 0 where the vertex colour stays (skin, tyres).
 */

import * as THREE from 'three'

const LIT = /* glsl */ `
  #include <color_vertex>
  {
    vec3 facing = normalize(mat3(instanceMatrix) * normal);
    vec3 at = (instanceMatrix * vec4(position, 1.0)).xyz;
    #ifdef PARTS
      vColor.rgb = color * mix(vec3(1.0), instanceColor, part);
    #endif
    float turned = clamp((dot(facing, normalize(vec3(toRoad.x, LAMPS_UP, toRoad.y))) + 0.45) / 1.45, 0.0, 1.0);
    float reach = exp(-max(at.y - 9.0, 0.0) / FADE);
    vec3 night = vec3(0.075, 0.085, 0.11) * (0.6 + 0.4 * facing.y);
    vColor.rgb *= night + vec3(1.0, 0.99, 0.975) * toRoad.z * turned * reach;
  }
`

export interface Floodlit {
  /** The geometry has `part`, and the instances have colours. */
  parts?: boolean
  /** How far above the horizon the light comes from, as a slope. */
  up?: number
  /** Metres for the light to fall away above lamp height. */
  fade?: number
  /** GLSL run after `begin_vertex`, and what it needs declared. */
  move?: { declare: string; run: string; uniforms: Record<string, THREE.IUniform> }
}

export function floodlit(
  parameters: THREE.MeshBasicMaterialParameters,
  { parts = false, up = 0.12, fade = 4.5, move }: Floodlit = {},
): THREE.MeshBasicMaterial {
  const material = new THREE.MeshBasicMaterial({ ...parameters, vertexColors: true })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, move?.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        ${parts ? '#define PARTS\n attribute float part;' : ''}
        #define LAMPS_UP ${up.toFixed(3)}
        #define FADE ${fade.toFixed(3)}
        attribute vec3 toRoad;
        ${move?.declare ?? ''}`,
      )
      .replace('#include <color_vertex>', LIT)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${move?.run ?? ''}`)
  }
  material.customProgramCacheKey = () => `floodlit ${parts} ${up} ${fade} ${move?.run ?? ''}`
  return material
}

/** What `toRoad` is for something on `side` of a road running along `heading`. */
export const roadLight = (
  heading: number,
  side: number,
  strength: number,
): [number, number, number] => [-side * Math.cos(heading), side * Math.sin(heading), strength]
