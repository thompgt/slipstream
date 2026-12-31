/**
 * The vehicle model: one rigid body on four tyres.
 *
 * Pure functions over plain numbers — no Three.js, no DOM. That constraint is
 * what lets this run in Node under Vitest, and it is deliberate: importing a
 * rendering type here is a bug, not a shortcut.
 *
 * Structure of a step:
 *
 *   1. resolve steering angle (speed-sensitive lock)
 *   2. gearbox, engine and motor -> longitudinal force at the rear wheels
 *   3. weight transfer           -> vertical load on each wheel
 *   4. friction circle           -> how much lateral grip each tyre has left
 *   5. slip angles               -> tyre curve -> lateral force from each tyre
 *   6. integrate body-frame velocity and yaw, then convert back to world
 *
 * Each tyre has its own load, its own slip angle and its own piece of road, so
 * two wheels on a kerb lose grip on one side and pull the car that way. What is
 * not modelled is wheel rotation: a tyre asked for more than it has gives what it
 * has, so there is no wheelspin or lock-up to see, only the grip they cost.
 *
 * Nothing in here scripts understeer or oversteer. They fall out of step 5: if
 * the front axle runs out of grip first the car pushes wide, if the rear does it
 * rotates. Which happens depends on load, which depends on what the driver did
 * with the pedals — which is why braking into a corner rotates the car and
 * getting on the throttle mid-corner straightens it, with no special cases.
 *
 * Axes: x is world right, z is world forward at heading 0. In the body frame `u`
 * is forward, `v` is rightward, and yaw rate `r` is positive turning right, so
 * positive steering input, positive steering angle, and positive yaw all agree.
 */

import { clamp } from '../core/math'
import {
  BATTERY_CAPACITY,
  createDamage,
  createSurfaceContact,
  createTelemetry,
  type Car,
  type SurfaceQuery,
  type WallQuery,
} from '../core/world'
import { carSetup, type CarSetup } from './carSetup'
import { resolveWalls } from './collision'
import { createAeroState, damagedAero } from './damage'
import { engineTorque, roadRpm, totalRatio, updateGearbox, type ShiftRequest } from './gearbox'
import { stepHybrid } from './hybrid'
import { createWheelLoads, FL, FR, RL, RR, wheelLoads, type AxleLoads } from './suspension'
import { stepTurbo } from './turbo'
import { gripCoefficient, tyreForce } from './tyre'

/** Scratch, reused every step for every car — see the note in `suspension`. */
const wheels = createWheelLoads()
const loads: AxleLoads = { front: 0, rear: 0 }
const aeroNow = createAeroState()
const paddles: ShiftRequest = { up: false, down: false }
const contacts = [0, 1, 2, 3].map(() => createSurfaceContact())

/** Newtons each tyre can make this step. Scratch, like the loads. */
const grips = [0, 0, 0, 0]

const trackOf = (rear: boolean, setup: CarSetup): number =>
  rear ? setup.suspension.trackRear : setup.suspension.trackFront

/**
 * Advance one car by exactly `dt` ms.
 *
 * `dt` is always FIXED_DT. Never scale behaviour by a variable frame delta —
 * integration of tyre slip is not linear in dt, so that would make the car feel
 * different on different machines.
 *
 * `walls` is optional and the tests mostly omit it: with no query the car drives
 * on an infinite plane, which is the right model for a tyre or gearbox test and
 * is what keeps this runnable with no circuit at all. Unlike `car.surface`, it is
 * passed in rather than read off the car, because a wall is the one thing that
 * cannot tolerate the one-step lag the surface accepts — at 90m/s, 16ms of stale
 * position is a metre and a half of bodywork already inside the barrier.
 *
 * `surfaces` answers for each contact patch. Without it every wheel is on whatever
 * `car.surface` says.
 */
