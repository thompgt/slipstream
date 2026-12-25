/**
 * People, as solid figures.
 *
 * Each is a couple of dozen triangles with smooth normals: enough for a head, sloping
 * shoulders, arms and knees that catch the light separately, which is all that can be
 * seen of anybody from a car. Colours are baked into the vertices; `part` marks the
 * shirt, which each instance may colour for itself.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { floodlit } from './floodlit'

export type Rgb = readonly [number, number, number]

/** A closed or open tapered tube through rings: [y, forward, half width, half depth]. */
export function lathe(
  rings: readonly (readonly [y: number, z: number, wide: number, deep: number])[],
  sides: number,
): THREE.BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  rings.forEach(([y, z, wide, deep], r) => {
    for (let k = 0; k < sides; k++) {
      const angle = ((k + 0.5) / sides) * Math.PI * 2
      positions.push(Math.cos(angle) * wide, y, z + Math.sin(angle) * deep)
      if (r === 0) continue
      const [a, b] = [(r - 1) * sides + k, (r - 1) * sides + ((k + 1) % sides)]
      if (rings[r - 1]![2] > 0) indices.push(a, a + sides, b)
      if (wide > 0) indices.push(b, a + sides, b + sides)
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** A limb from one point to another. */
function limb(from: Rgb, to: Rgb, thick: number, thin: number, sides = 3): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from)
  const way = new THREE.Vector3(...to).sub(a)
  return lathe(
    [
      [0, 0, thick, thick],
      [way.length(), 0, thin, thin],
    ],
    sides,
  )
    .applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        way.clone().normalize(),
      ),
    )
    .translate(a.x, a.y, a.z)
}

/** Paint a part, say whether it is the instance's to colour, and how it may move. */
export function dressed(
  source: THREE.BufferGeometry,
  colour: Rgb,
  { part = 0, wave }: { part?: number; wave?: (y: number) => number } = {},
): THREE.BufferGeometry {
  const geometry = source
  geometry.deleteAttribute('uv')
  const position = geometry.getAttribute('position')
  const count = position.count
  const colours = new Float32Array(count * 3)
  const waves = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    colours.set(colour, i * 3)
    waves[i] = wave ? wave(position.getY(i)) : 0
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  geometry.setAttribute('part', new THREE.BufferAttribute(new Float32Array(count).fill(part), 1))
  geometry.setAttribute('wave', new THREE.BufferAttribute(waves, 1))
  if (!geometry.index) {
    geometry.setIndex(Array.from({ length: count }, (_, i) => i))
  }
  return geometry
}

export const linear = (hex: number | string): Rgb => {
  const c = new THREE.Color(hex)
  return [c.r, c.g, c.b]
}

export interface Look {
  shirt: Rgb
  skin: Rgb
  hair: Rgb
}

const TROUSERS = linear(0x23262e)

/**
 * Only the sides that can be seen from in front (+z). Nobody is ever behind a
 * grandstand, and the backs are half of what a crowd would cost.
 */
function facing(whole: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = whole.getAttribute('position')
  const index = whole.getIndex()!
  const kept: number[] = []
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < index.count; i += 3) {
    const corners = [index.getX(i), index.getX(i + 1), index.getX(i + 2)] as const
    a.fromBufferAttribute(p, corners[0])
    b.fromBufferAttribute(p, corners[1]).sub(a)
    c.fromBufferAttribute(p, corners[2]).sub(a)
    if (b.cross(c).normalize().z > 0) kept.push(...corners)
  }
  return whole.setIndex(kept)
}

/** Sitting on a step at y 0, facing -x, about 0.95m to the top of the head. */
export function sitting(look: Look): THREE.BufferGeometry {
  // Built facing +z, which is easier to think about, then turned.
  const body = mergeGeometries([
    dressed(
      lathe(
        [
          [0.02, 0, 0.17, 0.12],
          [0.46, 0.03, 0.22, 0.12],
          [0.58, 0.03, 0.07, 0.06],
        ],
        5,
      ),
      look.shirt,
    ),
    dressed(
      lathe(
        [
          [0.54, 0.045, 0.075, 0.085],
          [0.72, 0.05, 0.105, 0.115],
        ],
        5,
      ),
      look.skin,
    ),
    dressed(
      lathe(
        [
          [0.7, 0.035, 0.108, 0.118],
          [0.79, 0.035, 0.08, 0.09],
          [0.82, 0.035, 0, 0],
        ],
        5,
      ),
      look.hair,
    ),
    dressed(limb([0.09, 0.09, 0], [0.11, 0.12, 0.42], 0.09, 0.07), TROUSERS),
    dressed(limb([-0.09, 0.09, 0], [-0.11, 0.12, 0.42], 0.09, 0.07), TROUSERS),
    // Hands on knees, until something happens.
    ...[-1, 1].map((side) =>
      dressed(limb([side * 0.2, 0.48, 0.02], [side * 0.13, 0.16, 0.32], 0.055, 0.045), look.shirt, {
        wave: (y) => (y < 0.3 ? 1 : 0),
      }),
    ),
  ])
  return facing(body).rotateY(-Math.PI / 2)
}

