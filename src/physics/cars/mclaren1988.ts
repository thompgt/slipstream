import type { CarSetup } from '../carSetup'

/**
 * The 1988 McLaren MP4/4.
 *
 * Published: 540kg without driver, 2.875m wheelbase, 2.134m width, both tracks, six
 * gears, and a 1.5-litre turbo V6 giving 424Nm at 10000rpm and 504kW at 12500. The
 * rest is estimated: no source was found for the gear ratios, the aero, the tyres or
 * the turbo's response. What holds them is the top speed, 333kph at Hockenheim, see
 * `mclaren1988.test.ts`.
 *
 * Next to the 2026 car it is lighter and simpler, with less downforce and grip, no
 * battery, wings that do not move, and power that arrives late.
 *
 * Not in `CAR_SETUPS` yet: an id there needs looks to go with it.
 */
export const mclaren1988: CarSetup = {
  chassis: {
    // 540kg, a driver, and some fuel.
    mass: 640,
    yawInertia: 760,
    wheelbase: 2.875,
    width: 2.134,
    frontWeightBias: 0.4,
    cgHeight: 0.3,
    wheelRadius: 0.33,
    rollingResistance: 0.013,
    yawDamping: 1200,
    lowSpeedThreshold: 3,
    lowSpeedDamping: 6,
  },

  engine: {
    idleRpm: 4000,
    limiterRpm: 13000,
    torqueCurve: [
      { rpm: 4000, torque: 200 },
      { rpm: 6000, torque: 300 },
      { rpm: 8000, torque: 390 },
      { rpm: 10000, torque: 424 },
      { rpm: 12500, torque: 385 },
      { rpm: 13000, torque: 360 },
    ],
    engineBraking: 45,
    turbo: {
      // About what 1.5 litres makes unblown.
      offBoost: 0.3,
      spoolTime: 0.3,
      releaseTime: 0.5,
    },
  },

  gearbox: {
    ratios: [2.9, 2.2, 1.75, 1.43, 1.19, 1.0],
    finalDrive: 4.55,
    efficiency: 0.95,
    upshiftRpm: 12500,
    downshiftRpm: 8300,
    // A hand off the wheel and a lever through a gate.
    shiftTime: 0.2,
    downshiftSafety: 0.97,
  },

  brakes: {
    maxForce: 24000,
    biasFront: 0.6,
    handbrakeForce: 9000,
    reverseForce: 3000,
    reverseSpeed: 8.3,
  },

  suspension: {
    springRateFront: 200000,
    springRateRear: 180000,
    antiRollFront: 90000,
    antiRollRear: 78000,
    rollCentreFront: 0.035,
    rollCentreRear: 0.055,
    trackFront: 1.824,
    trackRear: 1.67,
  },

  tyres: {
    stiffness: 11,
    shape: 1.6,
    curvature: 0.4,
    peakGripFront: 1.7,
    peakGripRear: 1.8,
    handbrakeGrip: 0.45,
    loadSensitivity: 0.08,
    nominalLoad: 1570,
  },

  aero: {
    downforce: 2.1,
    balanceFront: 0.4,
    drag: 0.58,
    // Fixed wings: open is the same as closed.
    openDownforce: 1,
    openDrag: 1,
    wingTime: 0.35,
  },

  // No battery and no motor.
  hybrid: {
    maxPower: 0,
    normalPower: 0,
    maxTorque: 0,
    chargePower: 0,
    recovery: 0,
  },

  steering: {
    maxAngle: 0.42,
    highSpeedFactor: 0.35,
    falloffSpeed: 70,
  },
}
