/**
 * What a car is made of: every tuning number, in one mutable object per car.
 *
 * The numbers themselves are in `cars/`, one file each. This is their shape.
 *
 * Mutable on purpose: the lil-gui panel (`ui/tuningPanel.ts`) binds directly to
 * these fields, so a slider drag changes the car on the very next physics step.
 * Nothing here is cached or precomputed downstream — derived quantities like the
 * CG-to-axle distances are recomputed every step from these numbers, which costs
 * a few multiplies and buys live tuning. That trade is the whole point: PLAN.md
 * budgets 6-8 hours of tuning passes, and a reload per change would eat them.
 *
 * This module and `cars/` are dependency leaves — they import only each other, so
 * the rest of `physics/` may import them without creating a cycle.
 */

import { ferrari2026 } from './cars/ferrari2026'

export const GRAVITY = 9.81

export interface TorqueCurvePoint {
  /** Engine speed, rpm. */
  rpm: number
  /** Crank torque at that speed, Nm. */
  torque: number
}

export interface TyreSetup {
  /**
   * Pacejka-style shape parameters. These describe the *shape* of the curve —
   * rise, peak, fall-off — normalised so the peak is 1.0. Actual force is this
   * coefficient times the axle's available grip.
   */
  stiffness: number
  shape: number
  curvature: number
  /** Peak friction coefficient, multiplied by vertical load. Front. */
  peakGripFront: number
  /** Peak friction coefficient, multiplied by vertical load. Rear. */
  peakGripRear: number
  /** Rear grip multiplier while the handbrake is pulled. */
  handbrakeGrip: number

  /**
   * How much the friction coefficient falls as a tyre is loaded up.
   *
   *   mu = peakGrip * (1 - loadSensitivity * (Fz / nominalLoad - 1))
   *
   * Real tyres are sub-linear in load: doubling the vertical load on a tyre
   * gives less than double the grip. That single fact is what makes lateral
   * weight transfer *cost* an axle grip rather than merely rearrange it, and
   * therefore what makes anti-roll bars, roll centres, and a lifted inside wheel
   * mean anything at all.
   *
   * At 0 the four-wheel load model is invisible and the car behaves exactly like
   * the per-axle bicycle model — which is how the migration was verified. Real
   * slicks are around 0.15-0.30.
   */
  loadSensitivity: number
  /** Load, N, at which mu is exactly `peakGrip`. Set near the static corner load. */
  nominalLoad: number
}

/**
 * Springs, bars, and the geometry that decides how load moves side to side.
 *
 * The single most useful thing in here is the *ratio* of the two anti-roll bar
 * rates. It decides how the car's lateral load transfer is split between the
 * axles, and because tyre grip is sub-linear in load (`TyreSetup.loadSensitivity`),
 * the axle taking more of the transfer loses more total grip. That is the
 * mechanism behind the oldest setup lever in motorsport: stiffen the front bar
 * to add understeer, stiffen the rear to add oversteer. Nothing scripts it.
 *
 * Rates are wheel rates, already through the motion ratio — modelling rockers
 * and pushrods would be a lot of trigonometry to arrive back at one number.
 */
export interface SuspensionSetup {
  /** Wheel rate, N/m. F1 is very stiff: ~200 N/mm. */
  springRateFront: number
  springRateRear: number
  /**
   * Anti-roll bar rates, Nm/rad, added to the roll stiffness each axle gets
   * from its springs.
   */
  antiRollFront: number
  antiRollRear: number
  /**
   * Roll centre heights, m. The lateral force reacts partly through the
   * suspension links at this height (instantly, causing no roll) and partly
   * through the springs above it (causing roll). Low roll centres are why F1
   * cars transfer load smoothly rather than jacking up on their outside wheels.
   */
  rollCentreFront: number
  rollCentreRear: number
  /** Track widths, m — the lever arm lateral transfer acts over. */
  trackFront: number
  trackRear: number
}

/**
 * A turbocharger, as the driver meets it: the power arrives late.
 *
 * `engine.torqueCurve` is the torque at full boost. Without boost only `offBoost`
 * of it is there, and the rest comes as the turbo spins up.
 */
export interface TurboSetup {
  /** Fraction of the torque curve left with no boost at all. */
  offBoost: number
  /**
   * Time constant of the boost building at the rev limiter, s. Exhaust flow drives
   * it, so it takes proportionally longer at lower revs.
   */
  spoolTime: number
  /** Time constant of the boost dying away once the driver lifts, s. */
  releaseTime: number
}

