/**
 * Marina Bay Street Circuit, Singapore: the 19-corner layout used since 2023.
 *
 * The centreline is surveyed (`marinaBaySurvey.ts`). Nothing published gives road
 * widths, run-off depths or kerb positions, so those below are estimates from how
 * the circuit is described and driven. Treat them as tunable, not as data.
 *
 * What has to be true for it to feel like Marina Bay: concrete close enough on
 * both sides that a wide exit ends in it, second- and third-gear corners one
 * after another, and hardly anywhere to breathe.
 */

import { outerLateral } from '../layout'
import { pitAt, type PitLayout } from '../pit'
import { buildTrack, type TrackData, type TrackNode } from '../spline'
import { survey, type LonLat } from '../survey'
import { MARINA_BAY_SURVEY } from './marinaBaySurvey'

export interface Corner {
  number: number
  name?: string
  /** Turn-in and exit, metres from the line. */
  from: number
  to: number
  /** 1 turns right, -1 left. */
  side: 1 | -1
  /** Extra run-off on the outside, m, on top of `WALL`. */
  runoff: number
  /** The same on the inside, where there is a painted apron behind the kerb. */
  apron?: number
}

export const MARINA_BAY_CORNERS: readonly Corner[] = [
  { number: 1, name: 'Sheares', from: 268, to: 312, side: -1, runoff: 14 },
  { number: 2, from: 320, to: 396, side: 1, runoff: 3 },
  { number: 3, from: 408, to: 474, side: -1, runoff: 6, apron: 5 },
  { number: 5, from: 768, to: 908, side: 1, runoff: 3 },
  { number: 7, name: 'Memorial', from: 1640, to: 1690, side: -1, runoff: 11 },
  { number: 8, from: 1862, to: 1902, side: 1, runoff: 6 },
  { number: 9, from: 2028, to: 2128, side: -1, runoff: 4 },
  { number: 10, from: 2470, to: 2566, side: -1, runoff: 8 },
  { number: 11, from: 2654, to: 2674, side: 1, runoff: 1 },
  { number: 12, from: 2682, to: 2738, side: -1, runoff: 1 },
  { number: 13, name: 'Fullerton', from: 2890, to: 2976, side: -1, runoff: 5 },
  { number: 14, from: 3454, to: 3506, side: 1, runoff: 11 },
  { number: 16, from: 4208, to: 4234, side: 1, runoff: 5 },
  { number: 17, from: 4242, to: 4324, side: -1, runoff: 5 },
  { number: 18, from: 4562, to: 4596, side: -1, runoff: 3 },
  { number: 19, from: 4656, to: 4694, side: -1, runoff: 3 },
]

/**
 * Where the wings may open. The 2026 race had five zones; the published guide
 * names the straights but not the marker boards, so the ends here are placed by
 * where the car is straight and out of the previous corner.
 */
export const MARINA_BAY_STRAIGHTS: readonly (readonly [from: number, to: number])[] = [
  [4730, 250],
  [930, 1620],
  [2150, 2450],
  [3000, 3435],
  [3530, 4190],
]

/** Road edge to wall where there is no run-off, m: a kerb's width and a bit. */
const WALL = 1.9

/** Between the line and the wall opposite the pits: a painted strip, m. */
const STRAIGHT_STRIP = 3.4

/** Official lap length, m. */
const LENGTH = 4927

/**
 * The pit lane, from the way OpenStreetMap contributors have traced it (ODbL): off
 * the road after turn 18, inside the last corner, past the garages, inside turn 1
 * and back on the way to turn 3. The widths are estimates, like the road's.
 */
export const MARINA_BAY_PIT: PitLayout = {
  keys: [
    { at: -321, inner: 5.6, outer: 7.5 },
    { at: -296, inner: 6.4, outer: 10.6 },
    { at: -266, inner: 10.2, outer: 15.6 },
    { at: -232, inner: 11, outer: 17 },
    { at: -198, inner: 9.6, outer: 21.5 },
    { at: 200, inner: 9.6, outer: 21.5 },
    { at: 246, inner: 11.4, outer: 17.6 },
    { at: 300, inner: 11.2, outer: 16.6 },
    { at: 336, inner: 9.6, outer: 14.8 },
    { at: 384, inner: 5.6, outer: 10.5 },
  ],
  wall: [-214, 222],
}

