/**
 * What is painted on the ground, and the pit lane it is painted beside.
 *
 * Marina Bay's run-off is not bare concrete. The strip along the straight is
 * yellow, the escape at turn 1 and the ground inside the slow corners are blue with
 * bands across them, and it is all hard-edged and bright under the lamps. That
 * contrast is most of what makes the place look sharp.
 *
 * Every shape is a strip between two distances from the centreline, so it bends with
 * the road and ends exactly where the wall does. All of it wears the road's own
 * material, so it takes the same light, grain and dirt.
 */

import * as THREE from 'three'
import { MARINA_BAY_GARAGES } from '../track/circuits/marinaBay'
import { KERB_WIDTH, outerLateral } from '../track/layout'
import type { TrackData, TrackSample } from '../track/spline'
import { LAMP_REACH } from './lampLight'
import { roadMaterial } from './roadSurface'
import { TILE_METRES } from './surfaceTexture'

export const PAINT = {
  yellow: 0xd79400,
  blue: 0x0f2b78,
  white: 0xd2d2cc,
  red: 0xb5251c,
  green: 0x1f6a45,
  lane: 0x4a4b4c,
  apron: 0x77766f,
} as const

/** Metres right of the centreline at a sample; `at` is metres from the line. */
type Edge = (sample: TrackSample, at: number) => number

interface Strip {
  /** Metres from the line; negative is before it. */
  from: number
  to: number
  left: Edge
  right: Edge
  colour: number
  height?: number
  /** Drawn as a road of its own, with wear down its middle, and not as run-off. */
  road?: boolean
}

export const sampleAt = (track: TrackData, at: number): TrackSample => {
  const count = track.samples.length
  return track.samples[((Math.round(at / track.spacing) % count) + count) % count]!
}

const pitInner: Edge = (s) => -(s.pit?.inner ?? s.width)
const pitOuter: Edge = (s) => -outerLateral(s, -1)
const wallRight: Edge = (s) => outerLateral(s, 1)
const kerbLeft: Edge = (s) => -(s.width + (s.kerbLeft ? KERB_WIDTH : 0))
const kerbRight: Edge = (s) => s.width + (s.kerbRight ? KERB_WIDTH : 0)
const shift =
  (edge: Edge, by: number): Edge =>
  (s, at) =>
    edge(s, at) + by
/** Partway from one edge to another. */
const mix =
  (a: Edge, b: Edge, t: number): Edge =>
  (s, at) =>
    a(s, at) + (b(s, at) - a(s, at)) * t

/** A line along an edge, `width` wide to its right. */
const line = (from: number, to: number, edge: Edge, width: number, colour: number): Strip => ({
  from,
  to,
  left: edge,
  right: shift(edge, width),
  colour,
  height: 0.012,
})

/** A field of blue with a yellow band down it, edged in white. */
const field = (from: number, to: number, left: Edge, right: Edge): Strip[] => [
  { from, to, left, right, colour: PAINT.blue },
  {
    from,
    to,
    left: mix(left, right, 0.38),
    right: mix(left, right, 0.6),
    colour: PAINT.yellow,
    height: 0.006,
  },
  line(from, to, mix(left, right, 0.36), 0.14, PAINT.white),
  line(from, to, mix(left, right, 0.6), 0.14, PAINT.white),
]

/** The sliver of ground between the kerb and the wall inside a corner. */
const inner = (from: number, to: number, side: 1 | -1): Strip =>
  side > 0
    ? { from, to, left: kerbRight, right: shift(wallRight, -0.12), colour: PAINT.yellow }
    : {
        from,
        to,
        left: shift((s) => -outerLateral(s, -1), 0.12),
        right: kerbLeft,
        colour: PAINT.yellow,
      }

