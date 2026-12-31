import type { CarSetup } from '../carSetup'

/**
 * The 2026 car.
 *
 * Fixed by the regulations: 768kg minimum mass with driver, 3.4m wheelbase, 1.9m
 * width, about 400kW of combustion and up to 350kW of electric power. The rest
 * (aero, tyres, inertia) is published nowhere and is fitted to what the car does:
 * top speed, braking, cornering, and a scripted lap against the real 2026
 * Singapore pole. `calibration.test.ts` holds it to those.
 */
export const ferrari2026: CarSetup = {
  chassis: {
    // Minimum weight plus a qualifying load of fuel.
    mass: 778,
    yawInertia: 960,
    wheelbase: 3.4,
    width: 1.9,
    frontWeightBias: 0.45,
    cgHeight: 0.29,
    wheelRadius: 0.355,
    rollingResistance: 0.013,
    yawDamping: 1200,
    lowSpeedThreshold: 3,
    lowSpeedDamping: 6,
  },

  engine: {
    idleRpm: 4000,
    limiterRpm: 12800,
    // 400kW from 10500rpm, where the fuel flow limit bites: past it torque falls
    // as fast as revs rise.
    torqueCurve: [
      { rpm: 4000, torque: 255 },
      { rpm: 6000, torque: 315 },
      { rpm: 8000, torque: 350 },
      { rpm: 10500, torque: 364 },
      { rpm: 11500, torque: 332 },
      { rpm: 12800, torque: 290 },
    ],
    engineBraking: 45,
    // The real one is turbocharged, but the motor covers the lag.
    turbo: null,
  },

  gearbox: {
    // 8th runs to about 350kph at the limiter, 1st to about 105.
    ratios: [3.35, 2.52, 2.01, 1.68, 1.44, 1.26, 1.12, 1.0],
    finalDrive: 4.92,
    efficiency: 0.95,
    upshiftRpm: 12300,
    downshiftRpm: 8300,
    shiftTime: 0.04,
    downshiftSafety: 0.97,
  },

  brakes: {
    maxForce: 33000,
    biasFront: 0.6,
    handbrakeForce: 9000,
    reverseForce: 3000,
    // ~30kph. Enough to back out of a barrier, not a way to travel.
    reverseSpeed: 8.3,
  },

  suspension: {
    springRateFront: 200000,
    springRateRear: 180000,
    // Roughly a third of the roll stiffness the springs already provide. Their
    // ratio starts near the static weight split so the car is balanced before
    // anyone touches it.
    antiRollFront: 90000,
    antiRollRear: 78000,
    rollCentreFront: 0.035,
    rollCentreRear: 0.055,
    // Overall width less one 280mm front or 375mm rear tyre.
    trackFront: 1.62,
    trackRear: 1.525,
  },

  tyres: {
    // Peaks at ~9 degrees of slip and holds ~87% of peak grip at 3x that, which
    // is the "slidey but catchable" window the whole design rests on. Raising
    // `curvature` pushes the peak much further out and makes the car feel numb;
    // it is more sensitive than it looks.
    stiffness: 11,
    shape: 1.6,
    curvature: 0.4,
    peakGripFront: 2.02,
    peakGripRear: 2.1,
    handbrakeGrip: 0.45,
    /**
     * Conservative on purpose. Real slicks sit nearer 0.15-0.30, but with load
     * transfer that is instant rather than damped, a strong value makes the car
     * snap at the limit instead of slide.
     */
    loadSensitivity: 0.08,
    // Static load on one corner, rounded, so `peakGrip` means "grip at rest".
    nominalLoad: 1900,
  },

  aero: {
    downforce: 3.2,
    balanceFront: 0.44,
    drag: 0.92,
    openDownforce: 0.55,
    openDrag: 0.56,
    wingTime: 0.35,
  },

  hybrid: {
    maxPower: 350_000,
    normalPower: 250_000,
    maxTorque: 480,
    chargePower: 300_000,
    recovery: 0.95,
  },

  steering: {
    maxAngle: 0.42,
    highSpeedFactor: 0.35,
    falloffSpeed: 70,
  },
}
