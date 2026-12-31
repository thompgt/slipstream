/**
 * Which cars exist, and what each one is.
 *
 * A car is described in three places because three modules own parts of it: who it
 * is here, how it drives in `physics/cars/`, and how it looks in `render/cars/`.
 * `physics/` and `render/` may not import each other, so the id below is what joins
 * them, and `main.ts` does the joining. Both of the others are keyed by `CarId`:
 * adding an id here fails the typecheck until the car has its physics and its looks.
 */

export type CarId = 'ferrari-2026'

/** What a car has, for code that has to do without it on the cars that do not. */
export interface CarFeatures {
  /** A battery and motor, so charge to show and Boost to press. */
  hybrid: boolean
  /** Wings that open on the straights. */
  activeAero: boolean
  halo: boolean
  gearbox: 'paddles' | 'lever'
}

export interface CarInfo {
  name: string
  year: number
  number: string
  driver: string
  features: CarFeatures
}

/**
 * The only place a real name or number appears, so a public build can swap in
 * invented ones by editing one file.
 */
export const CARS: Readonly<Record<CarId, CarInfo>> = {
  'ferrari-2026': {
    name: 'Ferrari',
    year: 2026,
    number: '16',
    driver: 'LECLERC',
    features: { hybrid: true, activeAero: true, halo: true, gearbox: 'paddles' },
  },
}

export const DEFAULT_CAR: CarId = 'ferrari-2026'