function strips(): Strip[] {
  const [firstGarage, lastGarage] = MARINA_BAY_GARAGES
  const fast: Edge = shift(pitInner, -4.6)
  return [
    // --- the pit lane --------------------------------------------------------
    { from: -318, to: 382, left: pitOuter, right: pitInner, colour: PAINT.lane, road: true },
    // The working lane in front of the garages is concrete, and the boxes are on it.
    {
      from: firstGarage,
      to: lastGarage,
      left: pitOuter,
      right: shift(pitOuter, 5.6),
      colour: PAINT.apron,
      height: 0.004,
    },
    line(firstGarage - 6, lastGarage + 6, fast, 0.15, PAINT.white),
    line(firstGarage - 6, lastGarage + 6, shift(fast, -0.35), 0.15, PAINT.blue),
    line(-300, -214, shift(pitInner, -0.15), 0.15, PAINT.white),
    line(222, 372, shift(pitInner, -0.15), 0.15, PAINT.white),
    line(-300, 372, shift(pitOuter, 0.35), 0.15, PAINT.white),
    // Where the speed limit starts and stops.
    ...[-206, 196].map((at) => ({
      from: at,
      to: at + 2,
      left: pitOuter,
      right: pitInner,
      colour: PAINT.white,
      height: 0.012,
    })),

    // --- the islands either end of the pit wall -------------------------------
    ...field(-290, -214, shift(pitInner, 0), shift(kerbLeft, 0)),
    ...field(222, 352, shift(pitInner, 0), shift(kerbLeft, 0)),

    // --- the start straight ---------------------------------------------------
    { from: -214, to: 244, left: kerbRight, right: shift(wallRight, -0.75), colour: PAINT.yellow },
    { from: -214, to: 222, left: (s) => -(s.width + 1.9), right: kerbLeft, colour: PAINT.blue },

    // --- the first corners ----------------------------------------------------
    ...field(248, 334, shift(kerbRight, 0.4), shift(wallRight, -0.5)),
    ...field(394, 486, (s) => -outerLateral(s, -1) + 0.3, kerbLeft),
    {
      from: 398,
      to: 480,
      left: kerbRight,
      right: shift(wallRight, -0.4),
      colour: PAINT.blue,
    },
    // --- turn 5, and the run-off at turn 7 -------------------------------------
    {
      from: 738,
      to: 916,
      left: shift((s) => -outerLateral(s, -1), 0.4),
      right: kerbLeft,
      colour: PAINT.blue,
    },
    line(
      738,
      916,
      shift((s) => -outerLateral(s, -1), 1.3),
      0.14,
      PAINT.white,
    ),
    { from: 766, to: 912, left: kerbRight, right: shift(wallRight, -0.12), colour: PAINT.yellow },
    ...field(1622, 1716, shift(kerbRight, 0.4), shift(wallRight, -0.5)),
    {
      from: 1640,
      to: 1700,
      left: shift((s) => -outerLateral(s, -1), 0.12),
      right: kerbLeft,
      colour: PAINT.yellow,
    },
    // --- sector two -----------------------------------------------------------
    // Outside each corner a field, inside it a strip of yellow behind the kerb.
    ...field(
      1846,
      1948,
      shift((s) => -outerLateral(s, -1), 0.5),
      shift(kerbLeft, -0.4),
    ),
    inner(1854, 1912, 1),
    ...field(2034, 2168, shift(kerbRight, 0.4), shift(wallRight, -0.5)),
    inner(2024, 2132, -1),
    ...field(2472, 2612, shift(kerbRight, 0.4), shift(wallRight, -0.5)),
    inner(2466, 2570, -1),
    inner(2648, 2682, 1),
    inner(2690, 2746, -1),
    { from: 2690, to: 2776, left: kerbRight, right: shift(wallRight, -0.12), colour: PAINT.blue },
    ...field(2896, 3026, shift(kerbRight, 0.4), shift(wallRight, -0.5)),
    inner(2886, 2986, -1),
    ...field(
      3442,
      3536,
      shift((s) => -outerLateral(s, -1), 0.5),
      shift(kerbLeft, -0.4),
    ),
    inner(3448, 3512, 1),
    // The last corner, outside: yellow, the way the straight goes on to be.
    { from: -292, to: -216, left: kerbRight, right: shift(wallRight, -0.6), colour: PAINT.yellow },
    { from: -372, to: -322, left: pitOuter, right: kerbLeft, colour: PAINT.blue },
  ]
}

/** One mesh: every painted strip and the pit lane. */
export function buildPaint(track: TrackData): THREE.Mesh {
  const positions: number[] = []
  const colours: number[] = []
  const uvs: number[] = []
  const across: number[] = []
  const along: number[] = []
  const indices: number[] = []
  const colour = new THREE.Color()

  for (const strip of strips()) {
    colour.setHex(strip.colour)
    const steps = Math.max(1, Math.round((strip.to - strip.from) / track.spacing))
    for (let i = 0; i <= steps; i++) {
      const at = strip.from + ((strip.to - strip.from) * i) / steps
      const s = sampleAt(track, at)
      // Exactly at the end, not at the nearest sample to it.
      const past = steps === 1 ? at - Math.round(at / track.spacing) * track.spacing : 0
      const rightX = Math.cos(s.heading)
      const rightZ = -Math.sin(s.heading)
      const left = strip.left(s, at)
      const right = Math.max(strip.right(s, at), left)
      const lamps = s.width + s.wallRight - LAMP_REACH
      const middle = strip.road ? (left + right) / 2 : 0
      for (const lateral of [left, right]) {
        positions.push(
          s.x + rightX * lateral - rightZ * past,
          (strip.height ?? 0) - 0.004,
          s.z + rightZ * lateral + rightX * past,
        )
        colours.push(colour.r, colour.g, colour.b)
        uvs.push(lateral / TILE_METRES, s.distance / TILE_METRES)
        across.push(
          lateral - middle,
          strip.road ? (right - left) / 2 + 0.5 : s.width,
          strip.road ? (right - left) / 2 - 2.6 : 0,
          lamps - middle,
        )
        along.push(s.distance, rightX, -rightZ)
      }
      if (i === steps) continue
      const a = positions.length / 3 - 2
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }

  const geometry = new THREE.BufferGeometry()
  const set = (name: string, values: number[], size: number): void => {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
  }
  set('position', positions, 3)
  set('color', colours, 3)
  set('uv', uvs, 2)
  set('across', across, 4)
  set('along', along, 3)
  set(
    'normal',
    positions.map((_, i) => (i % 3 === 1 ? 1 : 0)),
    3,
  )
  geometry.setIndex(indices)
  const mesh = new THREE.Mesh(geometry, roadMaterial(true))
  mesh.name = 'paint-ground'
  mesh.receiveShadow = true
  return mesh
}
