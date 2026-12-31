/**
 * The 1988 McLaren MP4/4.
 *
 * Low, flat and long in the nose, with the driver lying down in it. The published
 * dimensions are the wheelbase, length, width, height and both tracks; everything
 * else is measured off photographs. White and fluorescent red as the real one was,
 * and like the other car it carries no sponsors.
 */

import * as THREE from 'three'
import { CARS } from '../../core/cars'
import type { CameraRig } from '../cameras'
import { paintTexture } from '../canvas'
import {
  hung,
  label,
  LETTERING,
  mouth,
  station,
  type Bucket,
  type CarDimensions,
  type CarModel,
  type MaterialName,
} from '../carKit'
import { buildCockpit1988 } from '../cockpit1988'
import { buildHelmet, SENNA } from '../helmet'
import { random } from '../random'
import {
  blade,
  cutout,
  foil,
  loft,
  mirrored,
  plate,
  smooth,
  strut,
  symmetric,
  type Section,
} from '../shapes'

const ENTRY = CARS['mclaren-1988']

const CAR = {
  length: 4.394,
  width: 2.134,
  /** To the top of the roll hoop. */
  height: 0.94,
  wheelbase: 2.875,

  frontAxle: 1.35,
  rearAxle: -1.525,
  noseTip: 2.4,
  tail: -1.994,

  /** Half of each published track. */
  frontWheel: 0.912,
  rearWheel: 0.835,

  /** 13-inch wheels, to the edge you can see. */
  rimRadius: 0.178,
  frontTyreRadius: 0.32,
  rearTyreRadius: 0.33,
  frontTyreWidth: 0.31,
  rearTyreWidth: 0.43,
} as const satisfies CarDimensions

const RED = '#e02408'
const WHITE = '#e4e1da'
const BLACK = '#131315'

// --- livery ------------------------------------------------------------------

/**
 * The livery sheet: the car from the side below, the nose from above over it, and a
 * strip of plain colours along the top for the wings.
 *
 * One view is not enough for this car. The white of the nose comes back to a point in
 * front of the windscreen, and from the side that point cannot be seen.
 */
const SHEET = { width: 2048, height: 1024 }
/** Fractions of the sheet's height, from the bottom. */
const SIDE = 0.5
const PLAN = { from: 0.5, to: 0.94, halfWidth: 0.9 }
const PLAIN = [RED, WHITE, BLACK] as const

const alongU = (z: number): number => (z - CAR.tail) / CAR.length
const planV = (x: number): number =>
  PLAN.from + ((x / PLAN.halfWidth + 1) / 2) * (PLAN.to - PLAN.from)

/** Where the red round the cockpit starts and stops, z, low down and at the top. */
const COLLAR = { front: [1.5, 1.32], point: 0.98, back: [0.9, 0.62] } as const
/** The same for the red at the back: z at the floor, and at the top of the car. */
const STERN = [-0.42, -1.2] as const

