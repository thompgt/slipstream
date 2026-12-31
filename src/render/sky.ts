/**
 * The night, and the light that comes off it.
 *
 * Marina Bay is lit by some 1,600 floodlights on a truss, at several times the level of
 * an ordinary stadium, and everything beyond the fence is nearly black by
 * comparison. That contrast is the look of the race. It is approximated here by
 * one white key light standing in for the lamps overhead (it casts the only
 * shadow), a weak fill, and a small environment map holding rows of lamps, which
 * is what paint, carbon and a visor actually show at night: not a sky, but a
 * string of lights running along the bodywork.
 *
 * The dome is a gradient. Singapore's sky at 8pm is never black; the city lights
 * the haze from underneath, so the horizon is a dull brown-grey, the top is navy, and
 * what cloud there is shows as a dim orange underside.
 */

import * as THREE from 'three'
import { NOISE_GLSL } from './lampLight'

export const FLOOD = {
  /** Degrees above the horizon. High, so shadows are short and under the car. */
  elevation: 64,
  azimuth: 118,
  intensity: 4,
  /**
   * 5700K, which is what the circuit's lamps are and what the cameras are balanced
   * for. So white is white here, and it is the city beyond that looks orange.
   */
  colour: 0xfffdfa,
  /** Bounce from asphalt and concrete. Never zero, or shadows go black. */
  fill: 0.6,
  /** Strength of the lamp reflections. */
  environment: 0.9,
} as const

export const SKY = {
  zenith: 0x050914,
  horizon: 0x222a3a,
  /** City light on the haze, just above the skyline. */
  glow: 0x4d4038,
} as const

/** Unit vector from the scene toward the key light. */
export function floodDirection(): THREE.Vector3 {
  const elevation = THREE.MathUtils.degToRad(FLOOD.elevation)
  const azimuth = THREE.MathUtils.degToRad(FLOOD.azimuth)
  return new THREE.Vector3(
    Math.cos(elevation) * Math.sin(azimuth),
    Math.sin(elevation),
    Math.cos(elevation) * Math.cos(azimuth),
  )
}

const VERTEX = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize((modelMatrix * vec4(position, 1.0)).xyz - cameraPosition);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT = /* glsl */ `
  uniform vec3 zenith;
  uniform vec3 horizon;
  uniform vec3 glow;
  varying vec3 vDirection;
  ${NOISE_GLSL}
  void main() {
    float height = clamp(normalize(vDirection).y, 0.0, 1.0);
    vec3 sky = mix(horizon, zenith, pow(height, 0.4));
    sky += glow * exp(-height * 9.0) * 0.6;
    // Broken cloud, flat underneath: seen edge on near the horizon, where it closes up.
    vec2 at = vDirection.xz / (height + 0.09);
    float cloud = 0.55 * noise21(at * 1.3) + 0.3 * noise21(at * 2.9 + 7.0) + 0.15 * noise21(at * 6.3);
    cloud = smoothstep(0.42, 0.85, cloud) * smoothstep(0.0, 0.12, height);
    sky += glow * cloud * 0.34 * (1.0 - 0.6 * height);
    // One step of eight bits is a visible ring in a sky this dark.
    sky += (hash21(gl_FragCoord.xy) - 0.5) / 700.0;
    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

/** The dome. Drawn first, without depth, and moved onto the camera every frame. */
export function buildSky(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: new THREE.Color(SKY.zenith) },
      horizon: { value: new THREE.Color(SKY.horizon) },
      glow: { value: new THREE.Color(SKY.glow) },
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), material)
  mesh.renderOrder = -1
  mesh.frustumCulled = false
  mesh.name = 'sky'
  return mesh
}

/** What shiny things reflect: two rows of lamps over a dark street. */
export function buildReflections(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene()
  const add = (
    size: [number, number, number],
    at: [number, number, number],
    colour: number,
    strength: number,
  ): void => {
    const material = new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide })
    material.color.multiplyScalar(strength)
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material)
    mesh.position.set(...at)
    scene.add(mesh)
  }

  add([60, 30, 60], [0, 10, 0], 0x0a0c14, 1)
  add([60, 0.2, 60], [0, -1.5, 0], 0x3a3c40, 0.7)
  for (const side of [-1, 1]) {
    for (let i = -7; i <= 7; i++) add([1, 0.2, 0.7], [side * 6, 8.5, i * 4], 0xf6faff, 30)
    // The lit wall and boards either side of the road.
    add([0.2, 1.4, 56], [side * 9, -0.6, 0], 0xb9bcc2, 0.8)
    // A smear of city behind them.
    add([0.2, 5, 56], [side * 28, 3, 0], 0xc98a4a, 0.35)
  }

  const generator = new THREE.PMREMGenerator(renderer)
  const target = generator.fromScene(scene, 0.015)
  generator.dispose()
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.geometry.dispose()
      ;(object.material as THREE.Material).dispose()
    }
  })
  return target
}
