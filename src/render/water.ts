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
/** How far off the city is taken to be when working out what a point reflects, m. */
const SHORE = 650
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
  varying vec3 vWorld;
  ${NOISE_GLSL}

  // What lies along a ray from here, in a photograph taken from the middle: follow
  // the ray to the shore first, or every point of the bay reflects the same tower.
  vec3 seen(vec3 way) {
    vec3 from = vWorld - middle;
    // Up the river the photograph is of the far side of the bridges. Stay inside it,
    // and look over them.
    float away = length(from);
    from *= min(1.0, ${(SHORE * 0.5).toFixed(1)} / max(away, 1.0));
    way = normalize(way + vec3(0.0, 0.09 * smoothstep(${(SHORE * 0.45).toFixed(1)}, ${(SHORE * 0.65).toFixed(1)}, away), 0.0));
    float b = dot(from, way);
    float reach = -b + sqrt(max(b * b - dot(from, from) + ${(SHORE * SHORE).toFixed(1)}, 0.0));
    return textureCube(city, from + way * max(reach, 1.0)).rgb;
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
    // Ripples too small to draw tip the reflection up and down far more than
    // sideways. That is what makes a lamp into a streak.
    vec3 light = vec3(0.0);
    float total = 0.0;
    for (int i = 0; i < 6; i++) {
      float share = 1.0 - float(i) / 7.0;
      light += seen(normalize(mirror + vec3(0.0, float(i) * 0.035, 0.0))) * share;
      total += share;
    }
    float fresnel = 0.02 + 0.98 * pow(1.0 - max(-sight.y, 0.0), 5.0);
    vec3 colour = vec3(0.0025, 0.0045, 0.007) + light / total * fresnel * 0.8;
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
 */
export function buildWater(
  shores: { x: number; z: number }[][],
  middle: { x: number; z: number },
  seconds: THREE.IUniform<number>,
): Water {
  const shapes = shores.map(
    (shore) => new THREE.Shape(shore.map(({ x, z }) => new THREE.Vector2(x, -z))),
  )
  // The renderer's x runs the other way. See `stage` in `renderer.ts`.
  const eye = new THREE.Vector3(-middle.x, HEIGHT, middle.z)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      city: { value: null },
      middle: { value: eye },
      seconds,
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
    dispose: () => photograph?.dispose(),
  }
}
