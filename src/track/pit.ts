/**
 * The pit lane: a second road beside the first.
 *
 * It is described the way the walls are, as distances out from the centreline at
 * each sample, so the lane that is drawn, the surface under the tyres and the
 * walls the car hits all come from the same numbers. It runs on the left, as it
 * does at Marina Bay.
 *
 * Between the road and the lane there is either the pit wall, which is solid, or
 * nothing but paint, where the lane leaves the road and joins it again.
 */

export interface PitSample {
  /** Centreline to the near edge of the lane, m. The back of the pit wall, where there is one. */
  inner: number
  /** Centreline to the wall or the garages on the far side, m. */
  outer: number
  /** Is the pit wall here? If not, a car may cross. */
  walled: boolean
}

export interface PitKey {
  /** Metres from the start line; negative is before it. */
  at: number
  inner: number
  outer: number
}

export interface PitLayout {
  keys: readonly PitKey[]
  /** Where the pit wall starts and ends. */
  wall: readonly [from: number, to: number]
}

const ease = (t: number): number => t * t * (3 - 2 * t)

/** The lane at `at` metres from the line, or null where there is none. */
export function pitAt(layout: PitLayout, at: number): PitSample | null {
  const { keys, wall } = layout
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1]!
    const b = keys[i]!
    if (at < a.at || at > b.at) continue
    const t = ease((at - a.at) / (b.at - a.at))
    return {
      inner: a.inner + (b.inner - a.inner) * t,
      outer: a.outer + (b.outer - a.outer) * t,
      walled: at >= wall[0] && at <= wall[1],
    }
  }
  return null
}
