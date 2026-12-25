/**
 * The performance envelope of the car, frozen as assertions.
 *
 * This is a *characterisation* test, not a correctness one. It does not claim
 * these numbers are right — it claims they are what the tuned car does today, so
 * that a change to the model announces itself as a number instead of a vague
 * feeling three weeks later.
 *
 * The four-wheel rewrite is the reason this exists. That work replaces the load
 * model, the tyre evaluation, and the drivetrain, and the one thing it must not
 * quietly destroy is the handling that took the tuning passes to find. Every
 * phase of the rewrite runs this suite.
 *
 * **When a change legitimately alters the car, update the band and say why in a
 * comment.** A silently widened tolerance is the same as deleting the test.
 *
 * Bands are deliberately loose enough to survive floating-point and refactoring
 * noise, and tight enough that a real change to the physics cannot slip through.
 */

import { describe, expect, it } from 'vitest'
import { FIXED_DT } from '../core/loop'
import { createCar, type Car, type InputState } from '../core/world'
import { stepCar } from './car'
import { carSetup } from './carSetup'

const drive = (car: Car, input: Partial<InputState>, seconds: number): Car => {
  Object.assign(car.input, input)
  const steps = Math.round((seconds * 1000) / FIXED_DT)
  for (let i = 0; i < steps; i++) stepCar(car, FIXED_DT, carSetup)
  return car
}

const speedKph = (car: Car): number => Math.hypot(car.velocity.x, car.velocity.z) * 3.6

/** A car at ~215kph in a straight line — the entry state for the handling tests. */
const atSpeed = (): Car => drive(createCar(0, true), { throttle: 1 }, 4.5)

describe('straight-line performance', () => {
  it('accelerates 0-100 and 0-200 kph in the expected times', () => {
    const car = createCar(0, true)
    car.input.throttle = 1

    let to100 = 0
    let to200 = 0
    for (let i = 0; i < 60 * 30; i++) {
      stepCar(car, FIXED_DT, carSetup)
      const kph = speedKph(car)
      if (!to100 && kph >= 100) to100 = i / 60
      if (!to200 && kph >= 200) to200 = i / 60
    }

    // Traction-limited off the line, then power-limited. Baseline 2.03s / 4.10s,
    // from 2.82 / 5.93 before the 2026 power unit and tyres.
    expect(to100).toBeGreaterThan(1.85)
    expect(to100).toBeLessThan(2.25)
    expect(to200).toBeGreaterThan(3.8)
    expect(to200).toBeLessThan(4.4)
  })

  it('tops out where drag balances power, in top gear', () => {
    const car = drive(createCar(0, true), { throttle: 1 }, 30)

    // Baseline 258 kph in 8th at ~9500 rpm: wings closed and the battery long
    // since flat. With both to spend it is far quicker, see calibration.test.ts.
    expect(speedKph(car)).toBeGreaterThan(252)
    expect(speedKph(car)).toBeLessThan(265)
    expect(car.gear).toBe(carSetup.gearbox.ratios.length)
    expect(car.rpm).toBeLessThan(carSetup.engine.limiterRpm)
  })

  it('stops from top speed in a believable distance', () => {
    const car = drive(createCar(0, true), { throttle: 1 }, 30)
    const entrySpeed = speedKph(car)
    const start = car.position.z

    Object.assign(car.input, { throttle: 0, brake: 1 })
    let steps = 0
    while (speedKph(car) > 1 && steps < 60 * 30) {
      stepCar(car, FIXED_DT, carSetup)
      steps++
    }

    // Baseline 70m from 258kph. Downforce is what makes this short — an F1 car
    // brakes hardest at the start of the stop, not the end.
    const distance = car.position.z - start
    expect(entrySpeed).toBeGreaterThan(252)
    expect(distance).toBeGreaterThan(62)
    expect(distance).toBeLessThan(80)
    expect(steps / 60).toBeLessThan(4)
  })
})

