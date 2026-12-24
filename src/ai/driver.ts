/**
 * A driver that follows a racing line, through the same `InputState` as a person.
 *
 * It does two jobs. It is the lap-time test: a change to the car that makes it
 * two seconds quicker or impossible to keep out of the wall shows up as a number.
 * And it is the start of the opposition.
 *
 * Three steps, the first two done once: bend the centreline into the straightest
 * path the road allows, work out how fast each piece of it can be taken, then
 * steer at a point ahead and chase the speed.
 */

import { createInputState, type Car, type InputState } from '../core/world'
import type { TrackData } from '../track/spline'

/** What the driver has to know about the car. `ai/` may not ask `physics/`. */
export interface CarLimits {
  /** Tyre friction the driver is willing to use. */
  grip: number
  /** Downforce per unit mass per (m/s)^2. */
  downforce: number
  /** Hardest braking, m/s^2. */
  braking: number
  wheelbase: number
  /** Front wheel angle at full lock at this speed, radians. */
  lock: (speed: number) => number
}

export interface RacingLine {
  x: Float64Array
  z: Float64Array
  /** Signed, 1/m, positive right. */
  curvature: Float64Array
  /** Target speed, m/s. */
  speed: Float64Array
  /** Metres between points. */
  spacing: number
}

const GRAVITY = 9.81
/** Keep the centre of the car this far inside the edge of the road, m. */
const MARGIN = 0.6
/** Track samples per point of the line. */
const STRIDE = 2

export function racingLine(track: TrackData, limits: CarLimits): RacingLine {
  const samples = track.samples.filter((_, i) => i % STRIDE === 0)
  const count = samples.length
  const offset = new Float64Array(count)
  const x = Float64Array.from(samples, (s) => s.x)
  const z = Float64Array.from(samples, (s) => s.z)
  const wrap = (i: number): number => ((i % count) + count) % count

  // Relax towards least bending. Coarse to fine: at single-point spacing a change
  // spreads one point per pass and would need tens of thousands of them.
  for (const [step, passes] of [
    [12, 160],
    [6, 160],
    [3, 160],
    [1, 200],
  ] as const) {
    for (let pass = 0; pass < passes; pass++) {
      for (let i = 0; i < count; i++) {
        const a = wrap(i - step)
        const b = wrap(i + step)
        const aa = wrap(i - 2 * step)
        const bb = wrap(i + 2 * step)
        const wantX = (4 * (x[a]! + x[b]!) - x[aa]! - x[bb]!) / 6
        const wantZ = (4 * (z[a]! + z[b]!) - z[aa]! - z[bb]!) / 6
        const s = samples[i]!
        const rightX = Math.cos(s.heading)
        const rightZ = -Math.sin(s.heading)
        const room = s.width - MARGIN
        const pull = (wantX - x[i]!) * rightX + (wantZ - z[i]!) * rightZ
        offset[i] = Math.min(Math.max(offset[i]! + pull * 0.8, -room), room)
        x[i] = s.x + rightX * offset[i]!
        z[i] = s.z + rightZ * offset[i]!
      }
    }
  }

  const spacing = track.length / count
  const curvature = new Float64Array(count)
  const speed = new Float64Array(count)
  for (let i = 0; i < count; i++) {
    // Over 8m either side, which is about what a car can respond to.
    const a = wrap(i - 2)
    const b = wrap(i + 2)
    const ax = x[i]! - x[a]!
    const az = z[i]! - z[a]!
    const bx = x[b]! - x[i]!
    const bz = z[b]! - z[i]!
    const product =
      Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.hypot(x[b]! - x[a]!, z[b]! - z[a]!)
    curvature[i] = product > 0 ? (-2 * (ax * bz - az * bx)) / product : 0
    // Cornering speed, where grip grows with speed as well as demand.
    const spare = Math.abs(curvature[i]!) - limits.grip * limits.downforce
    speed[i] = spare > 1e-5 ? Math.min(Math.sqrt((limits.grip * GRAVITY) / spare), 100) : 100
  }

  // Backwards from every corner: the fastest speed the next one can be made from.
  // Twice round, so the braking for turn 1 reaches back over the line.
  for (let n = 2 * count; n > 0; n--) {
    const i = wrap(n)
    const next = speed[wrap(i + 1)]!
    const total = limits.grip * (GRAVITY + limits.downforce * next * next)
    const lateral = Math.min(next * next * Math.abs(curvature[i]!), total)
    const slowing = Math.min(Math.sqrt(total * total - lateral * lateral), limits.braking)
    speed[i] = Math.min(speed[i]!, Math.sqrt(next * next + 2 * slowing * spacing))
  }
  return { x, z, curvature, speed, spacing }
}

export type Driver = (car: Car) => InputState

/** @returns A function from the car to its next inputs. One per car. */
export function createDriver(track: TrackData, limits: CarLimits): Driver {
  const line = racingLine(track, limits)
  const count = line.x.length
  const input = createInputState()
  let steer = 0

  return (car) => {
    const speed = Math.hypot(car.velocity.x, car.velocity.z)
    const at = Math.floor(car.distanceAlongTrack / line.spacing)
    const point = (metres: number): number => (at + Math.round(metres / line.spacing)) % count

    // Aim at a point ahead: the arc from here through it is the steering needed.
    const ahead = point(5 + speed * 0.3)
    const dx = line.x[ahead]! - car.position.x
    const dz = line.z[ahead]! - car.position.z
    const right = dx * Math.cos(car.heading) - dz * Math.sin(car.heading)
    const arc = (2 * right) / Math.max(dx * dx + dz * dz, 1)
    const slide = arc - car.yawRate / Math.max(speed, 8)
    const wanted = (arc * limits.wheelbase + slide * 1.6) / limits.lock(speed)
    // Hands move at a finite rate.
    steer += Math.min(Math.max(wanted - steer, -0.16), 0.16)
    steer = Math.min(Math.max(steer, -1), 1)

    const target = line.speed[point(speed * 0.06)]!
    const spare = target - speed
    input.steer = steer
    input.brake = Math.min(Math.max(-spare * 0.35 - 0.1, 0), 1)
    // Full pedals are right here only because the car's own aids meter them: this
    // driver is meant to be run with traction control and anti-lock on.
    input.throttle = input.brake > 0 ? 0 : Math.min(Math.max(spare * 0.5 + 0.1, 0), 1)
    input.straightMode = car.wingsAllowed && Math.abs(steer) < 0.1 && input.brake === 0
    input.boost = car.battery > 1_500_000 && Math.abs(steer) < 0.15 && speed < 78
    return input
  }
}