/** Standing at y 0, facing +z, 1.78m. The shirt is the instance's own colour. */
export function standing(): THREE.BufferGeometry {
  const white: Rgb = [1, 1, 1]
  const skin = linear(0xb58363)
  return mergeGeometries([
    dressed(
      lathe(
        [
          [0.88, 0, 0.17, 0.115],
          [1.12, 0, 0.165, 0.115],
          [1.4, 0, 0.225, 0.125],
          [1.49, 0, 0.14, 0.09],
          [1.53, 0, 0.06, 0.06],
        ],
        6,
      ),
      white,
      { part: 1 },
    ),
    dressed(
      lathe(
        [
          [1.49, 0.01, 0.055, 0.06],
          [1.59, 0.02, 0.078, 0.095],
          [1.69, 0.015, 0.082, 0.1],
        ],
        6,
      ),
      skin,
    ),
    // A cap, in the team's colour.
    dressed(
      lathe(
        [
          [1.67, 0.04, 0.095, 0.15],
          [1.7, 0.005, 0.092, 0.112],
          [1.77, 0, 0.065, 0.08],
          [1.79, 0, 0, 0],
        ],
        6,
      ),
      white,
      { part: 1 },
    ),
    ...[-1, 1].flatMap((side) => [
      dressed(limb([side * 0.095, 0.92, 0], [side * 0.11, 0.06, 0.01], 0.1, 0.06, 4), TROUSERS),
      dressed(
        new THREE.BoxGeometry(0.1, 0.08, 0.27).translate(side * 0.11, 0.04, 0.05),
        [0.01, 0.01, 0.012],
      ),
      dressed(limb([side * 0.23, 1.43, 0], [side * 0.29, 1.13, 0.04], 0.062, 0.05, 4), white, {
        part: 1,
      }),
      dressed(limb([side * 0.29, 1.14, 0.04], [side * 0.22, 0.95, 0.24], 0.045, 0.04, 4), skin),
    ]),
  ])
}

export interface Standing {
  x: number
  y: number
  z: number
  /** Way they face, radians, as a car's heading. */
  heading: number
  shirt: number
  light: [number, number, number]
}

/** Seconds, for anything here that moves. */
export const clock: THREE.IUniform<number> = { value: 0 }

/** Solid things that each have a colour of their own: crews, marshals, parked cars. */
export function painted(
  name: string,
  shape: THREE.BufferGeometry,
  places: readonly Standing[],
  sway = false,
): THREE.InstancedMesh {
  const material = floodlit(
    { side: THREE.FrontSide },
    {
      parts: true,
      up: 0.5,
      ...(sway && {
        move: {
          declare: 'uniform float clock;',
          uniforms: { clock },
          run: /* glsl */ `
            {
              float own = fract(sin(instanceMatrix[3].x * 12.9 + instanceMatrix[3].z * 78.2) * 437.5) * 6.28;
              float lean = 0.02 * sin(clock * 0.9 + own) * transformed.y;
              transformed.x += lean;
              transformed.z += 0.6 * lean * sin(own * 3.0);
            }`,
        },
      }),
    },
  )
  const mesh = new THREE.InstancedMesh(shape, material, places.length)
  const light = new Float32Array(places.length * 3)
  const up = new THREE.Vector3(0, 1, 0)
  const colour = new THREE.Color()
  places.forEach((place, i) => {
    mesh.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(place.x, place.y, place.z),
        new THREE.Quaternion().setFromAxisAngle(up, place.heading),
        new THREE.Vector3(1, 1, 1),
      ),
    )
    mesh.setColorAt(i, colour.setHex(place.shirt))
    light.set(place.light, i * 3)
  })
  shape.setAttribute('toRoad', new THREE.InstancedBufferAttribute(light, 3))
  mesh.name = name
  return mesh
}