function livery(): THREE.CanvasTexture | null {
  const { width, height } = SHEET
  const x = (z: number): number => alongU(z) * width
  const y = (metres: number): number => (1 - metres * SIDE) * height
  const dice = random(0x1988)
  return paintTexture(width, height, (g) => {
    const area = (colour: string, points: [number, number][]): void => {
      g.fillStyle = colour
      g.beginPath()
      for (const [px, py] of points) g.lineTo(px, py)
      g.closePath()
      g.fill()
    }
    g.fillStyle = WHITE
    g.fillRect(0, 0, width, height)

    // From the side.
    const [frontLow, frontHigh] = COLLAR.front
    const [backLow, backHigh] = COLLAR.back
    area(RED, [
      [x(frontLow), y(0.05)],
      [x(frontHigh), y(0.5)],
      [x(frontHigh), y(0.64)],
      [x(backHigh), y(0.64)],
      [x(backLow), y(0.05)],
    ])
    area(RED, [
      [x(STERN[0]), y(0)],
      [x(STERN[1]), y(0.62)],
      [x(STERN[1]), y(1)],
      [0, y(1)],
      [0, y(0)],
    ])
    // Bare black under the cockpit, between the wheel and the sidepod.
    area(BLACK, [
      [x(1.28), y(0.05)],
      [x(1.12), y(0.3)],
      [x(0.49), y(0.36)],
      [x(0.49), y(0.05)],
    ])
    g.fillStyle = BLACK
    g.fillRect(0, y(0.085), width, height)
    // Louvres along the engine cover.
    for (let i = 0; i < 10; i++) {
      const z = -0.36 - i * 0.075
      const top = 0.735 - i * 0.006
      area('#0b0b0c', [
        [x(z), y(top)],
        [x(z - 0.045), y(top)],
        [x(z - 0.075), y(top - 0.085)],
        [x(z - 0.03), y(top - 0.085)],
      ])
    }
    // Panel gaps.
    g.strokeStyle = 'rgba(20, 20, 24, 0.55)'
    g.lineWidth = 1.5
    for (const z of [1.72, 0.12, -0.28, -0.95]) {
      g.beginPath()
      g.moveTo(x(z), y(0.09))
      g.lineTo(x(z), y(0.52))
      g.stroke()
    }
    // Road dirt along the flanks. It shows more on white, so there is less of it.
    for (let i = 0; i < 1200; i++) {
      const high = 0.09 + 0.24 * dice() ** 2.6
      g.fillStyle = `rgba(40, 34, 30, ${0.03 + 0.12 * dice()})`
      g.fillRect(x(1.1 - dice() ** 0.8 * 2.6), y(high), 1 + dice() * 7, 1 + dice() * 1.5)
    }

    // From above: red from the collar back to the screen, with the white nose
    // running into it as a point.
    const v = (across: number): number => (1 - planV(across)) * height
    g.save()
    g.beginPath()
    g.rect(0, (1 - PLAN.to) * height, width, (PLAN.to - PLAN.from) * height)
    g.clip()
    const edge = 0.24
    area(RED, [
      [x(frontHigh), v(-edge)],
      [x(COLLAR.point), v(0)],
      [x(frontHigh), v(edge)],
      [x(frontHigh), v(0.5)],
      [x(backHigh), v(0.5)],
      [x(backHigh), v(-0.5)],
      [x(frontHigh), v(-0.5)],
    ])
    g.restore()

    for (const [i, colour] of PLAIN.entries()) {
      g.fillStyle = colour
      g.fillRect((i * width) / PLAIN.length, 0, width / PLAIN.length, (1 - PLAN.to) * height)
    }
  })
}

/** Decide, face by face, which part of the sheet it is painted from. */
function wrap(paint: THREE.BufferGeometry): void {
  const position = paint.getAttribute('position')
  const uv = paint.getAttribute('uv')
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  const c = new THREE.Vector3()
  const middle = new THREE.Vector3()
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i)
    b.fromBufferAttribute(position, i + 1)
    c.fromBufferAttribute(position, i + 2)
    middle.copy(a).add(b).add(c).divideScalar(3)
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize()
    const plain = plainColour(middle, normal)
    const above = middle.z > COLLAR.back[1] && normal.y > 0.62
    for (const [k, p] of [a, b, c].entries()) {
      if (plain !== null) {
        uv.setXY(i + k, (PLAIN.indexOf(plain) + 0.5) / PLAIN.length, (1 + PLAN.to) / 2)
      } else if (above) uv.setXY(i + k, alongU(p.z), planV(p.x))
      else uv.setXY(i + k, alongU(p.z), p.y * SIDE)
    }
  }
}

/** The wings are one colour to a part, whatever is beside or above them. */
function plainColour(at: THREE.Vector3, normal: THREE.Vector3): (typeof PLAIN)[number] | null {
  const inwards = normal.x * Math.sign(at.x) < -0.5
  if (at.z < -1.4 && at.y > 0.36) {
    if (Math.abs(at.x) > 0.485) return inwards ? BLACK : RED
    return at.y > REAR_FLAP_FOOT ? WHITE : RED
  }
  // The mirrors.
  if (at.z > 0.5 && at.z < 0.7 && Math.abs(at.x) > 0.325 && at.y > 0.6) return RED
  if (at.z > 1.6 && Math.abs(at.x) > 0.735 && inwards) return BLACK
  return null
}