describe('cornering', () => {
  it('holds a steady-state corner at high lateral g', () => {
    const car = drive(createCar(0, true), { throttle: 1 }, 8)
    drive(car, { throttle: 0.35, steer: 1 }, 4)

    // Baseline ~135kph, 2.64g, ~56m radius. Downforce doing the work.
    const radius = Math.hypot(car.velocity.x, car.velocity.z) / Math.abs(car.yawRate)
    expect(Math.abs(car.telemetry.lateralG)).toBeGreaterThan(2.4)
    expect(radius).toBeGreaterThan(48)
    expect(radius).toBeLessThan(65)
  })

  /**
   * The feel assertion — the one this whole file exists to protect.
   *
   * Braking into a corner moves load onto the front axle, which buys front grip
   * exactly when the car needs to rotate. Past a point it reverses: the front
   * spends its friction circle on stopping instead of turning, and the car
   * pushes wide again. Both halves of that arc must survive the rewrite; the
   * peak in the middle *is* "rewards trail braking", and nothing in the model
   * scripts it.
   *
   * Measured over 0.5s at a modest 0.15 steer. Longer or harder inputs put the
   * car past the limit and into a spin, where this comparison measures spin
   * dynamics rather than turn-in.
   */
  it('rotates more on the brakes than coasting, and less again when over-braked', () => {
    const yawAfterTurnIn = (brake: number): number =>
      Math.abs(drive(atSpeed(), { throttle: 0, brake, steer: 0.15 }, 0.5).yawRate)

    const coasting = yawAfterTurnIn(0)
    const light = yawAfterTurnIn(0.15)
    const trail = yawAfterTurnIn(0.3)
    const overBraked = yawAfterTurnIn(0.7)

    // Baseline: 0.493 / 0.581 / 0.685 / 0.424 rad/s. A gentler arc than the old
    // car's (0.596 / 0.903 / 1.134), because downforce now carries most of the load
    // and the brakes move a smaller share of it.
    expect(light).toBeGreaterThan(coasting * 1.12)
    expect(trail).toBeGreaterThan(light)
    expect(overBraked).toBeLessThan(trail)

    expect(coasting).toBeGreaterThan(0.42)
    expect(coasting).toBeLessThan(0.58)
    expect(trail).toBeGreaterThan(0.6)
    expect(trail).toBeLessThan(0.8)
  })

  it('puts more load on the front axle under trail braking than coasting', () => {
    // The mechanism behind the test above, asserted directly so that a failure
    // there points at either the load model or the tyre model, not both.
    // Read early, before the braking car has slowed enough to lose the downforce
    // that would hide the transfer.
    const coasting = drive(atSpeed(), { throttle: 0, steer: 0.15 }, 0.1)
    const trail = drive(atSpeed(), { throttle: 0, brake: 0.3, steer: 0.15 }, 0.1)

    expect(trail.telemetry.loadFront).toBeGreaterThan(coasting.telemetry.loadFront)
  })
})

describe('recovery and edge cases', () => {
  it('provokes a slide with the handbrake that opposite lock can catch', () => {
    const car = drive(atSpeed(), { throttle: 0.3, steer: 1, handbrake: true }, 0.5)
    const peakYaw = Math.abs(car.yawRate)

    drive(car, { throttle: 0.3, steer: -0.3, handbrake: false }, 1.5)

    // Baseline: 6.96 rad/s peak, down to 0.70 after 1.5s of opposite lock. The
    // gentle post-peak fall-off of the tyre curve is what makes this catchable.
    expect(peakYaw).toBeGreaterThan(4)
    expect(Math.abs(car.yawRate)).toBeLessThan(peakYaw * 0.25)
  })

  it('reverses off the brake pedal from a standstill', () => {
    const car = drive(createCar(0, true), { throttle: 0, brake: 1 }, 3)

    // Was 41.5kph and still climbing; reverse now tops out just under 30.
    expect(car.position.z).toBeLessThan(-12)
    expect(speedKph(car)).toBeGreaterThan(25)
  })

  it('runs out of reverse at about 30kph however long the pedal is held', () => {
    const car = drive(createCar(0, true), { throttle: 0, brake: 1 }, 20)

    expect(speedKph(car)).toBeGreaterThan(25)
    expect(speedKph(car)).toBeLessThan(30)
  })

  it('brakes a car that is rolling backwards too fast', () => {
    const car = createCar(0, true)
    car.velocity.z = -30
    drive(car, { throttle: 0, brake: 1 }, 3)

    expect(speedKph(car)).toBeLessThan(30)
  })

  it('stays finite and stays put when steered at a standstill', () => {
    // The slip-angle maths is singular at rest; this is the guard on the
    // low-speed damping that stands in for it.
    const car = drive(createCar(0, true), { steer: 1 }, 5)

    expect(Number.isFinite(car.position.x)).toBe(true)
    expect(Number.isFinite(car.heading)).toBe(true)

    // Was ~12kph after 5s: engine braking pushed rearward even at rest, so an
    // untouched car reversed itself off the start line. It now opposes motion.
    expect(speedKph(car)).toBeLessThan(0.1)
  })

  it('does not move for a minute with nobody on the pedals', () => {
    const car = drive(createCar(0, true), {}, 60)

    expect(Math.hypot(car.position.x, car.position.z)).toBeLessThan(0.01)
  })

  it('coasts to a complete stop from either direction', () => {
    for (const speed of [10, -10]) {
      const car = createCar(0, true)
      car.velocity.z = speed
      drive(car, {}, 60)

      expect(speedKph(car)).toBe(0)
      // Slowed down, rather than being pushed back the other way.
      expect(Math.sign(car.position.z)).toBe(Math.sign(speed))
    }
  })
})
