/**
 * The single mutable state container.
 *
 * Deliberately plain and mutable: allocating fresh state for every car at 60Hz
 * creates GC pressure that shows up as frame hitching. See ARCHITECTURE.md.
 *
 * Only `physics/` and `game/` may write to this. Everything else reads.
 */

import { vec2, type Vec2 } from './math'

/** Normalised driver intent. Produced identically by `input/` and `ai/`. */
export interface InputState {
  /** -1 full left .. 1 full right */
  steer: number
  /** 0 .. 1 */
  throttle: number
  /** 0 .. 1 */
  brake: number
  handbrake: boolean
  /** True for exactly one step per press, so a tap is never lost or doubled. */
  shiftUp: boolean
  shiftDown: boolean
  /** Held: deploy everything the battery is allowed to give. */
  boost: boolean
  /** Ask for the wings to open. They close by themselves. */
  straightMode: boolean
}

export const createInputState = (): InputState => ({
  steer: 0,
  throttle: 0,
  brake: 0,
  handbrake: false,
  shiftUp: false,
  shiftDown: false,
  boost: false,
  straightMode: false,
})

/**
 * What the car is currently driving on, reduced to the two numbers the physics
 * needs.
 *
 * Declared here for the same reason `InputState` is: it is a contract between
 * two modules that must not import each other. `track/` knows that gravel is
 * gravel; `physics/` only ever needs to know that grip is scaled by 0.38 and
 * rolling resistance by 12. Passing the reduced form keeps `physics/` free of
 * any notion of a circuit — which is what lets the whole model still run in Node
 * with no track at all.
 */
export interface SurfaceContact {
  /** Multiplies available tyre grip. 1 is dry asphalt. */
  grip: number
  /** Multiplies rolling resistance. 1 is dry asphalt. */
  drag: number
}

/** Dry asphalt — the default, and what a car with no track under it drives on. */
export const createSurfaceContact = (): SurfaceContact => ({ grip: 1, drag: 1 })

/**
 * A point of bodywork found inside a barrier, reduced to what a collision solver
 * needs: how far in, and which way is out.
 *
 * Declared here for the same reason `SurfaceContact` is. `track/` knows the wall
 * follows the road out past the run-off and curves with it; `physics/` only ever
 * needs a plane. Reducing it here means the collision solver has no notion of a
 * circuit and still runs in Node against a flat test wall.
 */
export interface WallContact {
  /** Metres of overlap between the probe disc and the barrier. Never negative. */
  depth: number
  /** Unit normal pointing back out of the wall, toward the road. */
  normalX: number
  normalZ: number
}

export const createWallContact = (): WallContact => ({ depth: 0, normalX: 0, normalZ: 1 })

/**
 * Ask whether a disc of radius `radius` at this world point overlaps a barrier.
 *
 * A radius rather than a bare point because the barrier stops the bodywork, and
 * the caller is the only one that knows how wide the car is. Answering for a
 * point and letting the physics add its own half-width does not work: the query
 * would have to report every point that is merely *near* a wall, and "near"
 * would be a number `track/` had no basis to pick.
 *
 * Returns false and leaves `out` alone when it is clear, so the common case —
 * every car, almost every step — writes nothing. `physics/stepCar` takes one of
 * these optionally: with no query the car drives in an empty plane, which is
 * exactly what the physics tests want.
 */
export type WallQuery = (x: number, z: number, radius: number, out: WallContact) => boolean

/** What is under one point on the road. Called once per contact patch per step. */
export type SurfaceQuery = (x: number, z: number, out: SurfaceContact) => void

/**
 * How broken each part of the car is: 0 is factory-fresh, 1 is gone.
 *
 * Only the parts whose loss the vehicle model can actually express are listed.
 * A bicycle model has no suspension travel and no wheels to lose, so a
 * `wishbone` field here would be a number nothing could read — and damage that
 * changes nothing is the forgiving-damage-model CLAUDE.md is written against.
 * The three here all land on aerodynamics, which is the one thing a 2D model
 * with per-axle load *can* feel properly.
 *
 * Declared in `core/` for the usual reason: `render/` has to draw a bent wing
 * and `ui/` has to display it, and neither may import `physics/`.
 *
 * Monotonic. Nothing repairs a car mid-session except a reset.
 */