/** Lettering, all on one sheet. */
function lettering(): THREE.CanvasTexture | null {
  return paintTexture(LETTERING.width, LETTERING.height, (g) => {
    g.clearRect(0, 0, LETTERING.width, LETTERING.height)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const write = (text: string, font: string, x: number, y: number, colour: string): void => {
      g.font = font
      g.fillStyle = colour
      g.fillText(text, x, y)
    }
    write(ENTRY.number, '900 230px Arial, sans-serif', 256, 136, '#b81400')
    write(ENTRY.number, '900 230px Arial, sans-serif', 768, 136, '#f4f2ec')
    write('SLIPSTREAM', '900 118px Arial, sans-serif', 512, 326, '#141416')
    write(ENTRY.driver, '800 84px Arial, sans-serif', 256, 446, '#141416')
  })
}

/** Rectangles on the lettering sheet: left, top, width, height in pixels. */
const LABELS = {
  redNumber: [90, 30, 332, 212],
  whiteNumber: [602, 30, 332, 212],
  name: [70, 262, 884, 128],
  driver: [40, 396, 432, 100],
} as const

function labels(paint: THREE.Mesh): THREE.BufferGeometry[] {
  // On the nose, read from in front of the car.
  const placed = [
    label(LABELS.redNumber, paint, [0, 0.27, 2.02], [-0.085, 0, 0], [0, 0.02, -0.075]),
  ]
  for (const side of [-1, 1]) {
    placed.push(
      // On the front wing's flap, on the sidepod, by the driver, and on the rear wing.
      label(LABELS.name, paint, [side * 0.43, 0.15, 1.935], [-0.22, 0, 0], [0, 0.012, -0.034]),
      label(LABELS.name, paint, [side * 0.68, 0.33, 0.0], [0, 0, side * 0.32], [0, 0.047, 0]),
      label(LABELS.driver, paint, [side * 0.33, 0.52, 0.36], [0, 0, side * 0.1], [0, 0.02, 0]),
      label(LABELS.whiteNumber, paint, [side * 0.5, 0.73, -1.8], [0, 0, side * 0.1], [0, 0.07, 0]),
    )
  }
  return placed
}

// --- bodywork ----------------------------------------------------------------

/** One straight wedge from the blunt tip to the windscreen. */
const NOSE: Section[] = [
  { z: 2.4, halfWidth: 0.052, bottom: 0.105, top: 0.146, squareness: 2.8 },
  { z: 2.383, halfWidth: 0.08, bottom: 0.09, top: 0.17, squareness: 3.2 },
  { z: 2.345, halfWidth: 0.096, bottom: 0.08, top: 0.19, squareness: 3.8 },
  { z: 2.1, halfWidth: 0.116, bottom: 0.085, top: 0.258, squareness: 4.6 },
  { z: 1.75, halfWidth: 0.152, bottom: 0.09, top: 0.355, squareness: 5 },
  { z: 1.4, halfWidth: 0.196, bottom: 0.09, top: 0.448, squareness: 5 },
  { z: 1.1, halfWidth: 0.245, bottom: 0.085, top: 0.52, squareness: 5 },
  { z: 0.85, halfWidth: 0.285, bottom: 0.08, top: 0.56, squareness: 5 },
  { z: 0.622, halfWidth: 0.305, bottom: 0.075, top: 0.572, squareness: 5 },
]

/** The bottom of the tub, under the driver. Open above. */
const CELL: Section[] = [
  { z: 0.62, halfWidth: 0.305, bottom: 0.075, top: 0.3, squareness: 6 },
  { z: -0.3, halfWidth: 0.32, bottom: 0.07, top: 0.32, squareness: 6 },
]

/** One side of the cockpit, on +x. Low enough to leave the driver's shoulders out. */
const COCKPIT_SIDE: Section[] = [
  { z: 0.63, centreX: 0.255, halfWidth: 0.05, bottom: 0.14, top: 0.572, squareness: 4 },
  { z: 0.3, centreX: 0.285, halfWidth: 0.05, bottom: 0.14, top: 0.575, squareness: 4 },
  { z: -0.02, centreX: 0.29, halfWidth: 0.065, bottom: 0.14, top: 0.585, squareness: 4 },
  { z: -0.28, centreX: 0.25, halfWidth: 0.1, bottom: 0.14, top: 0.6, squareness: 3.6 },
]

