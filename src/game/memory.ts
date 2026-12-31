/**
 * What is kept between visits: the car last driven, and the best lap in each one.
 *
 * A browser may refuse storage altogether, by throwing, and what comes back may have
 * been written by an older version or by hand. Neither is worth losing the game over,
 * so anything unusable reads as nothing remembered.
 */

import { isCarId, type CarId } from '../core/cars'

export type Store = Pick<Storage, 'getItem' | 'setItem'>

export interface Memory {
  car: () => CarId | null
  rememberCar: (id: CarId) => void
  /** ms, or null if there is no lap yet. */
  best: (id: CarId, circuit: string) => number | null
  /** Keep a lap if it is quicker than the one kept. Cheap enough to call every frame. */
  keepBest: (id: CarId, circuit: string, ms: number) => void
}

const CAR_KEY = 'slipstream.car'
const bestKey = (id: CarId, circuit: string): string => `slipstream.best.${circuit}.${id}`

/** @param open Reaching for storage is itself what throws, so it is done in here. */
export function createMemory(open: () => Store): Memory {
  const read = (key: string): string | null => {
    try {
      return open().getItem(key)
    } catch {
      return null
    }
  }
  const write = (key: string, value: string): void => {
    try {
      open().setItem(key, value)
    } catch {
      // Refused or full. The session carries on without it.
    }
  }
  const known = new Map<string, number | null>()
  const best = (id: CarId, circuit: string): number | null => {
    const key = bestKey(id, circuit)
    let ms = known.get(key)
    if (ms === undefined) {
      const stored = Number(read(key) ?? NaN)
      ms = Number.isFinite(stored) && stored > 0 ? stored : null
      known.set(key, ms)
    }
    return ms
  }

  return {
    car() {
      const id = read(CAR_KEY)
      return isCarId(id) ? id : null
    },
    rememberCar: (id) => write(CAR_KEY, id),
    best,
    keepBest(id, circuit, ms) {
      const before = best(id, circuit)
      if (before !== null && before <= ms) return
      const key = bestKey(id, circuit)
      known.set(key, ms)
      write(key, String(ms))
    },
  }
}
