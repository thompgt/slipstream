import type { CarId } from '../../core/cars'
import type { CarModel } from '../carKit'

/**
 * How each car looks, and where its cameras are. Fetched when asked for, so a player
 * downloads the car they chose and not the others.
 */
export const CAR_MODELS: Readonly<Record<CarId, () => Promise<CarModel>>> = {
  'ferrari-2026': async () => (await import('./ferrari2026')).ferrari2026,
  'mclaren-1988': async () => (await import('./mclaren1988')).mclaren1988,
}