/** Behind the driver: broad, then drawn in to the gearbox, and stopping short. */
const REAR_BODY: Section[] = [
  { z: -0.2, halfWidth: 0.34, bottom: 0.08, top: 0.6, squareness: 3.4 },
  { z: -0.7, halfWidth: 0.35, bottom: 0.08, top: 0.59, squareness: 3.2 },
  { z: -1.05, halfWidth: 0.28, bottom: 0.09, top: 0.53, squareness: 3 },
  { z: -1.32, halfWidth: 0.2, bottom: 0.12, top: 0.44, squareness: 3 },
  { z: -1.5, halfWidth: 0.14, bottom: 0.16, top: 0.37, squareness: 3 },
]

/** The fairing behind the driver's head, and the narrow spine it runs into. */
const SPINE: Section[] = [
  { z: -0.17, halfWidth: 0.105, bottom: 0.42, top: 0.775, squareness: 2.4 },
  { z: -0.26, halfWidth: 0.135, bottom: 0.4, top: 0.81, squareness: 2.3 },
  { z: -0.42, halfWidth: 0.17, bottom: 0.4, top: 0.765, squareness: 2.3 },
  { z: -0.8, halfWidth: 0.185, bottom: 0.38, top: 0.735, squareness: 2.3 },
  { z: -1.05, halfWidth: 0.16, bottom: 0.34, top: 0.665, squareness: 2.3 },
  { z: -1.3, halfWidth: 0.11, bottom: 0.3, top: 0.55, squareness: 2.3 },
  { z: -1.5, halfWidth: 0.07, bottom: 0.26, top: 0.43, squareness: 2.3 },
]

/** A sidepod on +x: a long flat-topped box, full width almost to the back. */
const SIDEPOD: Section[] = [
  { z: 0.48, centreX: 0.475, halfWidth: 0.195, bottom: 0.09, top: 0.478, squareness: 9 },
  { z: 0.1, centreX: 0.475, halfWidth: 0.2, bottom: 0.075, top: 0.495, squareness: 9 },
  { z: -0.45, centreX: 0.475, halfWidth: 0.2, bottom: 0.075, top: 0.5, squareness: 8 },
  { z: -0.8, centreX: 0.44, halfWidth: 0.185, bottom: 0.075, top: 0.475, squareness: 6 },
  { z: -1.05, centreX: 0.37, halfWidth: 0.15, bottom: 0.08, top: 0.41, squareness: 5 },
  { z: -1.3, centreX: 0.26, halfWidth: 0.09, bottom: 0.1, top: 0.32, squareness: 4 },
]

/** Flat to the rear axle, then the diffuser. */
const FLOOR: Section[] = [
  { z: 1.0, halfWidth: 0.25, bottom: 0.035, top: 0.075, squareness: 8 },
  { z: 0.52, halfWidth: 0.3, bottom: 0.032, top: 0.07, squareness: 8 },
  { z: 0.44, halfWidth: 0.685, bottom: 0.03, top: 0.065, squareness: 8 },
  { z: -0.95, halfWidth: 0.685, bottom: 0.03, top: 0.065, squareness: 8 },
  { z: -1.25, halfWidth: 0.55, bottom: 0.035, top: 0.07, squareness: 8 },
  { z: -1.5, halfWidth: 0.5, bottom: 0.07, top: 0.1, squareness: 8 },
  { z: -1.88, halfWidth: 0.48, bottom: 0.17, top: 0.195, squareness: 8 },
]

/** What the bodywork stops short of covering. */
const GEARBOX: Section[] = [
  { z: -1.38, halfWidth: 0.12, bottom: 0.14, top: 0.36, squareness: 4 },
  { z: -1.6, halfWidth: 0.095, bottom: 0.17, top: 0.34, squareness: 4 },
  { z: -1.88, halfWidth: 0.07, bottom: 0.2, top: 0.32, squareness: 4 },
]

/** Coarser than the default: these shapes are long and nearly straight. */
const STEPS = 4

