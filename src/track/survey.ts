/**
 * Turning a surveyed centreline into track nodes.
 *
 * `author.ts` is for circuits written from memory as straights and arcs. A real
 * street circuit is already a list of coordinates, but not one the spline can
 * take directly, for two reasons:
 *
 *   - **Spacing.** Survey points sit 5m apart in a hairpin and 360m apart on a
 *     straight. A uniform Catmull-Rom through that overshoots wildly wherever the
 *     spacing changes, so the points are resampled evenly first.
 *   - **Corners are polygons.** Turning 50 degrees at a single point has no
 *     radius at all. A short Gaussian blur along the lap rounds each vertex into
 *     something with a curvature a car can follow. It pulls a corner of radius R
 *     inward by about sigma^2 / 2R, a metre or so in the tightest hairpin.
 *
 * The result is moved so the lap starts at the origin facing +z, which is where
 * `resetCar` puts a car. `toWorld` applies the same move to any other coordinate,
 * so landmarks land where they really are relative to the road.
 */

export type LonLat = readonly [longitude: number, latitude: number]

export interface SurveyPoint {
  x: number
  z: number
  /** Metres from the start of the lap. */
  distance: number
}

export interface Survey {
  points: SurveyPoint[]
  length: number
  toWorld: (place: LonLat) => { x: number; z: number }
}

export interface SurveyOptions {
  /** Distance between output points, m. */
  spacing?: number
  /** Standard deviation of the smoothing along the lap, m. */
  smoothing?: number
}

const METRES_PER_DEGREE = 111_195
/** Resolution of the intermediate resample, m. */
const FINE = 1

export function survey(places: readonly LonLat[], options: SurveyOptions = {}): Survey {
  const spacing = options.spacing ?? 8
  const sigma = options.smoothing ?? 5
  const origin = places[0]
  if (!origin || places.length < 4) throw new Error('A survey needs at least 4 points')

  // East and north, in metres. Flat-earth, which over 2km is out by millimetres.
  const shrink = Math.cos((origin[1] * Math.PI) / 180)
  const flat = (place: LonLat): [number, number] => [
    (place[0] - origin[0]) * METRES_PER_DEGREE * shrink,
    (place[1] - origin[1]) * METRES_PER_DEGREE,
  ]

  const fine = smooth(resample(places.map(flat), FINE), sigma / FINE)
  const start = fine[0]!
  const before = fine[fine.length - 1]!
  const after = fine[1]!
  const heading = Math.atan2(after[0] - before[0], after[1] - before[1])
  const cos = Math.cos(heading)
  const sin = Math.sin(heading)
  const place = ([east, north]: [number, number]): { x: number; z: number } => {
    const dx = east - start[0]
    const dz = north - start[1]
    return { x: dx * cos - dz * sin, z: dx * sin + dz * cos }
  }

  const loop = resample(fine, spacing)
  const points: SurveyPoint[] = []
  let distance = 0
  let previous: { x: number; z: number } | null = null
  for (const raw of loop) {
    const here = place(raw)
    if (previous) distance += Math.hypot(here.x - previous.x, here.z - previous.z)
    points.push({ ...here, distance })
    previous = here
  }
  const first = points[0]!
  const last = points[points.length - 1]!
  const length = distance + Math.hypot(first.x - last.x, first.z - last.z)

  return { points, length, toWorld: (at) => place(flat(at)) }
}

/** Points at even spacing along a closed polyline. */
function resample(loop: [number, number][], spacing: number): [number, number][] {
  const at = [0]
  for (let i = 0; i < loop.length; i++) {
    const a = loop[i]!
    const b = loop[(i + 1) % loop.length]!
    at.push(at[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]))
  }
  const total = at[loop.length]!
  const count = Math.round(total / spacing)
  const out: [number, number][] = []
  let segment = 0
  for (let i = 0; i < count; i++) {
    const distance = (i * total) / count
    while (at[segment + 1]! < distance) segment++
    const a = loop[segment]!
    const b = loop[(segment + 1) % loop.length]!
    const span = at[segment + 1]! - at[segment]!
    const t = span > 0 ? (distance - at[segment]!) / span : 0
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
  }
  return out
}

/** Gaussian blur of a closed loop. `sigma` is in points. */
function smooth(loop: [number, number][], sigma: number): [number, number][] {
  if (sigma <= 0) return loop
  const reach = Math.ceil(sigma * 3)
  const count = loop.length
  return loop.map((_, i) => {
    let x = 0
    let y = 0
    let weight = 0
    for (let k = -reach; k <= reach; k++) {
      const w = Math.exp(-(k * k) / (2 * sigma * sigma))
      const p = loop[(i + k + count) % count]!
      x += p[0] * w
      y += p[1] * w
      weight += w
    }
    return [x / weight, y / weight]
  })
}
