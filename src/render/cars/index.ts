import type { CarId } from '../../core/cars'
import type { CarModel } from '../carKit'
import { ferrari2026 } from './ferrari2026'

/** How each car looks, and where its cameras are. */
export const CAR_MODELS: Readonly<Record<CarId, CarModel>> = {
  'ferrari-2026': ferrari2026,
}