export interface CarDamage {
  frontWing: number
  rearWing: number
  floor: number
}

export const createDamage = (): CarDamage => ({ frontWing: 0, rearWing: 0, floor: 0 })

/**
 * Read-only-by-convention diagnostics, refreshed every physics step.
 *
 * Written by `physics/`, read by `ui/`. It lives on the car rather than being
 * returned from `stepCar` so there is nothing to allocate at 60Hz. Tuning the
 * tyre model without these numbers on screen is guesswork — PLAN.md calls that
 * out as M1's first trap.
 */
export interface CarTelemetry {
  /** m/s */
  speed: number
  rpm: number
  gear: number
  /** Radians. Positive means the axle is sliding toward the outside of the turn. */
  slipAngleFront: number
  slipAngleRear: number
  /** Newtons. */
  loadFront: number
  loadRear: number
  /** Aerodynamic downforce, N. */
  downforce: number
  /** Body-frame accelerations in g. */
  longitudinalG: number
  lateralG: number
  /** 0..1 — how much of each axle's friction circle is spent. >1 means sliding. */
  gripUsageFront: number
  gripUsageRear: number
  /** Net longitudinal force at the driven axle, N. Negative under braking. */
  driveForce: number
}

export const createTelemetry = (): CarTelemetry => ({
  speed: 0,
  rpm: 0,
  gear: 1,
  slipAngleFront: 0,
  slipAngleRear: 0,
  loadFront: 0,
  loadRear: 0,
  downforce: 0,
  longitudinalG: 0,
  lateralG: 0,
  gripUsageFront: 0,
  gripUsageRear: 0,
  driveForce: 0,
})

/**
 * Driving aids. Explicit, separate, and shown to the player when they are on.
 */
export interface Assists {
  automaticGears: boolean
  /** Keeps back enough grip to steer with, on the throttle and on the brakes. */
  tractionControl: boolean
  antiLock: boolean
}

/**
 * Per-car state. `previous*` fields hold the pose from the last physics step so
 * `render/` can interpolate between steps — without them, motion micro-stutters.
 */
export interface Car {
  id: number
  isPlayer: boolean

  position: Vec2
  /** Heading in radians; 0 faces +z. */
  heading: number
  velocity: Vec2
  /** Rotation rate in rad/s. */
  yawRate: number

  previousPosition: Vec2
  previousHeading: number

  input: InputState

  // Drivetrain. Structurally a `physics/gearbox.GearboxState` — the shape is
  // declared here because `core/` imports nothing, by design.
  /** 1-based. */
  gear: number
  rpm: number
  /** Seconds of torque cut remaining after a shift. */
  shiftTimer: number
  /** Counts down after a downshift that would have over-revved was refused, s. */
  shiftRefused: number
  assists: Assists
  /** Turbo boost, 0 to 1 of its full pressure. Stays at 0 on a car without one. */
  turboBoost: number

  /** Energy store, J. */
  battery: number
  /** Electrical power now, W. Positive drives the car, negative is harvesting. */
  electricPower: number
  /** Wing position: 0 is Corner Mode, 1 is fully open Straight Mode. */
  wings: number
  /** Latched by the driver's request, dropped on the brakes or outside a zone. */
  wingsRequested: boolean
  /** Written by `game/`: is this part of the lap a Straight Mode zone? */
  wingsAllowed: boolean

  /**
   * Body-frame longitudinal acceleration, m/s^2, from the previous step.
   *
   * Weight transfer depends on acceleration, and acceleration depends on grip,
   * which depends on weight transfer. Rather than solve that implicitly, we feed
   * back last step's value — one step of lag at 60Hz, which is 16ms and
   * invisible, in exchange for a closed-form step.
   */
  longitudinalAccel: number

