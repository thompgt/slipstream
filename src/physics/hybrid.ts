/**
 * The electric half of the 2026 power unit.
 *
 * Half the car's power now comes from a battery that empties in about fifteen
 * seconds, so where to spend it is the driver's problem as much as braking is.
 * The motor gives a moderate amount whenever the throttle is down, everything
 * when Boost is held, and refills itself under braking and at part throttle.
 */

import { BATTERY_CAPACITY, type Car } from '../core/world'
import type { CarSetup } from './carSetup'

/** Below this charge, J, normal deployment fades so the last of it is Boost's. */
const RESERVE = 1_200_000

/**
 * The regulation ceiling on deployment at this speed, W.
 *
 * Full power to 290kph, falling to nothing by 345. This is why a 2026 car stops
 * accelerating towards the end of a straight.
 */
export function deploymentLimit(speed: number, setup: CarSetup): number {
  const kph = speed * 3.6
  const kilowatts = kph < 340 ? 1800 - 5 * kph : 6900 - 20 * kph
  return Math.min(Math.max(kilowatts, 0) * 1000, setup.hybrid.maxPower)
}

/**
 * Run the motor for one step. Updates the battery and `car.electricPower`.
 *
 * @param brakePower What the brakes are dissipating, W, for harvesting.
 */
export function stepHybrid(
  car: Car,
  throttle: number,
  brakePower: number,
  speed: number,
  dtSeconds: number,
  setup: CarSetup,
): void {
  const { hybrid } = setup

  if (brakePower > 0) {
    car.electricPower = -Math.min(brakePower, hybrid.maxPower)
  } else if (throttle > 0) {
    const wanted = car.input.boost
      ? hybrid.maxPower
      : hybrid.normalPower * Math.min(car.battery / RESERVE, 1)
    // At part throttle the engine has power to spare and the motor banks it.
    car.electricPower =
      Math.min(wanted, deploymentLimit(speed, setup)) * throttle -
      hybrid.chargePower * (1 - throttle)
  } else {
    car.electricPower = -hybrid.chargePower
  }
  // Nothing to harvest from a car that is not moving.
  if (car.electricPower < 0 && speed < 5) car.electricPower = 0

  if (car.electricPower > 0) {
    // Never spend more than is there.
    car.electricPower = Math.min(car.electricPower, car.battery / dtSeconds)
    car.battery -= car.electricPower * dtSeconds
  } else {
    car.battery -= car.electricPower * hybrid.recovery * dtSeconds
  }
  car.battery = Math.min(Math.max(car.battery, 0), BATTERY_CAPACITY)
}
