/**
 * The streets beyond the fence: lamps, and traffic going past under them.
 *
 * From the road they are glimpses between buildings and across the water, so a street is
 * a flat ribbon and everything on it is drawn by its shader: a pool of light under each
 * lamp, and pairs of headlights or tail lights sliding along the lanes. A few thousand
 * triangles, and nothing to update but a clock.
 */

import * as THREE from 'three'
import { NOISE_GLSL } from './lampLight'
import { STREETS } from './streetSurvey'

const LANE = 3.3
/** Between one lamp and the next, m. */
const LAMPS = 36
const LAMP_HEIGHT = 9
/** Longest piece a street is cut into, so it can stop where something is in the way, m. */
const PIECE = 24

const ROAD_VERTEX = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  attribute vec4 lane;
  attribute vec2 way;
  varying vec4 vLane;
  varying float vFacing;
  void main() {
    vLane = lane;
    vec4 world = modelMatrix * vec4(position, 1.0);
    // Going away from the camera shows tail lights, coming towards it headlights.
    vFacing = dot(normalize((modelMatrix * vec4(way.x, 0.0, way.y, 0.0)).xyz), normalize(world.xyz - cameraPosition));
    vec4 mvPosition = viewMatrix * world;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const ROAD_FRAGMENT = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  uniform float seconds;
  // Metres along, metres across from the left, lanes, and one way or two.
  varying vec4 vLane;
  varying float vFacing;
  ${NOISE_GLSL}

  void main() {
    float across = vLane.y / ${LANE.toFixed(1)};
    float number = floor(across);
    float onward = vLane.w > 0.5 || number < vLane.z * 0.5 ? 1.0 : -1.0;

    float under = abs(fract(vLane.x / ${LAMPS.toFixed(1)}) - 0.5) * 2.0;
    vec3 colour = vec3(0.021, 0.019, 0.017) * (0.35 + 1.5 * (1.0 - under) * (1.0 - under));
    float line = smoothstep(0.46, 0.49, abs(fract(across) - 0.5)) * step(0.5, fract(vLane.x / 8.0));
    colour += line * 0.02;

    float speed = 9.0 + 5.0 * hash21(vec2(number, vLane.z * 3.0));
    float along = vLane.x * onward - seconds * speed;
    float slot = floor(along / 19.0);
    float there = step(0.45, hash21(vec2(slot, number + vLane.z * 7.0)));
    // Metres from the nose of the car in this slot, and from the middle of its lane.
    vec2 at = vec2(fract(along / 19.0) * 19.0 - 9.5, (fract(across) - 0.5) * ${LANE.toFixed(1)});
    float body = step(abs(at.x), 2.2) * step(abs(at.y), 0.9);
    colour = mix(colour, vec3(0.012), body * there);

    bool leaving = vFacing * onward > 0.0;
    float end = leaving ? -2.1 : 2.1;
    vec2 lamp = vec2(at.x - end, abs(at.y) - 0.62);
    // Far off a lamp is less than a pixel. Let it grow, and dim by as much.
    float px = max(fwidth(vLane.x), fwidth(vLane.y));
    float size = max(0.24, px * 0.5);
    float glow = exp(-dot(lamp, lamp) / (size * size)) * min(1.0, 0.24 / size * 2.5);
    colour += (leaving ? vec3(1.6, 0.05, 0.02) : vec3(2.6, 2.5, 2.3)) * glow * there;
    if (!leaving) {
      // What the headlights throw on the road in front.
      vec2 beam = vec2(max(at.x - 2.2, 0.0) / 6.0, at.y / 1.4);
      colour += vec3(0.09, 0.085, 0.075) * exp(-dot(beam, beam)) * step(2.2, at.x) * there;
    }
    gl_FragColor = vec4(colour, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

const LAMP_VERTEX = /* glsl */ `
  #include <common>
  #include <fog_pars_vertex>
  uniform float tall;
  varying float vShare;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    // Half a metre of lamp, but never less than a pixel and a half of it, or they crawl.
    float size = 0.55 * projectionMatrix[1][1] * tall * 0.5 / -mvPosition.z;
    gl_PointSize = clamp(size, 1.5, 9.0);
    vShare = clamp(size / 1.5, 0.3, 1.0);
    #include <fog_vertex>
  }
`

const LAMP_FRAGMENT = /* glsl */ `
  #include <common>
  #include <fog_pars_fragment>
  varying float vShare;
  void main() {
    if (length(gl_PointCoord - 0.5) > 0.5) discard;
    gl_FragColor = vec4(vec3(3.0, 2.35, 1.5) * vShare, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

/**
 * @param seconds Shared clock that moves the traffic.
 * @param promenade Lamps along the water.
 * @param blocked True where there can be no street: the circuit, water and buildings.
 */
export function buildStreets(
  seconds: THREE.IUniform<number>,
  promenade: readonly { x: number; z: number }[],
  blocked: (x: number, z: number) => boolean,
): THREE.Object3D[] {
  const positions: number[] = []
  const lanes: number[] = []
  const ways: number[] = []
  const lamps: number[] = []

  for (const [count, oneWay, path] of STREETS) {
    const half = (count * LANE) / 2
    let along = 0
    let nextLamp = LAMPS / 2
    for (let i = 0; i + 3 < path.length; i += 2) {
      const [ax, az, bx, bz] = path.slice(i, i + 4) as [number, number, number, number]
      const long = Math.hypot(bx - ax, bz - az)
      if (long < 0.5) continue
      const [wx, wz] = [(bx - ax) / long, (bz - az) / long]
      const pieces = Math.ceil(long / PIECE)
      for (let k = 0; k < pieces; k++) {
        const [from, to] = [(long * k) / pieces, (long * (k + 1)) / pieces]
        const middle = (from + to) / 2
        if (blocked(ax + wx * middle, az + wz * middle)) continue
        const corner = (t: number, side: number): void => {
          // The left of the way it is going: `z` ahead has `x` to the right.
          positions.push(ax + wx * t + wz * half * side, -0.05, az + wz * t - wx * half * side)
          lanes.push(along + t, half * (side + 1), count, oneWay)
          ways.push(wx, wz)
        }
        corner(from, -1)
        corner(to, -1)
        corner(to, 1)
        corner(from, -1)
        corner(to, 1)
        corner(from, 1)
        for (; nextLamp < along + to; nextLamp += LAMPS) {
          const t = nextLamp - along
          if (t < from) continue
          const side = half + 0.8
          lamps.push(ax + wx * t - wz * side, LAMP_HEIGHT, az + wz * t + wx * side)
        }
      }
      along += long
      while (nextLamp < along) nextLamp += LAMPS
    }
  }

  for (const { x, z } of promenade) lamps.push(x, 4, z)

  const fog = THREE.UniformsUtils.clone(THREE.UniformsLib.fog)
  const road = new THREE.BufferGeometry()
  road.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  road.setAttribute('lane', new THREE.Float32BufferAttribute(lanes, 4))
  road.setAttribute('way', new THREE.Float32BufferAttribute(ways, 2))
  const streets = new THREE.Mesh(
    road,
    new THREE.ShaderMaterial({
      uniforms: { ...fog, seconds },
      vertexShader: ROAD_VERTEX,
      fragmentShader: ROAD_FRAGMENT,
      fog: true,
      side: THREE.DoubleSide,
      // A hand's breadth above the ground, which a mile away is nothing at all.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
    }),
  )
  streets.name = 'streets'

  const points = new THREE.BufferGeometry()
  points.setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3))
  const tall = { value: 1080 }
  const lights = new THREE.Points(
    points,
    new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), tall },
      vertexShader: LAMP_VERTEX,
      fragmentShader: LAMP_FRAGMENT,
      fog: true,
    }),
  )
  const size = new THREE.Vector2()
  lights.onBeforeRender = (renderer) => {
    tall.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y
  }
  lights.name = 'streetLamps'
  return [streets, lights]
}
