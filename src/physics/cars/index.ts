import type { CarId } from '../../core/cars'
import type { CarSetup } from '../carSetup'
import { ferrari2026 } from './ferrari2026'
import { mclaren1988 } from './mclaren1988'

/** How each car drives. Mutable, like the setups in it: see `carSetup.ts`. */
export const CAR_SETUPS: Readonly<Record<CarId, CarSetup>> = {
  'ferrari-2026': ferrari2026,
  'mclaren-1988': mclaren1988,
}