  /**
   * Body-frame lateral acceleration, m/s^2, rightward, from the previous step.
   *
   * Same one-step feedback as `longitudinalAccel`, for the same reason: load
   * transfer depends on acceleration and acceleration depends on load. 16ms of
   * lag at 60Hz, in exchange for a closed-form step.
   */
  lateralAccel: number

  /**
   * Written by `game/` from the track query, read by `physics/`.
   *
   * A step reads the surface found under the car at the *end of the previous*
   * step — the same one-frame feedback as the accelerations above, and for the
   * same reason: locating the car needs its new position, and the physics needs
   * the surface before it moves. 16ms of lag at the moment two wheels cross a
   * white line is not something a driver can perceive.
   */
  surface: SurfaceContact

  /**
   * How hard the car last hit something, in m/s of closing speed, decaying to
   * zero over about a second.
   *
   * A decaying scalar rather than an event because the things that read it are
   * frame-based and an event is easy to miss: `render/` shakes the camera by it
   * every frame, and audio and damage will want the same number. The peak is
   * kept rather than the latest, so scraping a wall for half a second does not
   * read as gentler than the moment you arrived at it.
   *
   * Written by `physics/`; nothing else may write it.
   */
  impact: number

  /**
   * What the barriers have taken off the car so far.
   *
   * Written by `physics/` only, and never downward — the one thing that clears
   * it is `resetCar`. Read by `physics/` itself for aerodynamics, by `render/`
   * to bend the bodywork, and by `ui/` to show it.
   */
  damage: CarDamage

  telemetry: CarTelemetry

  lap: number
  /** Metres travelled along the centreline; drives standings and lap validation. */
  distanceAlongTrack: number
}

/** Usable swing of the 2026 energy store, J. Here because the dash reads it too. */
export const BATTERY_CAPACITY = 4_000_000

export function createCar(id: number, isPlayer = false): Car {
  return {
    id,
    isPlayer,
    position: vec2(),
    heading: 0,
    velocity: vec2(),
    yawRate: 0,
    previousPosition: vec2(),
    previousHeading: 0,
    input: createInputState(),
    gear: 1,
    rpm: 0,
    shiftTimer: 0,
    shiftRefused: 0,
    assists: { automaticGears: true, tractionControl: false, antiLock: false },
    turboBoost: 0,
    battery: BATTERY_CAPACITY,
    electricPower: 0,
    wings: 0,
    wingsRequested: false,
    wingsAllowed: true,
    longitudinalAccel: 0,
    lateralAccel: 0,
    surface: createSurfaceContact(),
    impact: 0,
    damage: createDamage(),
    telemetry: createTelemetry(),
    lap: 0,
    distanceAlongTrack: 0,
  }
}

export type RacePhase = 'idle' | 'countdown' | 'racing' | 'finished'

export interface RaceState {
  phase: RacePhase
  totalLaps: number
  /** Car ids, leader first. */
  standings: number[]
}

/**
 * Everything the simulation owns.
 *
 * Note what is *not* here: the circuit. `World` held a `track: null` placeholder
 * for a while, waiting for a type it could never name — `core/` imports nothing,
 * so a `TrackData` field here would mean either moving the track types down into
 * `core/` or inverting the dependency that keeps the module table working. The
 * alternative turned out to be free: `main.ts` builds the circuit and hands it to
 * the two systems that actually need it, the race director and the renderer.
 * Nothing ever asked `World` for the track, so nothing lost anything.
 *
 * What the cars carry instead is the *answer* the track gave: distance along the
 * lap, lap count, and the surface underneath. Those are numbers `core/` can name.
 */
export interface World {
  /** Accumulated simulation time in ms. The only clock for game timing. */
  time: number
  cars: Car[]
  race: RaceState
}

export function createWorld(): World {
  return {
    time: 0,
    cars: [],
    race: { phase: 'idle', totalLaps: 3, standings: [] },
  }
}
