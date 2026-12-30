/**
 * The bay, and the city upside down in it.
 *
 * Still water at night has almost no colour of its own: everything seen in it is a
 * light somewhere else, pulled out into a streak by the ripples. The car's
 * reflections are no use for that. They are rows of lamps, they turn with the road,
 * and in water they were a brown smear that slid about as the car did.
 *
 * So the city is photographed once, at load, from the middle of the bay, and the
 * water looks its reflections up in that. Every lit window, the wheel and the lamps
 * are in it because they were in the photograph, and it costs nothing per frame but
 * the lookups. What moves (cars, people) is not in it, and from the road is not missed.
 */

import * as THREE from 'three'
import { NOISE_GLSL } from './lampLight'

/** Pixels along each side of the photograph. */
const SIZE = 512
/** How far off the city is taken to be where nothing tall says otherwise, m. */
export const SHORE = 650
/** Bearings round the horizon at which the distance to the skyline is kept. */
const BEARINGS = 256
/** Height it is photographed from, m: above the parapets, below the bridges' lamps. */
const HEIGHT = 5

const VERTEX = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  varying vec3 vWorld;
  void main() {
    vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
    vec4 mvPosition = viewMatrix * vec4(vWorld, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const FRAGMENT = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform samplerCube city;
  uniform vec3 middle;
  uniform float seconds;
  uniform sampler2D skyline;
  varying vec3 vWorld;
  ${NOISE_GLSL}

  // Metres along the ground from a point of the bay to the skyline, going one way. The
  // photograph was taken from the middle, so without this every point of the bay reflects
  // the same tower, and with one distance for all of it the reflections bend.
  float shoreFrom(vec2 from, vec2 way) {
    float before = 0.0;
    float gap = 1.0;
    for (int i = 1; i <= 26; i++) {
      float t = float(i) * 50.0;
      vec2 to = from + way * t;
      float left = texture2D(skyline, vec2(atan(to.x, to.y) / 6.2831853, 0.5)).r - length(to);
      if (left < 0.0) return mix(before, t, gap / (gap - left));
      before = t;
      gap = left;
    }
    return before;
  }

  void main() {
    vec3 sight = vWorld - cameraPosition;
    float far = length(sight);
    sight /= far;

    // Two sets of ripples crossing. Gone by the distance where they would shimmer.
    vec2 at = vWorld.xz;
    float a = noise21(at * 0.55 + vec2(seconds * 0.35, seconds * 0.2));
    float b = noise21(at * 1.7 - vec2(seconds * 0.5, -seconds * 0.4));
    float calm = 1.0 / (1.0 + far * 0.012);
    vec2 slope = (vec2(a, b) - 0.5) * 0.09 * calm;

    vec3 mirror = reflect(sight, normalize(vec3(slope.x, 1.0, slope.y)));
    mirror.y = abs(mirror.y);
    vec3 from = vWorld - middle;
    // Up the river the photograph is of the far side of the bridges. Stay inside it,
    // and look over them.
    float away = length(from);
    from *= min(1.0, ${(SHORE * 0.9).toFixed(1)} / max(away, 1.0));
    float lift = 0.09 * smoothstep(${(SHORE * 0.8).toFixed(1)}, ${SHORE.toFixed(1)}, away);
    vec2 flat_ = normalize(mirror.xz);
    float level = shoreFrom(from.xz, flat_);
    vec2 shore = from.xz + flat_ * level;
    float reach = level / max(length(mirror.xz), 1e-3);
    // Ripples too small to draw tip the reflection up and down far more than
    // sideways. That is what makes a lamp into a streak.
    vec3 light = vec3(0.0);
    float total = 0.0;
    for (int i = 0; i < 6; i++) {
      float share = 1.0 - float(i) / 7.0;
      float rise = max(from.y + (mirror.y + lift + float(i) * 0.035) * reach, 0.0);
      light += textureCube(city, vec3(shore.x, rise, shore.y)).rgb * share;
      total += share;
    }
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(-sight.y, 0.0), 5.0);
    // More than a mirror gives back: the photograph holds each lamp at the size of a pixel
    // and no brighter than it could store, and it is the lamps that make the streaks.
    vec3 colour = vec3(0.0025, 0.0045, 0.007) + light / total * fresnel * 1.5;
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export interface Water {
  mesh: THREE.Mesh
  /**
   * Photograph the scene from the middle of the water. Call once, when the scenery
   * is in place and the car is not.
   */
  reflect: (renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: THREE.Object3D) => void
  dispose: () => void
}

/**
 * @param middle Middle of the water, in the simulation's axes.
 * @param seconds Shared clock that moves the ripples.
 * @param distance How far the skyline is from the middle, m, at a bearing in the same axes.
 */
export function buildWater(
  shores: readonly (readonly { x: number; z: number }[])[],
  middle: { x: number; z: number },
  seconds: THREE.IUniform<number>,
  distance: (bearing: number) => number,
): Water {
  const shapes = shores.map(
    (shore) => new THREE.Shape(shore.map(({ x, z }) => new THREE.Vector2(x, -z))),
  )
  // The renderer's x runs the other way. See `stage` in `renderer.ts`.
  const eye = new THREE.Vector3(-middle.x, HEIGHT, middle.z)
  const raw = Array.from({ length: BEARINGS }, (_, i) =>
    distance(-((i + 0.5) / BEARINGS) * Math.PI * 2),
  )
  // Eased from one tower to the next, or the water tears where the distance jumps.
  const eased = raw.map((_, i) => {
    let sum = 0
    for (let k = -2; k <= 2; k++) sum += raw[(i + k + BEARINGS) % BEARINGS]!
    return sum / 5
  })
  const skyline = new THREE.DataTexture(
    new Uint16Array(eased.map((d) => THREE.DataUtils.toHalfFloat(d))),
    BEARINGS,
    1,
    THREE.RedFormat,
    THREE.HalfFloatType,
  )
  skyline.wrapS = THREE.RepeatWrapping
  skyline.magFilter = skyline.minFilter = THREE.LinearFilter
  skyline.needsUpdate = true
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      city: { value: null },
      middle: { value: eye },
      seconds,
      skyline: { value: skyline },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    fog: true,
  })
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2), material)
  mesh.position.y = -0.1
  mesh.name = 'bay'

  let photograph: THREE.WebGLCubeRenderTarget | null = null
  return {
    mesh,
    reflect(renderer, scene, sky) {
      photograph?.dispose()
      photograph = new THREE.WebGLCubeRenderTarget(SIZE, {
        // As in `glow.ts`: brighter than white fits, in half the memory.
        type: THREE.UnsignedInt101111Type,
        format: THREE.RGBFormat,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
      })
      const camera = new THREE.CubeCamera(1, 4500, photograph)
      camera.position.copy(eye)
      const stood = sky.position.clone()
      const size = sky.scale.x
      // The dome is a metre across and rides the camera, inside this near plane.
      sky.position.copy(eye)
      sky.scale.setScalar(10)
      mesh.visible = false
      camera.update(renderer, scene)
      mesh.visible = true
      sky.scale.setScalar(size)
      sky.position.copy(stood)
      material.uniforms.city!.value = photograph.texture
    },
    dispose() {
      photograph?.dispose()
      skyline.dispose()
    },
  }
}
