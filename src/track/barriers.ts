/**
 * Where the walls are, as far as the physics is concerned.
 *
 * The barriers you can see are built in `render/trackside.ts` and this file
 * never looks at them. Both measure from `layout.barrierLateral`, which is the
 * whole reason that constant moved into `track/` — a wall drawn in one place and
 * solved in another is a wall you hit two metres early, and nothing about that
 * failure looks like a bug in either file.
 *
 * The reduction is deliberate: this hands `physics/` a single plane — a depth
 * and an outward normal — and nothing else. The barrier is really a ring that
 * curves with the circuit, but across the ~2m a car can penetrate in one 16ms
 * step the local tangent is indistinguishable from it, and a plane is something
 * the collision solver can resolve in closed form against a flat test wall in
 * Node.
 *
 * The only gaps are the two ends of the pit lane, where the circuit has one, and
 * the renderer draws both. Anywhere else an opening would give the car somewhere
 * to escape that the player cannot see.
 */

import type { SurfaceContact, SurfaceQuery, WallContact, WallQuery } from '../core/world'
import { barrierLateral } from './layout'
import type { PitSample } from './pit'
import { createTrackPosition, locate, surfaceDrag, surfaceGrip, type TrackIndex } from './query'

/**
 * Build the barrier query for a circuit.
 *
 * The returned function is called from inside the physics step, once per car per
 * step, so it allocates nothing: the `TrackPosition` it needs is captured in the
 * closure and overwritten, and `out` belongs to the caller.
 */
export function createWallQuery(index: TrackIndex): WallQuery {
  const where = createTrackPosition()

  return (x: number, z: number, radius: number, out: WallContact): boolean => {
    locate(index, x, z, where)

    const wall = where.lateralOffset < 0 ? where.wallLeft : where.wallRight
    const limit = barrierLateral(where.width, wall)
    const pit = where.lateralOffset < 0 ? index.track.samples[where.sampleIndex]!.pit : undefined
    const depth = pit
      ? pitDepth(pit, limit, -where.lateralOffset, radius)
      : Math.abs(where.lateralOffset) + radius - limit
    if (depth === 0 || (!pit && depth < 0)) return false

    // Which wall. Zero counts as the right-hand one, which is arbitrary and
    // unreachable — a car exactly on the centreline is not 15m past a barrier.
    const side = where.lateralOffset < 0 ? -1 : 1

    // Right of the road is (cos h, -sin h), matching `rightOf` in the mesh
    // builders. The outward normal points back across the track, so it is the
    // inward one: negate the side.
    // Negative only from the pit lane, where the wall is on the car's other side.
    const push = depth < 0 ? -side : side
    out.depth = Math.abs(depth)
    out.normalX = -push * Math.cos(where.heading)
    out.normalZ = push * Math.sin(where.heading)
    return true
  }
}

/**
 * How far into a wall a car is, beside the pit lane: positive to be pushed back
 * towards the road, negative to be pushed away from it, zero when it is clear.
 *
 * @param face Centreline to the road side of the pit wall, m.
 * @param out How far left of the centreline the car is, m.
 */
function pitDepth(pit: PitSample, face: number, out: number, radius: number): number {
  if (pit.walled) {
    // Whichever side of the wall's middle the car is on is the side it came from.
    if (out < (face + pit.inner) / 2) return Math.max(out + radius - face, 0)
    if (out - radius < pit.inner) return out - radius - pit.inner
  }
  return Math.max(out + radius - pit.outer, 0)
}

/**
 * Build the per-wheel surface query.
 *
 * Asked four times a step, once per contact patch, so that two wheels on a kerb
 * lose grip on one side of the car and not the other. Allocates nothing, for the
 * same reason as the wall query above.
 */
export function createSurfaceQuery(index: TrackIndex): SurfaceQuery {
  const where = createTrackPosition()

  return (x: number, z: number, out: SurfaceContact): void => {
    locate(index, x, z, where)
    out.grip = surfaceGrip(where.surface)
    out.drag = surfaceDrag(where.surface)
  }
}
