/**
 * The car as a scripted driver needs to know it: a few numbers, not a model.
 *
 * Reported from here because `ai/` may not import `physics/`. The shape matches
 * `ai/driver`'s `CarLimits` without naming it, and `main.ts` passes one to the
 * other.
 */

import type { CarSetup } from './carSetup'

export function driverLimits(setup: CarSetup): {
  grip: number
  downforce: number
  braking: number
  wheelbase: number
  lock: (speed: number) => number
} {
  const { chassis, tyres, aero, brakes, steering } = setup
  return {
    // Short of the peak: load transfer costs some, and a driver at 100% crashes.
    grip: Math.min(tyres.peakGripFront, tyres.peakGripRear) * 0.93,
    downforce: aero.downforce / chassis.mass,
    braking: (brakes.maxForce / chassis.mass) * 0.92,
    wheelbase: chassis.wheelbase,
    lock: (speed) =>
      steering.maxAngle *
      (1 + (steering.highSpeedFactor - 1) * Math.min(speed / steering.falloffSpeed, 1)),
  }
}