export function stepCar(
  car: Car,
  dt: number,
  setup: CarSetup = carSetup,
  walls?: WallQuery,
  surfaces?: SurfaceQuery,
): void {
  // Snapshot the pose the renderer will interpolate from.
  car.previousPosition.x = car.position.x
  car.previousPosition.z = car.position.z
  car.previousHeading = car.heading

  const s = dt / 1000
  const { chassis, engine, gearbox, brakes, tyres, steering } = setup

  // Not `setup.aero`: once the car has hit something, the wings it left the
  // garage with are not the wings it has. Everything downstream — load transfer,
  // drag, the downforce figure on the overlay — reads this instead, so damage
  // reaches the tyres by the same path a setup change does.
  const aero = damagedAero(setup, car.damage, aeroNow)

  // --- wings -------------------------------------------------------------------
  // The driver opens them; the car closes them, on the brakes or at the end of the
  // zone. Losing the downforce anywhere else is how you find the wall.
  if (car.input.straightMode) car.wingsRequested = true
  if (!car.wingsAllowed || car.input.brake > 0.05) car.wingsRequested = false
  const travel = s / setup.aero.wingTime
  car.wings = clamp(car.wings + (car.wingsRequested ? travel : -travel), 0, 1)
  aero.downforce *= 1 + (setup.aero.openDownforce - 1) * car.wings
  aero.drag *= 1 + (setup.aero.openDrag - 1) * car.wings

  // CG to each axle. Front load bias of 0.45 means the CG sits 0.45 of the
  // wheelbase ahead of the rear axle — closer to the rear, as it should be.
  const distanceToFront = chassis.wheelbase * (1 - chassis.frontWeightBias)
  const distanceToRear = chassis.wheelbase * chassis.frontWeightBias

  // --- world velocity -> body frame -------------------------------------------
  const sinH = Math.sin(car.heading)
  const cosH = Math.cos(car.heading)
  let u = car.velocity.x * sinH + car.velocity.z * cosH
  let v = car.velocity.x * cosH - car.velocity.z * sinH
  let r = car.yawRate
  const speed = Math.hypot(u, v)

  const { throttle, brake, handbrake } = car.input

  // --- 1. steering -------------------------------------------------------------
  // Lock shrinks with speed. Without this, full lock at 300kph asks for a corner
  // radius the tyres cannot produce, and the car simply spins.
  const speedFactor = Math.min(speed / steering.falloffSpeed, 1)
  const lock = steering.maxAngle * (1 + (steering.highSpeedFactor - 1) * speedFactor)
  const delta = clamp(car.input.steer, -1, 1) * lock

  // Direction of travel, for forces that oppose motion. Zeroed near a standstill
  // so brakes and rolling resistance don't buzz the car back and forth.
  const dir = u > 0.05 ? 1 : u < -0.05 ? -1 : 0

  // --- 2. drivetrain -----------------------------------------------------------
  paddles.up = car.input.shiftUp
  paddles.down = car.input.shiftDown
  updateGearbox(car, u, throttle, s, setup, car.assists.automaticGears ? undefined : paddles)

  const reversing = throttle === 0 && brake > 0 && u < 0.5 && u > -brakes.reverseSpeed
  const brakeTotal = reversing ? 0 : brake * brakes.maxForce
  stepHybrid(car, throttle, brakeTotal * Math.abs(u) * 0.5, speed, s, setup)

  const ratio = totalRatio(car.gear, setup)
  // The limiter cuts everything. In manual that is where the car stays until the
  // driver takes the next gear.
  const cut = car.shiftTimer > 0 || roadRpm(u, car.gear, setup) >= engine.limiterRpm
  const crankSpeed = (car.rpm * 2 * Math.PI) / 60
  const motorTorque = Math.min(Math.max(car.electricPower, 0) / crankSpeed, setup.hybrid.maxTorque)
  const engineLoad = stepTurbo(car, throttle, s, setup)
  const crankTorque = cut ? 0 : engineTorque(car.rpm, setup) * engineLoad + motorTorque
  // Engine braking is proportional to revs, so it bites hardest in a low gear at
  // high rpm — exactly when you want it, on corner entry after a downshift.
  //
  // Signed by `dir`, because it is a resistance: applied as a plain rearward
  // force it drove a parked car backwards, past 120kph if nobody touched a pedal.
  const brakingTorque = engine.engineBraking * (1 - throttle) * (car.rpm / engine.limiterRpm)
  let driveForce =
    ((crankTorque - dir * brakingTorque) * ratio * gearbox.efficiency) / chassis.wheelRadius

  // Reverse: at a crawl with no throttle, the brake becomes reverse. Cheap, and
  // it means a spin doesn't end the run.
  //
  // Bounded at both ends. Faster than `reverseSpeed` backwards — sent there by a
  // spin or a barrier — the pedal has to slow the car rather than push it on,
  // and the force fades over the last 1m/s so the two regimes don't chatter.
  if (reversing) driveForce = -brakes.reverseForce * brake * Math.min(brakes.reverseSpeed + u, 1)

  // --- 3. weight transfer ------------------------------------------------------
  wheelLoads(car.longitudinalAccel, car.lateralAccel, speed, setup, wheels, aero)
  loads.front = wheels[FL] + wheels[FR]
  loads.rear = wheels[RL] + wheels[RR]

  // --- 4 and 5. each tyre ------------------------------------------------------
  const sinD = Math.sin(delta)
  const cosD = Math.cos(delta)
  // A tyre that is not rolling makes no cornering force, but the softened slip
  // angle below cannot tell: full lock at rest read as 24 degrees of slip and
  // shoved a parked car sideways. Fully faded in by walking pace.
  const rolling01 = Math.min(speed / 0.5, 1)

  let bodyX = 0
  let bodyY = 0
  let moment = -chassis.yawDamping * r
  let surfaceDragForce = 0
  let gripFront = 0
  let gripRear = 0
  let tyreFront = 0
  let tyreRear = 0
  let fxFront = 0
  let fxRear = 0
  let slipFront = 0
  let slipRear = 0

  // The differential sends torque where it can be used, so the drive is shared in
  // proportion to grip. Both rear grips are needed before either rear wheel.
  let rearShare = 0
  for (let i = 0; i < 4; i++) {
    const rear = i === RL || i === RR
    const forwardOf = rear ? -distanceToRear : distanceToFront
    const rightOf = ((i === FR || i === RR ? 1 : -1) * trackOf(rear, setup)) / 2
    const contact = contacts[i]!
    if (surfaces) {
      surfaces(
        car.position.x + sinH * forwardOf + cosH * rightOf,
        car.position.z + cosH * forwardOf - sinH * rightOf,
        contact,
      )
    } else {
      contact.grip = car.surface.grip
      contact.drag = car.surface.drag
    }
    const peak = rear ? tyres.peakGripRear : tyres.peakGripFront
    const load = wheels[i]!
    grips[i] =
      load *
      gripCoefficient(load, peak, tyres) *
      contact.grip *
      (rear && handbrake ? tyres.handbrakeGrip : 1)
    if (rear) rearShare += grips[i]!
    surfaceDragForce += contact.drag * load
  }

  for (let i = 0; i < 4; i++) {
    const rear = i === RL || i === RR
    const forwardOf = rear ? -distanceToRear : distanceToFront
    const rightOf = ((i === FR || i === RR ? 1 : -1) * trackOf(rear, setup)) / 2
    const grip = grips[i]!

    // Softened denominator: the true expression divides by forward speed, which is
    // singular at rest. Below the threshold the damping further down takes over.
    const forward = Math.max(Math.abs(u - r * rightOf), chassis.lowSpeedThreshold)
    const slip = Math.atan2(v + forwardOf * r, forward) - (rear ? 0 : delta)
    const curve = tyreForce(slip, tyres)

    const braking =
      (brakeTotal * (rear ? 1 - brakes.biasFront : brakes.biasFront)) / 2 +
      (rear && handbrake ? brakes.handbrakeForce / 2 : 0)
    const drive = rear && rearShare > 0 ? (driveForce * grip) / rearShare : 0
    const wanted = drive - dir * braking

    // Clamped to what the tyre can put down. With an aid on, enough is held back
    // for the cornering the tyre is already being asked for.
    const aided = wanted * dir < 0 ? car.assists.antiLock : car.assists.tractionControl
    const room = aided ? grip * Math.sqrt(Math.max(1 - curve * curve, 0.04)) : grip
    const fx = clamp(wanted, -room, room)

    // Whatever the friction circle has left. Braking hard in a straight line
    // leaves nothing for turning; easing off returns it gradually. This and the
    // load transfer above are jointly what trail braking is.
    const fy = -curve * Math.sqrt(Math.max(0, grip * grip - fx * fx)) * rolling01

    // Front forces are in the steered wheel's frame; rotate them into the body's.
    const x = rear ? fx : fx * cosD - fy * sinD
    const y = rear ? fy : fx * sinD + fy * cosD
    bodyX += x
    bodyY += y
    moment += forwardOf * y - rightOf * x

    if (rear) {
      gripRear += grip
      tyreRear += fy
      fxRear += fx
      slipRear += slip / 2
    } else {
      gripFront += grip
      tyreFront += fy
      fxFront += fx
      slipFront += slip / 2
    }
  }

  // Power the tyres could not use was never sent: traction control trims the motor
  // before the engine, so the charge stays in the battery.
  if (car.assists.tractionControl && car.electricPower > 0 && driveForce > 0) {
    const unused = clamp(1 - fxRear / driveForce, 0, 1)
    car.battery = Math.min(car.battery + car.electricPower * unused * s, BATTERY_CAPACITY)
    car.electricPower *= 1 - unused
  }

  // --- resistances -------------------------------------------------------------
  const drag = aero.drag * speed
  // Rolling resistance is what makes gravel a trap. Grip alone would let a car
  // carry speed through a run-off and rejoin having lost only a little time;
  // scrubbing speed is what actually ends the lap, which is why the surface has
  // two numbers rather than one.
  const rolling = dir * chassis.rollingResistance * surfaceDragForce

  const forceX = bodyX - drag * u - rolling
  const forceY = bodyY - drag * v

  // --- 6. integrate ------------------------------------------------------------
  const accelX = forceX / chassis.mass
  const accelY = forceY / chassis.mass

  // Weight transfer responds to tyre and aero forces, not to the rotating-frame
  // terms below, so record the force-derived values.
  car.longitudinalAccel = accelX
  car.lateralAccel = accelY

  // `v*r` and `-u*r` are the rotating-frame terms: in a steady corner they are
  // the centripetal acceleration. Dropping them is a common bug that makes the
  // car understeer more the faster it goes, for no reason a tuner can find.
  u += (accelX + v * r) * s
  v += (accelY - u * r) * s
  r += (moment / chassis.yawInertia) * s

  // Brakes stop the car; they don't reverse it.
  if (!reversing && dir !== 0 && Math.sign(u) !== dir && brake > 0 && throttle === 0) u = 0

  // Nothing opposes motion below the `dir` threshold, so without this a car that
  // coasts to a stop never quite does.
  if (dir === 0 && throttle === 0 && brake === 0) u = 0

  // Near a standstill the slip-angle maths is meaningless, so bleed off sideways
  // motion instead of letting it ring. Exponential so it's timestep-independent.
  if (speed < chassis.lowSpeedThreshold) {
    const decay = Math.exp(-chassis.lowSpeedDamping * s)
    v *= decay
    r *= decay
  }

  // --- back to world -----------------------------------------------------------
  car.heading += r * s
  car.yawRate = r

  const sinH2 = Math.sin(car.heading)
  const cosH2 = Math.cos(car.heading)
  car.velocity.x = u * sinH2 + v * cosH2
  car.velocity.z = u * cosH2 - v * sinH2

  car.position.x += car.velocity.x * s
  car.position.z += car.velocity.z * s

  // A NaN anywhere above poisons the car permanently and looks like a freeze.
  // Cheap insurance while the model is still being tuned.
  if (!Number.isFinite(car.position.x) || !Number.isFinite(car.position.z)) {
    resetCar(car)
    return
  }

  // Last, on the position the car actually reached. Telemetry below therefore
  // reports the speed the car had a moment before the barrier took it away —
  // one frame of lag on a number nobody reads mid-impact, in exchange for
  // resolving the contact against a current position rather than a stale one.
  if (walls) resolveWalls(car, dt, walls, setup)

  writeTelemetry(car, {
    speed: Math.hypot(u, v),
    slipFront,
    slipRear,
    loads,
    gripFront,
    gripRear,
    lateralFront: tyreFront,
    lateralRear: tyreRear,
    fxFront,
    fxRear,
    accelX,
    accelY,
    downforce: aero.downforce * speed * speed,
  })
}

