/**
 * Turbo lag.
 *
 * A small engine on a big turbo makes a fraction of its power until the exhaust
 * has spun the compressor up, so the driver has to ask for the power before it is
 * wanted. One number per car, the boost, chasing the throttle: slowly at low revs,
 * faster at high ones, and dying away on a lift.
 */

import type { Car } from '../core/world'
import type { CarSetup } from './carSetup'

/**
 * Run the turbo for one step. Updates `car.turboBoost`.
 *
 * @returns How much of the engine's full-boost torque it is making, 0 to 1. That is
 * the throttle, until the driver asks for more than the boost can yet supply.
 */
export function stepTurbo(car: Car, throttle: number, dtSeconds: number, setup: CarSetup): number {
  const { turbo, limiterRpm } = setup.engine
  if (!turbo) return throttle

  // The driver lifts to change gear, so the boost sags through every shift.
  const wanted = car.shiftTimer > 0 ? 0 : throttle
  const time =
    wanted > car.turboBoost
      ? (turbo.spoolTime * limiterRpm) / Math.max(car.rpm, 1)
      : turbo.releaseTime
  // Exponential, so it does not depend on the length of the step.
  car.turboBoost += (wanted - car.turboBoost) * (1 - Math.exp(-dtSeconds / time))

  return Math.min(throttle, turbo.offBoost + (1 - turbo.offBoost) * car.turboBoost)
}
