/** The paddles, the battery, the wings, and four separate patches of road. */

import { describe, expect, it } from 'vitest'
import { FIXED_DT } from '../core/loop'
import { BATTERY_CAPACITY, createCar, type Car } from '../core/world'
import { stepCar } from './car'
import { carSetup } from './carSetup'
import { deploymentLimit } from './hybrid'

const at = (kph: number, gear: number): Car => {
  const car = createCar(0, true)
  car.assists.automaticGears = false
  car.velocity.z = kph / 3.6
  car.gear = gear
  return car
}

const press = (car: Car, paddle: 'shiftUp' | 'shiftDown'): void => {
  car.input[paddle] = true
  stepCar(car, FIXED_DT)
  car.input[paddle] = false
}

describe('manual gears', () => {
  it('moves one gear per press and not otherwise', () => {
    const car = at(150, 3)
    press(car, 'shiftUp')
    expect(car.gear).toBe(4)
    for (let i = 0; i < 60; i++) stepCar(car, FIXED_DT)
    expect(car.gear).toBe(4)
    press(car, 'shiftDown')
    expect(car.gear).toBe(3)
  })

  it('refuses a downshift that would over-rev, and says so', () => {
    const car = at(300, 8)
    press(car, 'shiftDown')
    press(car, 'shiftDown')
    press(car, 'shiftDown')
    press(car, 'shiftDown')
    expect(car.gear).toBeGreaterThan(5)
    expect(car.shiftRefused).toBeGreaterThan(0)
  })

  it('holds the gear against the limiter instead of shifting for you', () => {
    const car = at(60, 1)
    car.input.throttle = 1
    for (let i = 0; i < 300; i++) stepCar(car, FIXED_DT)
    expect(car.gear).toBe(1)
    expect(car.telemetry.speed * 3.6).toBeLessThan(112)
  })
})

describe('electric power', () => {
  it('spends on the throttle, faster with Boost, and never below empty', () => {
    const spent = (boost: boolean): number => {
      const car = at(150, 4)
      Object.assign(car.input, { throttle: 1, boost })
      for (let i = 0; i < 60; i++) stepCar(car, FIXED_DT)
      return BATTERY_CAPACITY - car.battery
    }
    expect(spent(false)).toBeCloseTo(250_000, -4)
    expect(spent(true)).toBeCloseTo(350_000, -4)

    const car = at(150, 4)
    Object.assign(car.input, { throttle: 1, boost: true })
    for (let i = 0; i < 60 * 30; i++) stepCar(car, FIXED_DT)
    expect(car.battery).toBeGreaterThanOrEqual(0)
  })

  it('refills on the brakes', () => {
    const car = at(300, 8)
    car.battery = 0
    car.input.brake = 1
    for (let i = 0; i < 60; i++) stepCar(car, FIXED_DT)
    expect(car.battery).toBeGreaterThan(250_000)
  })

  it('tapers above 290kph and is gone by 345', () => {
    expect(deploymentLimit(290 / 3.6, carSetup)).toBeCloseTo(350_000, -1)
    expect(deploymentLimit(320 / 3.6, carSetup)).toBeCloseTo(200_000, -1)
    expect(deploymentLimit(345 / 3.6, carSetup)).toBeCloseTo(0, -1)
  })
})

describe('Straight Mode', () => {
  it('opens on request in a zone and closes itself on the brakes', () => {
    const car = at(250, 7)
    car.input.straightMode = true
    for (let i = 0; i < 40; i++) stepCar(car, FIXED_DT)
    expect(car.wings).toBe(1)
    Object.assign(car.input, { straightMode: false, brake: 1 })
    for (let i = 0; i < 40; i++) stepCar(car, FIXED_DT)
    expect(car.wings).toBe(0)
  })

  it('does nothing outside a zone', () => {
    const car = at(250, 7)
    car.wingsAllowed = false
    car.input.straightMode = true
    for (let i = 0; i < 40; i++) stepCar(car, FIXED_DT)
    expect(car.wings).toBe(0)
  })
})

describe('a surface per wheel', () => {
  it('pulls the car towards the wheels with grip when braking on a split', () => {
    const car = at(200, 5)
    car.input.brake = 1
    for (let i = 0; i < 20; i++) {
      stepCar(car, FIXED_DT, carSetup, undefined, (x, _z, out) => {
        out.grip = x > 0 ? 1 : 0.4
        out.drag = 1
      })
    }
    expect(car.yawRate).toBeGreaterThan(0.02)
  })
})
