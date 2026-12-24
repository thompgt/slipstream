/**
 * The car against the real one, measured rather than felt.
 *
 * The lap is the number that matters: a scripted driver, aids on, on the road
 * the player drives, compared with the 2026 Singapore pole. Everything else here
 * is a check that the lap time is right for the right reasons.
 */

import { describe, expect, it } from 'vitest'
import { createDriver } from './ai/driver'
import { FIXED_DT } from './core/loop'
import { createCar, createWorld, type Car } from './core/world'
import { createRaceDirector } from './game/race'
import { createSurfaceQuery, createWallQuery } from './track/barriers'
import { marinaBay } from './track/circuits/marinaBay'
import { buildTrackIndex } from './track/query'
import { stepCar } from './physics/car'
import { carSetup } from './physics/carSetup'
import { driverLimits } from './physics/limits'

const kph = (car: Car): number => Math.hypot(car.velocity.x, car.velocity.z) * 3.6

function straight(open: boolean, seconds: number): { car: Car; to200: number } {
  const car = createCar(0, true)
  car.input.throttle = 1
  car.input.boost = true
  car.input.straightMode = open
  let to200 = 0
  for (let i = 0; i < seconds * 60; i++) {
    stepCar(car, FIXED_DT)
    if (!to200 && kph(car) >= 200) to200 = i / 60
  }
  return { car, to200 }
}

describe('performance envelope', () => {
  it('reaches 200kph in about four seconds', () => {
    const { to200 } = straight(false, 8)
    // Quicker than the 4.5s aimed for. The tyre has one grip figure for driving and
    // for cornering, and the lap needs the cornering.
    expect(to200).toBeGreaterThan(3.7)
    expect(to200).toBeLessThan(4.6)
  })

  it('passes 330kph only with the wings open', () => {
    expect(kph(straight(true, 17).car)).toBeGreaterThan(330)
    expect(kph(straight(false, 17).car)).toBeLessThan(320)
  })

  it('peaks between 4.5 and 5.8g on the brakes from 300kph', () => {
    const car = createCar(0, true)
    car.velocity.z = 300 / 3.6
    car.input.brake = 1
    let peak = 0
    for (let i = 0; i < 60; i++) {
      stepCar(car, FIXED_DT)
      peak = Math.max(peak, -car.telemetry.longitudinalG)
    }
    expect(peak).toBeGreaterThan(4.5)
    expect(peak).toBeLessThan(5.8)
  })
})

describe('a scripted lap of Marina Bay', () => {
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
  const driver = createDriver(track, driverLimits(carSetup))

  let hits = 0
  let fastest = 0
  let slowest = Infinity
  // An out lap from rest, then a flying one.
  for (let i = 0; i < 60 * 240 && car.lap < 2; i++) {
    Object.assign(car.input, driver(car))
    stepCar(car, FIXED_DT, carSetup, walls, surfaces)
    world.time += FIXED_DT
    race.update(world)
    if (car.lap === 1) {
      if (car.impact > 0.5) hits++
      fastest = Math.max(fastest, kph(car))
      slowest = Math.min(slowest, kph(car))
    }
  }

  it('is within 3% of the 2026 pole, 1:31.373', () => {
    const seconds = (race.timing(0)?.last ?? 0) / 1000
    expect(seconds).toBeGreaterThan(91.373 * 0.97)
    expect(seconds).toBeLessThan(91.373 * 1.03)
  })

  it('touches no walls', () => {
    expect(hits).toBe(0)
  })

  it('visits both ends of the speed range', () => {
    expect(fastest).toBeGreaterThan(285)
    expect(fastest).toBeLessThan(330)
    expect(slowest).toBeGreaterThan(55)
    expect(slowest).toBeLessThan(100)
  })
})