/** The garages, m from the line. */
export const MARINA_BAY_GARAGES = [-190, 158] as const

const between = (at: number, from: number, to: number): boolean =>
  from <= to ? at >= from && at <= to : at >= from || at <= to

/** 1 inside the range, fading to 0 over `fade` metres either side. */
const window = (at: number, from: number, to: number, fade: number): number => {
  const outside = Math.max(from - at, at - to, 0)
  const t = Math.max(0, 1 - outside / fade)
  return t * t * (3 - 2 * t)
}

/** Half-width of the road, m. */
function widthAt(at: number): number {
  let width = 5.6
  // The pit straight and Raffles Boulevard are proper multi-lane roads.
  width += 1.0 * Math.max(window(at, 4760, 4931, 60), window(at, 0, 240, 60))
  width += 0.8 * window(at, 960, 1600, 60)
  // Anderson Bridge: two lanes between steel arches.
  width -= 0.9 * window(at, 2760, 2860, 25)
  return width
}

// 15m of smoothing puts the tightest corners at the 13 to 20m radius of a street
// junction. Less leaves them sharper than anything a car could follow.
const lap = survey(MARINA_BAY_SURVEY, { smoothing: 15, spacing: 4 })

/** World position of a real place, for putting the city where it belongs. */
export const marinaBayPlace = (at: LonLat): { x: number; z: number } => {
  const { x, z } = lap.toWorld(at)
  // `buildTrack` stretches the smoothed lap back to its official length, so
  // everything around it has to stretch by the same percent.
  const scale = LENGTH / lap.length
  return { x: x * scale, z: z * scale }
}

export function marinaBay(): TrackData {
  const nodes: TrackNode[] = lap.points.map(({ x, z, distance: at }) => {
    let wallLeft = WALL
    let wallRight =
      WALL + (STRAIGHT_STRIP - WALL) * Math.max(window(at, 4735, 4931, 40), window(at, 0, 230, 40))
    let kerbLeft = false
    let kerbRight = false

    for (const corner of MARINA_BAY_CORNERS) {
      // Run-off opens before the corner, where a missed braking point goes, and
      // closes soon after it: the wall waiting on the exit is the circuit.
      const open = corner.runoff * window(at, corner.from - 10, corner.to - 10, 35)
      const inside = between(at, corner.from - 4, corner.to + 4)
      const exit = between(at, corner.to - 8, corner.to + 28)
      if (corner.side > 0) {
        wallLeft = Math.max(wallLeft, WALL + open)
        kerbRight ||= inside
        kerbLeft ||= exit
      } else {
        wallRight = Math.max(wallRight, WALL + open)
        if (corner.apron) {
          wallLeft = Math.max(
            wallLeft,
            WALL + corner.apron * window(at, corner.from, corner.to, 24),
          )
        }
        kerbLeft ||= inside
        kerbRight ||= exit
      }
    }

    return {
      x,
      z,
      width: widthAt(at),
      kerbLeft,
      kerbRight,
      wallLeft,
      wallRight,
      runoffLeft: 'tarmac',
      runoffRight: 'tarmac',
      straightMode: MARINA_BAY_STRAIGHTS.some(([from, to]) => between(at, from, to)),
    }
  })

  const track = buildTrack(nodes, {
    name: 'Marina Bay',
    sectorFractions: [0.31, 0.66],
    targetLength: LENGTH,
  })
  for (const sample of track.samples) {
    const at = sample.distance > track.length / 2 ? sample.distance - track.length : sample.distance
    const pit = pitAt(MARINA_BAY_PIT, at)
    // Over once the road's own run-off reaches as far as the lane does.
    if (pit && pit.outer > outerLateral(sample, -1)) sample.pit = pit
  }
  return track
}
