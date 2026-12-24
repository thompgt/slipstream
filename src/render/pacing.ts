/**
 * Trading sharpness for smoothness, on machines that need it.
 *
 * A driver feels a dropped frame long before they notice a softer edge, so when
 * the graphics card cannot keep up the picture is drawn with fewer pixels until it
 * can. It only ever steps down: stepping back up finds the same limit again, and
 * the picture would pulse between two sizes for as long as anyone played.
 */

/** Below this average rate there is something to fix, ms per frame. ~54fps. */
const TOO_SLOW = 18.5
/** Frames averaged before deciding. Long enough to ignore a single hitch. */
const WINDOW = 50
/** Loading and first-use shader compiles are not the steady state, s. */
const SETTLE = 2
const STEP = 0.84
/** Softer than this and the braking boards cannot be read. */
const LOWEST = 0.6

/** @returns A function from frame time to the new pixel ratio, or null for no change. */
export function createPacer(start: number): (dt: number) => number | null {
  let ratio = start
  let settle = SETTLE
  let total = 0
  let frames = 0
  return (dt) => {
    // A frame this long is a hidden tab or a stall, and says nothing about load.
    if (dt >= 0.1) return null
    if (settle > 0) {
      settle -= dt
      return null
    }
    total += dt * 1000
    if (++frames < WINDOW) return null
    const average = total / frames
    total = 0
    frames = 0
    if (average < TOO_SLOW || ratio <= LOWEST) return null
    ratio = Math.max(ratio * STEP, LOWEST)
    settle = 0.5
    return ratio
  }
}
