import type { CarId } from '../../core/cars'
import type { CarModel } from '../carKit'
import { ferrari2026 } from './ferrari2026'
import { mclaren1988 } from './mclaren1988'

/** How each car looks, and where its cameras are. */
export const CAR_MODELS: Readonly<Record<CarId, CarModel>> = {
  'ferrari-2026': ferrari2026,
  'mclaren-1988': mclaren1988,
}