function buildBodywork(bucket: Bucket): void {
  const both = (material: MaterialName, geometry: THREE.BufferGeometry): void => {
    bucket[material].push(geometry, mirrored(geometry))
  }
  for (const sections of [NOSE, REAR_BODY, SPINE]) bucket.paint.push(loft(smooth(sections, STEPS)))
  bucket.paint.push(loft(smooth(CELL, 2)))
  both('paint', loft(smooth(COCKPIT_SIDE, STEPS)))
  both('paint', loft(smooth(SIDEPOD, STEPS)))
  bucket.carbon.push(loft(FLOOR))
  bucket.metal.push(loft(GEARBOX))

  // Radiator intakes, square and nearly as big as the sidepod.
  both('shadowed', mouth(0.476, 0.475, 0.165, 0.135, 0.445))

  // The roll hoop, bare over the top of its fairing, and the slots in front of it.
  const hoop = new THREE.CatmullRomCurve3(
    [
      [0.085, 0.72, -0.235],
      [0.075, 0.84, -0.235],
      [0.05, 0.905, -0.235],
      [0, 0.922, -0.235],
      [-0.05, 0.905, -0.235],
      [-0.075, 0.84, -0.235],
      [-0.085, 0.72, -0.235],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  )
  bucket.paint.push(new THREE.TubeGeometry(hoop, 28, 0.018, 8, false))
  both('shadowed', plate(0.018, 0.07, 0.012, [0.045, 0.7, -0.168]))

  // Cockpit lining, floor and the bulkhead behind the seat.
  both(
    'shadowed',
    loft([
      { z: 0.62, centreX: 0.2, halfWidth: 0.008, bottom: 0.28, top: 0.55, squareness: 8 },
      { z: 0.3, centreX: 0.232, halfWidth: 0.008, bottom: 0.28, top: 0.555, squareness: 8 },
      { z: -0.02, centreX: 0.222, halfWidth: 0.008, bottom: 0.28, top: 0.562, squareness: 8 },
      { z: -0.2, centreX: 0.15, halfWidth: 0.008, bottom: 0.28, top: 0.575, squareness: 8 },
    ]),
  )
  bucket.shadowed.push(
    plate(0.46, 0.02, 0.84, [0, 0.31, 0.2]),
    plate(0.44, 0.22, 0.03, [0, 0.43, 0.6]),
    plate(0.2, 0.08, 0.05, [0, 0.56, -0.15]),
  )

  // The black strip the windscreen is bolted down through.
  const foot = Array.from({ length: 17 }, (_, i) => {
    const theta = (i / 16) * Math.PI
    return new THREE.Vector3(
      0.268 * Math.cos(theta),
      0.566 - 0.029 * Math.sin(theta) ** 2,
      0.48 + 0.55 * Math.sin(theta) ** 0.8,
    )
  })
  bucket.carbon.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(foot), 40, 0.007, 6, false))

  // Mirrors: small red pods on stalks either side of the screen.
  both(
    'paint',
    loft([
      { z: 0.63, centreX: 0.385, halfWidth: 0.03, bottom: 0.625, top: 0.65, squareness: 2.6 },
      { z: 0.6, centreX: 0.385, halfWidth: 0.052, bottom: 0.61, top: 0.664, squareness: 3 },
      { z: 0.565, centreX: 0.385, halfWidth: 0.055, bottom: 0.608, top: 0.666, squareness: 3.4 },
    ]),
  )
  both('metal', plate(0.092, 0.042, 0.004, [0.385, 0.637, 0.562]))
  both('carbon', strut([0.28, 0.56, 0.6], [0.36, 0.63, 0.6], 0.007))

  // An exhaust each side, the turbos' own, and the oil tank on the gearbox.
  for (const side of [-1, 1]) {
    const pipe = new THREE.CylinderGeometry(0.036, 0.04, 0.34, 14, 1, true)
    pipe.rotateX(-Math.PI / 2 + 0.12).translate(side * 0.2, 0.27, -1.5)
    bucket.metal.push(pipe)
    bucket.shadowed.push(mouth(-1.6, side * 0.2, 0.032, 0.25, 0.314))
  }
  bucket.carbon.push(plate(0.12, 0.09, 0.16, [0, 0.38, -1.62]))
  bucket.carbon.push(blade([0.06, 0.74, -0.7], [0.06, 0.9, -0.74], 0.012))
}

