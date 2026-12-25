/**
 * The race's own village in the park: white peaked tents along the footpaths, and the
 * stage on the Padang with its screens and beams.
 *
 * All of it is put up for one week, so none of it is on a map. That it is there, and
 * roughly where, is well known; every size and position here is a guess.
 */

import * as THREE from 'three'
import type { TrackData } from '../track/spline'
import { sampleAt } from './paint'
import { limited } from './pieces'
import { offsetPoint, wallAt } from './trackside'
import { LAMP, Uplit, tone, type Point, type Tone } from './uplit'

const TENT = 5
/** Rows of tents: from and to, m from the line, and how far behind the wall. */
const ROWS: readonly (readonly [from: number, to: number, side: 1 | -1, behind: number])[] = [
  [1932, 1996, -1, 15],
  [2500, 2560, -1, 17],
  [3262, 3412, -1, 16],
]
/** Middle of the stage and the way it looks. */
const STAGE = { x: -1245, z: -58, heading: 0.64 } as const

export function buildPark(
  track: TrackData,
  taken: (x: number, z: number) => boolean,
): THREE.Object3D[] {
  const out = new Uplit()
  const canvas = tone(0xf0eee6)
  const inside = tone(0xffdfae)
  for (const [from, to, side, behind] of ROWS) {
    for (let at = from; at < to; at += TENT + 0.4) {
      const s = sampleAt(track, at)
      const [x, z] = offsetPoint(s, wallAt(s, side) + side * behind)
      if (taken(x, z)) continue
      const [c, n] = [Math.cos(s.heading), Math.sin(s.heading)]
      const put = (u: number, y: number, v: number): Point => [
        x + c * u + n * v,
        y,
        z - n * u + c * v,
      ]
      const h = TENT / 2
      const corners = [
        [-h, -h],
        [h, -h],
        [h, h],
        [-h, h],
      ] as const
      corners.forEach(([u, v], i) => {
        const [p, q] = corners[(i + 1) % 4]!
        // Peaked, and hollowed on the way up, as stretched cloth is.
        const waist = 0.42
        out.quad(
          put(u, 2.6, v),
          put(p, 2.6, q),
          put(u * waist, 3.5, v * waist),
          put(p * waist, 3.5, q * waist),
          canvas,
          0.62,
          0.45,
        )
        out.triangle(
          put(u * waist, 3.5, v * waist),
          put(p * waist, 3.5, q * waist),
          put(0, 5, 0),
          canvas,
          0.34,
        )
        out.quad(put(u, 2.2, v), put(p, 2.2, q), put(u, 2.6, v), put(p, 2.6, q), canvas, 0.8)
        out.quad(
          put(u, 0, v),
          put(u * 0.95, 0, v * 0.95),
          put(u, 2.2, v),
          put(u * 0.95, 2.2, v * 0.95),
          canvas,
          0.5,
        )
      })
      // Lit from within: the back wall, the counter, and what is on it.
      const back = side * h
      out.quad(
        put(back, 0, -h),
        put(back, 0, h),
        put(back, 2.2, -h),
        put(back, 2.2, h),
        inside,
        0.42,
        0.7,
      )
      const front = -side * h * 0.7
      out.quad(
        put(front, 0, -h),
        put(front, 0, h),
        put(front, 1, -h),
        put(front, 1, h),
        tone(0x9a2222),
        0.6,
      )
    }
  }

  const { x, z, heading } = STAGE
  const box = (
    size: readonly [number, number, number],
    at: readonly [number, number, number],
    colour: Tone,
    light: number,
  ): void =>
    out.add(
      new THREE.BoxGeometry(...size)
        .translate(...at)
        .rotateY(heading)
        .translate(x, 0, z),
      colour,
      () => light,
    )
  const steel = tone(0x8f969c, LAMP.white)
  box([44, 2, 18], [0, 1, 0], [0.02, 0.02, 0.03], 1)
  box([48, 1.4, 20], [0, 19, 0], [0.03, 0.03, 0.045], 1)
  for (const u of [-22, -11, 11, 22]) box([0.8, 18, 0.8], [u, 9.5, 8.6], steel, 0.4)
  box([22, 12, 0.4], [0, 9, -7], [0.3, 0.08, 0.75], 1.1)
  for (const u of [-28, 28]) {
    box([10, 14, 0.6], [u, 10, 7], [0.1, 0.34, 0.9], 1)
    box([10.6, 0.4, 1], [u, 17.2, 7], steel, 0.5)
  }
  for (let u = -20; u <= 20; u += 4) box([0.7, 0.4, 0.7], [u, 18.1, 9], [1, 0.9, 1], 2.4)

  // Beams, brightest at the lamp and gone by the top.
  const positions: number[] = []
  const colours: number[] = []
  const hues: readonly Tone[] = [
    [0.12, 0.3, 1],
    [0.5, 0.16, 1],
    [0.1, 0.62, 1],
  ]
  for (let i = 0; i < 9; i++) {
    const u = -20 + i * 5
    const lean = (i - 4) * 0.13
    const [bx, bz] = [x + Math.cos(heading) * u, z - Math.sin(heading) * u]
    const colour = hues[i % 3]!
    const top = new THREE.Vector3(
      bx + Math.cos(heading) * lean * 210,
      200,
      bz - Math.sin(heading) * lean * 210,
    )
    // Two crossed sheets look round from anywhere.
    for (const turn of [0, Math.PI / 2]) {
      const [c, n] = [Math.cos(heading + turn), Math.sin(heading + turn)]
      const foot = 0.5
      const head = 5
      const corners = [
        [bx, 19.8, bz, 0.2],
        [bx - c * foot, 19.8, bz + n * foot, 0],
        [top.x - c * head, 200, top.z + n * head, 0],
        [top.x, 200, top.z, 0],
        [bx + c * foot, 19.8, bz - n * foot, 0],
        [top.x + c * head, 200, top.z - n * head, 0],
      ] as const
      for (const k of [0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 3] as const) {
        const [px, py, pz, light] = corners[k]!
        positions.push(px, py, pz)
        colours.push(colour[0] * light, colour[1] * light, colour[2] * light)
      }
    }
  }
  const beams = new THREE.Mesh(
    new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      .setAttribute('color', new THREE.Float32BufferAttribute(colours, 3)),
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    }),
  )
  beams.name = 'stageBeams'
  return [limited(out.mesh('park'), 900), beams]
}
