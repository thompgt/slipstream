/**
 * Raffles Boulevard: the malls and hotels it runs between, and the two places where
 * they join up over the road.
 *
 * Where these stand, how big they are and how many floors they have is from
 * OpenStreetMap contributors (ODbL). How high the crossings are above the road is an
 * estimate: enough for a bus.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { TrackData } from '../track/spline'
import { FACADE, type Block } from './facade'
import { sampleAt } from './paint'
import { offsetPoint, wallAt } from './trackside'

/** Fitted boxes in the track's own metres: middle, size and turn. */
const KNOWN: readonly Block[] = [
  // Millenia Walk, and the two towers behind it.
  { x: -442, z: 122, width: 81, depth: 160, height: 17, heading: 0, facade: FACADE.podium },
  { x: -504, z: 128, width: 32, depth: 119, height: 17, heading: 0.18, facade: FACADE.podium },
  { x: -416, z: 159, width: 42, depth: 42, height: 223, heading: 0.62, facade: FACADE.glass },
  { x: -405, z: 249, width: 44, depth: 44, height: 158, heading: 0.62, facade: FACADE.glass },
  // The Conrad and the shops under it.
  { x: -606, z: 132, width: 65, depth: 95, height: 20, heading: 0.66, facade: FACADE.podium },
  { x: -601, z: 157, width: 34, depth: 86, height: 118, heading: 1.5, facade: FACADE.flats },
  { x: -678, z: 174, width: 38, depth: 73, height: 16, heading: 0.66, facade: FACADE.podium },
  // Suntec: the convention centre along the road, its five towers behind.
  { x: -744, z: 302, width: 153, depth: 183, height: 28, heading: 0.66, facade: FACADE.podium },
  { x: -454, z: 460, width: 40, depth: 60, height: 181, heading: 0.7, facade: FACADE.glass },
  { x: -443, z: 396, width: 40, depth: 60, height: 181, heading: 0.4, facade: FACADE.glass },
  { x: -520, z: 513, width: 36, depth: 60, height: 181, heading: 0, facade: FACADE.glass },
  { x: -580, z: 500, width: 36, depth: 60, height: 181, heading: 0, facade: FACADE.glass },
  // The Ritz-Carlton, the Mandarin Oriental and the Pan Pacific.
  { x: -473, z: -71, width: 86, depth: 88, height: 15, heading: 1.46, facade: FACADE.podium },
  { x: -472, z: -71, width: 105, depth: 19, height: 120, heading: 0.66, facade: FACADE.flats },
  { x: -668, z: -30, width: 70, depth: 74, height: 76, heading: 0.66, facade: FACADE.hotel },
  { x: -820, z: 63, width: 58, depth: 62, height: 80, heading: 0.68, facade: FACADE.hotel },
  { x: -796, z: 96, width: 95, depth: 19, height: 80, heading: 0.66, facade: FACADE.hotel },
  // One Raffles Link, and South Beach.
  { x: -921, z: 166, width: 55, depth: 163, height: 40, heading: 0.52, facade: FACADE.glass },
  { x: -902, z: 369, width: 25, depth: 59, height: 20, heading: 0.64, facade: FACADE.podium },
  { x: -858, z: 428, width: 26, depth: 34, height: 190, heading: 0.64, facade: FACADE.glass },
  { x: -878, z: 402, width: 26, depth: 30, height: 178, heading: 0.64, facade: FACADE.glass },
  // The car park beside the Flyer.
  { x: -213, z: -132, width: 42, depth: 148, height: 10, heading: 0.48, facade: FACADE.podium },
]

/** Marina Square, along the left: middle and size, measured from the road. */
const MARINA_SQUARE = [
  { at: 1340, lateral: -73, width: 60, depth: 92, height: 16 },
  { at: 1470, lateral: -97, width: 60, depth: 102, height: 16 },
  { at: 1542, lateral: -47, width: 57, depth: 46, height: 18 },
] as const

/** Buildings over the road, m from the line and across it. */
const OVER = [
  { from: 1239, to: 1260, left: -17, right: 17, base: 6.4, height: 4.6 },
  { from: 1371, to: 1418, left: -37, right: 15, base: 6.4, height: 11.5 },
] as const

export function boulevardBlocks(track: TrackData): Block[] {
  const square = MARINA_SQUARE.map(({ at, lateral, ...size }): Block => {
    const s = sampleAt(track, at)
    const [x, z] = offsetPoint(s, lateral)
    return { ...size, x, z, heading: s.heading, facade: FACADE.podium }
  })
  const over = OVER.map(({ from, to, left, right, base, height }): Block => {
    const s = sampleAt(track, (from + to) / 2)
    const [x, z] = offsetPoint(s, (left + right) / 2)
    return {
      x,
      z,
      base,
      height,
      width: right - left,
      depth: to - from,
      heading: s.heading,
      facade: FACADE.pit,
    }
  })
  return [...KNOWN, ...square, ...over]
}

/** Their undersides: beams, lights, and the columns that hold them up. */
export function buildCrossings(track: TrackData): THREE.Object3D[] {
  const concrete: THREE.BufferGeometry[] = []
  const lamps: THREE.BufferGeometry[] = []
  for (const { from, to, left, right, base } of OVER) {
    const s = sampleAt(track, (from + to) / 2)
    const long = to - from
    const middle = (left + right) / 2
    const box = (
      size: [number, number, number],
      at: [number, number, number],
    ): THREE.BufferGeometry =>
      new THREE.BoxGeometry(...size)
        .translate(...at)
        .rotateY(s.heading)
        .translate(s.x, 0, s.z)
    concrete.push(box([right - left + 0.6, 0.4, long + 0.6], [middle, base + 0.02, 0]))
    // A white edge to the slab, which is what is seen coming.
    for (const end of [-1, 1]) {
      concrete.push(
        box([right - left + 1, 0.9, 0.3], [middle, base + 0.3, end * (long / 2 + 0.35)]),
      )
    }
    for (let z = -long / 2 + 2; z < long / 2; z += 5.2) {
      concrete.push(box([right - left, 0.45, 0.4], [middle, base - 0.35, z]))
    }
    for (let z = -long / 2 + 1.5; z <= long / 2; z += 9) {
      const at = sampleAt(track, (from + to) / 2 + z)
      for (const side of [-1, 1]) {
        const out = wallAt(at, side) + side * 1.3
        const [x, zz] = offsetPoint(at, out)
        concrete.push(
          new THREE.CylinderGeometry(0.5, 0.5, base, 12, 1, true).translate(x, base / 2, zz),
        )
      }
    }
    for (let z = -long / 2 + 4.6; z < long / 2; z += 5.2) {
      for (const x of [-3.4, 3.4]) lamps.push(box([0.35, 0.08, 2.6], [x, base - 0.24, z]))
    }
  }
  const soffit = new THREE.Mesh(
    mergeGeometries(concrete),
    new THREE.MeshStandardMaterial({ color: 0x8b8d8d, roughness: 0.85, emissive: 0x2c2d2e }),
  )
  soffit.name = 'crossings'
  const glow = new THREE.MeshBasicMaterial({ color: 0xf4f8ff })
  glow.color.multiplyScalar(4)
  const strips = new THREE.Mesh(mergeGeometries(lamps), glow)
  strips.name = 'crossingLamps'
  return [soffit, strips]
}