/** The front wing is two almost flat planes a side, either side of the nose. */
const FRONT_MAIN = symmetric([
  station(0, 0.085, 2.34, 0.33, 0.04),
  station(0.74, 0.085, 2.34, 0.33, 0.04),
])
const FRONT_FLAP = symmetric([
  station(0, 0.118, 2.0, 0.17, 0.26),
  station(0.74, 0.118, 2.0, 0.17, 0.26),
])
const REAR_FLAP_FOOT = 0.79
const REAR_MAIN = symmetric([
  station(0, 0.685, -1.53, 0.31, 0.2),
  station(0.495, 0.685, -1.53, 0.31, 0.2),
])
const REAR_FLAP = symmetric([
  station(0, 0.805, -1.82, 0.16, 0.95),
  station(0.495, 0.805, -1.82, 0.16, 0.95),
])

function buildWings(bucket: Bucket): void {
  bucket.paint.push(
    foil(FRONT_MAIN, 0.07, 0.03),
    foil(FRONT_FLAP, 0.08, 0.05),
    foil(REAR_MAIN, 0.1, 0.08),
    foil(REAR_FLAP, 0.08, 0.08),
  )
  // Tall at the back, where it shields the tyre, sweeping down to nothing in front.
  const front = new THREE.Shape()
  front.moveTo(1.74, 0.05)
  front.lineTo(1.72, 0.47)
  front.lineTo(1.755, 0.475)
  front.quadraticCurveTo(1.98, 0.225, 2.39, 0.12)
  front.lineTo(2.4, 0.045)
  front.closePath()
  const rear = new THREE.Shape()
  rear.moveTo(-1.5, 0.6)
  rear.lineTo(-1.5, 0.925)
  rear.lineTo(-1.992, 0.94)
  rear.lineTo(-1.992, 0.38)
  rear.lineTo(-1.8, 0.38)
  rear.closePath()
  for (const side of [-1, 1]) {
    bucket.paint.push(cutout(front, 0.012, side * 0.745), cutout(rear, 0.014, side * 0.5))
    // The post from the gearbox that carries the whole wing.
    bucket.carbon.push(
      blade([side * 0.045, 0.3, -1.66], [side * 0.045, 0.7, -1.66], 0.11, 0.012),
      // The skirt under the front endplate.
      plate(0.05, 0.01, 0.6, [side * 0.735, 0.045, 2.05]),
    )
  }
}

/** Long thin arms, all of them out in the open. */
function buildSuspension(bucket: Bucket): void {
  const corners = [
    { z: CAR.frontAxle, x: CAR.frontWheel - 0.14, inner: 0.17, upper: 0.4, lower: 0.14, hub: 0.42 },
    { z: CAR.rearAxle, x: CAR.rearWheel - 0.19, inner: 0.09, upper: 0.32, lower: 0.18, hub: 0.44 },
  ]
  for (const [axle, { z, x, inner, upper, lower, hub }] of corners.entries()) {
    for (const side of [-1, 1]) {
      const out = side * x
      const hang = (part: THREE.BufferGeometry): THREE.BufferGeometry =>
        hung(part, axle * 2 + (side > 0 ? 1 : 0), inner, x)
      for (const spread of [0.24, -0.2]) {
        bucket.carbon.push(
          hang(blade([side * inner, upper, z + spread], [out, hub, z], 0.034, 0.016)),
          hang(blade([side * inner, lower, z + spread], [out, 0.19, z], 0.036, 0.018)),
        )
      }
      bucket.carbon.push(
        // Track rod, pushrod, upright.
        hang(blade([side * inner, 0.28, z - 0.14], [out, 0.28, z - 0.12], 0.026, 0.016)),
        hang(blade([side * inner, upper + 0.01, z], [out, 0.21, z], 0.026, 0.02)),
        hang(strut([out, 0.18, z], [out, hub, z], 0.03)),
        hang(plate(0.06, 0.2, 0.16, [out + side * 0.03, 0.31, z + 0.03])),
      )
      bucket.shadowed.push(hang(plate(0.045, 0.14, 0.01, [out + side * 0.03, 0.31, z + 0.112])))
    }
  }
}