export interface CarSetup {
  chassis: {
    /** kg */
    mass: number
    /** Yaw moment of inertia, kg m^2. Lower = the car rotates more eagerly. */
    yawInertia: number
    /** Front axle to rear axle, m. */
    wheelbase: number
    /**
     * Overall bodywork width, m — 2026 regulations put it at 1.9.
     *
     * The tyre model never sees this; a bicycle model has no width. It exists
     * because the barriers stop the bodywork rather than the centreline, so the
     * collision solver needs to know how far the car sticks out sideways.
     */
    width: number
    /** Fraction of static weight on the front axle. */
    frontWeightBias: number
    /** Centre of gravity height, m. Drives how much load transfers. */
    cgHeight: number
    /** m */
    wheelRadius: number
    /** Rolling resistance coefficient, applied to total vertical load. */
    rollingResistance: number
    /**
     * Artificial yaw damping, Nm per rad/s. Not physical — it stands in for the
     * stabilising effects a 2D model has no room for (suspension geometry, tyre
     * relaxation length). Raise it if the car feels nervous rather than slidey.
     */
    yawDamping: number
    /**
     * Below this forward speed (m/s) the slip-angle maths goes singular, so we
     * soften the denominator and bleed off lateral velocity instead.
     */
    lowSpeedThreshold: number
    /** Rate, 1/s, at which lateral velocity and yaw bleed off below that speed. */
    lowSpeedDamping: number
  }

  engine: {
    idleRpm: number
    limiterRpm: number
    /** Interpolated linearly between points; extended flat beyond the ends. */
    torqueCurve: TorqueCurvePoint[]
    /** Crank torque resisting rotation off-throttle, Nm. */
    engineBraking: number
    /** Null for an engine that answers the throttle at once. */
    turbo: TurboSetup | null
  }

  gearbox: {
    /** Forward ratios, first to top. As many as the car has. */
    ratios: number[]
    finalDrive: number
    /** Fraction of crank torque reaching the wheels. */
    efficiency: number
    upshiftRpm: number
    downshiftRpm: number
    /** Torque-cut duration per shift, seconds. */
    shiftTime: number
    /**
     * A downshift is refused if it would land above this fraction of the
     * limiter. Without it the box grabs a lower gear under braking and bounces
     * off the rev limiter, which both sounds and feels wrong.
     */
    downshiftSafety: number
  }

  brakes: {
    /** Total force at full pedal, N, before the grip limit applies. */
    maxForce: number
    /** Fraction of brake force at the front axle. */
    biasFront: number
    /** Extra rear force from the handbrake, N. */
    handbrakeForce: number
    /** Force applied when reversing off the brake pedal at a standstill, N. */
    reverseForce: number
    /** Speed reverse runs out at, m/s. Past it the pedal is a brake again. */
    reverseSpeed: number
  }

  suspension: SuspensionSetup

  tyres: TyreSetup

  aero: {
    /** Downforce = coefficient * speed^2, N. */
    downforce: number
    /** Fraction of downforce over the front axle. */
    balanceFront: number
    /** Drag = coefficient * speed^2, N. */
    drag: number
    /** What is left of each with the wings fully open (Straight Mode). */
    openDownforce: number
    openDrag: number
    /** Seconds for the flaps to travel. */
    wingTime: number
  }

  hybrid: {
    /** Regulation ceiling on motor power either way, W. */
    maxPower: number
    /** What it deploys without the driver holding Boost, W. */
    normalPower: number
    /** The motor cannot out-torque this at the crank, Nm. */
    maxTorque: number
    /** Banked from the engine while the driver is off the throttle, W. */
    chargePower: number
    /** Fraction of braking energy that reaches the battery. */
    recovery: number
  }

  steering: {
    /** Steering angle at full lock and low speed, radians. */
    maxAngle: number
    /**
     * Lock is scaled toward this fraction as speed rises to `falloffSpeed`.
     * This is what stops full lock at 300kph from spinning the car instantly.
     */
    highSpeedFactor: number
    /** Speed, m/s, at which the high-speed factor is fully applied. */
    falloffSpeed: number
  }
}

/** The car used by anything that is not told which, and by the tests. */
export const carSetup: CarSetup = ferrari2026
