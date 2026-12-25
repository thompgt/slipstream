/**
 * Shapes with their light painted on, for buildings lit from the ground.
 *
 * Singapore's monuments are washed from below at night: brightest at the foot of a
 * wall and under a cornice, fading as it climbs. No light in the scene does that, and
 * one that did would cost more than all of them together. So the light is worked out
 * once, per corner, and baked into the vertex colours of an unlit mesh.
 */

import * as THREE from 'three'

export type Point = readonly [x: number, y: number, z: number]

/** Warm white: what nearly everything old here is lit with. */
export const LAMP = { warm: [1, 0.83, 0.6], white: [0.96, 0.98, 1] } as const

export type Tone = readonly [number, number, number]

export const tone = (hex: number, lamp: Tone = LAMP.warm, by = 1): Tone => {
  const c = new THREE.Color(hex)
  return [c.r * lamp[0] * by, c.g * lamp[1] * by, c.b * lamp[2] * by]
}

/** Collects painted faces and parts, and makes one mesh of them. */
export class Uplit {
  private positions: number[] = []
  private colours: number[] = []

  private corner(at: Point, colour: Tone, light: number): void {
    this.positions.push(at[0], at[1], at[2])
    this.colours.push(colour[0] * light, colour[1] * light, colour[2] * light)
  }

  /** Two triangles, `a` and `b` along the bottom and `c` and `d` above them. */
  quad(a: Point, b: Point, c: Point, d: Point, colour: Tone, low: number, high = low): void {
    this.corner(a, colour, low)
    this.corner(b, colour, low)
    this.corner(c, colour, high)
    this.corner(c, colour, high)
    this.corner(b, colour, low)
    this.corner(d, colour, high)
  }

  triangle(a: Point, b: Point, c: Point, colour: Tone, light: number): void {
    for (const at of [a, b, c]) this.corner(at, colour, light)
  }

  /** A ready-made shape, lit by height and by which way each face points. */
  add(
    source: THREE.BufferGeometry,
    colour: Tone,
    light: (y: number, normal: THREE.Vector3) => number,
  ): void {
    const part = source.index ? source.toNonIndexed() : source
    part.computeVertexNormals()
    const position = part.getAttribute('position')
    const normals = part.getAttribute('normal')
    const normal = new THREE.Vector3()
    for (let i = 0; i < position.count; i++) {
      normal.fromBufferAttribute(normals, i)
      const y = position.getY(i)
      this.corner([position.getX(i), y, position.getZ(i)], colour, light(y, normal))
    }
    if (part !== source) part.dispose()
    source.dispose()
  }

  mesh(name: string): THREE.Mesh {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colours, 3))
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    )
    mesh.name = name
    return mesh
  }
}

/** Light on a wall `y` up from lamps at `foot`, gone after a few multiples of `reach`. */
export const wash =
  (foot: number, reach: number, strength: number, rest = 0.06) =>
  (y: number, normal?: THREE.Vector3): number =>
    (rest + strength * Math.exp(-Math.max(y - foot, 0) / reach)) *
    // Tops are dark. A face turned to the road or the bay is a little brighter.
    (normal ? (normal.y > 0.6 ? 0.25 : 0.82 + 0.18 * normal.x - 0.12 * normal.z) : 1)