/**
 * The windscreen: a low bubble wrapped round the front of the cockpit, highest at its
 * open back edge.
 */
function screen(): THREE.BufferGeometry {
  const [along, around] = [8, 20]
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= along; i++) {
    const t = i / along
    // Rounded at the front, where it meets the nose.
    const half = 0.262 * Math.sqrt(1 - (1 - t) ** 2.4)
    const rise = 0.16 * Math.sin((t * Math.PI) / 2) ** 0.9
    const z = 1.03 - t * 0.55
    const foot = 0.532 + 0.03 * Math.min(t * 1.6, 1)
    for (let k = 0; k <= around; k++) {
      const theta = (k / around) * Math.PI
      positions.push(
        half * Math.cos(theta),
        foot + rise * Math.sin(theta) ** 0.8,
        // The back edge curves away round the sides.
        z - 0.09 * t * Math.abs(Math.cos(theta)) ** 2,
      )
      uvs.push(k / around, t)
    }
  }
  const ring = around + 1
  for (let i = 0; i < along; i++) {
    for (let k = 0; k < around; k++) {
      const a = i * ring + k
      indices.push(a, a + ring, a + 1, a + 1, a + ring, a + ring + 1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// --- cameras -----------------------------------------------------------------

/** Over the roll hoop, which tops out at 0.94. */
const T_CAM: CameraRig = {
  view: 'tcam',
  label: 'T-cam',
  eye: [0, 1.13, -0.58],
  look: [0, 0.4, 14],
  stiffness: null,
  sprung: true,
  baseFov: 55,
  fovGain: 12,
  fovSpeed: 80,
  shake: 1,
}

/** Just above the windscreen, ahead of the helmet. */
const COCKPIT: CameraRig = {
  view: 'cockpit',
  label: 'cockpit',
  eye: [0, 0.9, 0.24],
  look: [0, 0.55, 14],
  stiffness: null,
  sprung: true,
  baseFov: 72,
  fovGain: 8,
  fovSpeed: 80,
  shake: 1,
}

export const mclaren1988: CarModel = {
  dimensions: CAR,
  eye: { x: 0, y: 0.735, z: 0.1 },
  onboard: { tcam: T_CAM, cockpit: COCKPIT },
  // The helmet's own yellow and green.
  visor: { band: [0.72, 0.46, 0.01], line: [0.01, 0.12, 0.04] },
  contact: {
    width: 3.1,
    length: 5.4,
    patches: [
      // Floor, front wing, nose, then a front and a rear tyre.
      { dark: 0.8, x: 0, z: -0.3, halfWidth: 0.6, halfLength: 0.85, soft: 0.5 },
      { dark: 0.5, x: 0, z: 2.1, halfWidth: 0.68, halfLength: 0.16, soft: 0.4 },
      { dark: 0.45, x: 0, z: 1.2, halfWidth: 0.18, halfLength: 0.8, soft: 0.5 },
      { dark: 0.95, x: 0.912, z: 1.35, halfWidth: 0.1, halfLength: 0.05, soft: 0.3 },
      { dark: 0.95, x: 0.835, z: -1.525, halfWidth: 0.16, halfLength: 0.05, soft: 0.34 },
    ],
  },
  tyre: {
    mark: '',
    colour: '#d9d7d0',
    smear: 'rgba(200,198,190,0.22)',
    size: 84,
    at: 2.2,
    band: false,
  },
  rim: { spokes: 6, spokeWidth: 0.05, pairing: 0, nut: 0x8d9096 },
  bodywork(bucket) {
    buildBodywork(bucket)
    buildWings(bucket)
    buildSuspension(bucket)
  },
  livery,
  wrap,
  lettering,
  labels,
  flaps: [],
  rainLight: () => plate(0.08, 0.06, 0.03, [0, 0.27, -1.89]),
  screen,
  pillar: null,
  cockpit: buildCockpit1988,
  helmet: () => buildHelmet(SENNA),
  head: [0, 0.7, 0.02],
}
