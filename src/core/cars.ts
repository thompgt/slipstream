/**
 * Which cars exist, and what each one is.
 *
 * A car is described in three places because three modules own parts of it: who it
 * is here, how it drives in `physics/cars/`, and how it looks in `render/cars/`.
 * `physics/` and `render/` may not import each other, so the id below is what joins
 * them, and `main.ts` does the joining. Both of the others are keyed by `CarId`:
 * adding an id here fails the typecheck until the car has its physics and its looks.
 */

export type CarId = 'ferrari-2026' | 'mclaren-1988'

/** What a car has, for code that has to do without it on the cars that do not. */
export interface CarFeatures {
  /** A battery and motor, so charge to show and Boost to press. */
  hybrid: boolean
  /** Wings that open on the straights. */
  activeAero: boolean
  /** Boost that builds up, so it is shown. */
  turbo: boolean
  halo: boolean
  gearbox: 'paddles' | 'lever'
}

export interface CarInfo {
  name: string
  year: number
  number: string
  driver: string
  /** Two or three words each, for choosing between them. */
  facts: readonly string[]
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
    facts: ['Hybrid V6, battery Boost', '8 gears on paddles', 'Wings that open on straights'],
    features: { hybrid: true, activeAero: true, turbo: false, halo: true, gearbox: 'paddles' },
  },
  'mclaren-1988': {
    name: 'McLaren MP4/4',
    year: 1988,
    number: '12',
    driver: 'SENNA',
    facts: ['Turbo V6 that arrives late', '6 gears on a lever', 'Less grip, less downforce'],
    features: { hybrid: false, activeAero: false, turbo: true, halo: false, gearbox: 'lever' },
  },
}

export const DEFAULT_CAR: CarId = 'ferrari-2026'

export const isCarId = (text: string | null): text is CarId =>
  text !== null && Object.hasOwn(CARS, text)

/** The car a page address asks for, `?car=mclaren-1988`, or null if it names none. */
export function carFromAddress(query: string): CarId | null {
  const asked = new URLSearchParams(query).get('car')
  return isCarId(asked) ? asked : null
}