/**
 * Put a car back on its feet after a NaN, or on request.
 *
 * Telemetry is cleared along with the state it describes. The NaN path returns
 * from `stepCar` before `writeTelemetry`, so without this the overlay would sit
 * frozen on the numbers from the step that poisoned the car — which reads as the
 * game having hung rather than as a car that reset.
 *
 * Lap and distance go too: R teleports the car to the origin, and leaving it
 * carrying half a lap of progress is how a reset turns into a phantom lap once
 * `game/` starts believing those fields.
 */
export function resetCar(car: Car): void {
  car.position.x = 0
  car.position.z = 0
  car.previousPosition.x = 0
  car.previousPosition.z = 0
  car.heading = 0
  car.previousHeading = 0
  car.velocity.x = 0
  car.velocity.z = 0
  car.yawRate = 0
  car.gear = 1
  car.rpm = 0
  car.shiftTimer = 0
  car.shiftRefused = 0
  car.turboBoost = 0
  car.battery = BATTERY_CAPACITY
  car.electricPower = 0
  car.wings = 0
  car.wingsRequested = false
  car.longitudinalAccel = 0
  car.lateralAccel = 0
  car.lap = 0
  car.distanceAlongTrack = 0
  // R puts the car back on the start line, which is asphalt. Keeping the grip of
  // whatever it was reset out of would make the first step after a trip through
  // the gravel behave as though it were still in it.
  car.surface.grip = 1
  car.surface.drag = 1
  // Otherwise R out of a barrier and the camera keeps shaking on the start line.
  car.impact = 0
  // R is a new car, not a repaired one. Carrying damage through a reset would
  // make the button that exists to recover from a shunt the one thing that
  // cannot recover from a shunt.
  Object.assign(car.damage, createDamage())
  // Off the hot path — only a NaN or a keypress gets here — so rebuilding from
  // the factory is worth it to keep this from drifting as fields are added.
  Object.assign(car.telemetry, createTelemetry())
}

interface TelemetryInput {
  speed: number
  slipFront: number
  slipRear: number
  loads: AxleLoads
  gripFront: number
  gripRear: number
  lateralFront: number
  lateralRear: number
  fxFront: number
  fxRear: number
  accelX: number
  accelY: number
  downforce: number
}

function writeTelemetry(car: Car, t: TelemetryInput): void {
  const out = car.telemetry
  out.speed = t.speed
  out.rpm = car.rpm
  out.gear = car.gear
  out.slipAngleFront = t.slipFront
  out.slipAngleRear = t.slipRear
  out.loadFront = t.loads.front
  out.loadRear = t.loads.rear
  out.downforce = t.downforce
  out.longitudinalG = t.accelX / 9.81
  out.lateralG = t.accelY / 9.81
  out.gripUsageFront = t.gripFront > 0 ? Math.hypot(t.fxFront, t.lateralFront) / t.gripFront : 0
  out.gripUsageRear = t.gripRear > 0 ? Math.hypot(t.fxRear, t.lateralRear) / t.gripRear : 0
  out.driveForce = t.fxRear
}
