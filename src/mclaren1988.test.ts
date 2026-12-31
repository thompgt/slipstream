/**
 * The 1988 car against what is known of the real one, which is mostly its top speed.
 *
 * It never raced at Marina Bay, so the lap here is a regression band and a check that
 * the car can be driven round without hitting anything.
 */

import { describe, expect, it } from 'vitest'
import { createDriver } from './ai/driver'
import { FIXED_DT } from './core/loop'
import { BATTERY_CAPACITY, createCar, createWorld, type Car } from './core/world'
import { createRaceDirector } from './game/race'
import { stepCar } from './physics/car'
import type { CarSetup } from './physics/carSetup'
import { mclaren1988 } from './physics/cars/mclaren1988'
import { driverLimits } from './physics/limits'
import { createSurfaceQuery, createWallQuery } from './track/barriers'
import { marinaBay } from './track/circuits/marinaBay'
import { buildTrackIndex } from './track/query'

const kph = (car: Car): number => Math.hypot(car.velocity.x, car.velocity.z) * 3.6

const drive = (car: Car, seconds: number, setup: CarSetup = mclaren1988): Car => {
  for (let i = 0; i < seconds * 60; i++) stepCar(car, FIXED_DT, setup)
  return car
}

const rolling = (speed: number, gear: number): Car => {
  const car = createCar(0, true)
  car.assists.automaticGears = false
  car.velocity.z = speed / 3.6
  car.gear = gear
  return car
}

describe('the 1988 car in a straight line', () => {
  it('tops out within 3% of 333kph, short of the limiter in top gear', () => {
    const car = createCar(0, true)
    car.input.throttle = 1
    drive(car, 60)
    expect(kph(car)).toBeGreaterThan(333 * 0.97)
    expect(kph(car)).toBeLessThan(333 * 1.03)
    expect(car.gear).toBe(6)
    expect(car.rpm).toBeLessThan(mclaren1988.engine.limiterRpm)
  })

  it('has no battery to spend and no wings to open', () => {
    const run = (extras: boolean): Car => {
      const car = createCar(0, true)
      Object.assign(car.input, { throttle: 1, boost: extras, straightMode: extras })
      return drive(car, 20)
    }
    expect(kph(run(true))).toBe(kph(run(false)))
    expect(run(true).battery).toBe(BATTERY_CAPACITY)
  })
})

describe('turbo lag', () => {
  it('delivers a fraction of the torque at first, then all of it', () => {
    const car = rolling(150, 4)
    car.input.throttle = 1
    stepCar(car, FIXED_DT, mclaren1988)
    const first = car.telemetry.driveForce
    drive(car, 3)
    expect(first).toBeLessThan(car.telemetry.driveForce * 0.5)
    expect(car.turboBoost).toBeGreaterThan(0.95)
  })

  it('builds faster at high revs', () => {
    const boostAfterHalfASecond = (gear: number): number => {
      const car = rolling(150, gear)
      car.input.throttle = 1
      return drive(car, 0.5).turboBoost
    }
    expect(boostAfterHalfASecond(3)).toBeGreaterThan(boostAfterHalfASecond(6) + 0.1)
  })

  it('loses boost on a lift and through a shift', () => {
    const car = rolling(200, 4)
    car.input.throttle = 1
    drive(car, 2)
    const full = car.turboBoost
    car.input.shiftUp = true
    stepCar(car, FIXED_DT, mclaren1988)
    car.input.shiftUp = false
    drive(car, 0.15)
    const shifted = car.turboBoost
    expect(shifted).toBeLessThan(full - 0.1)
    car.input.throttle = 0
    drive(car, 1)
    expect(car.turboBoost).toBeLessThan(shifted * 0.3)
  })

  it('costs time against the same engine without it', () => {
    const to200 = (setup: CarSetup): number => {
      const car = createCar(0, true)
      car.input.throttle = 1
      let steps = 0
      while (kph(car) < 200 && steps++ < 1200) stepCar(car, FIXED_DT, setup)
      return steps / 60
    }
    const instant = { ...mclaren1988, engine: { ...mclaren1988.engine, turbo: null } }
    const late = to200(mclaren1988)
    expect(late).toBeGreaterThan(to200(instant) + 0.3)
  })
})

describe('a scripted lap of Marina Bay in the 1988 car', () => {
  const track = marinaBay()
  const index = buildTrackIndex(track)
  const race = createRaceDirector(index)
  const world = createWorld()
  const car = createCar(0)
  car.assists.tractionControl = true
  car.assists.antiLock = true
  world.cars.push(car)
  const walls = createWallQuery(index)
  const surfaces = createSurfaceQuery(index)
  const driver = createDriver(track, driverLimits(mclaren1988))

  let hits = 0
  // An out lap from rest, then a flying one. Contact counts on both.
  for (let i = 0; i < 60 * 300 && car.lap < 2; i++) {
    Object.assign(car.input, driver(car))
    stepCar(car, FIXED_DT, mclaren1988, walls, surfaces)
    world.time += FIXED_DT
    race.update(world)
    if (car.impact > 0.5) hits++
  }

  it('finishes without touching a wall', () => {
    expect(car.lap).toBe(2)
    expect(hits).toBe(0)
  })

  it('takes about as long as it did when it was tuned', () => {
    // Baseline 103.75s.
    const seconds = (race.timing(0)?.last ?? 0) / 1000
    expect(seconds).toBeGreaterThan(102)
    expect(seconds).toBeLessThan(105.5)
  })
})
