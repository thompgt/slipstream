/**
 * The 2026 Ferrari.
 *
 * The strongest cue that something is a real racing car and not a toy is that it
 * is long and low, so every number in `CAR` is a regulation dimension and the
 * bodywork is drawn around them. The shapes are ours: the proportions, the glossy
 * red with white around the cockpit and engine cover, and the serrated fin follow
 * the real car, and there are no sponsors on it because their marks are not ours
 * to publish.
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
import { buildCockpit } from '../cockpit'
import { buildHelmet, LECLERC } from '../helmet'
import { random } from '../random'
import {
  blade,
  cutout,
  fair,
  foil,
  loft,
  merged,
  mirrored,
  plate,
  smooth,
  strut,
  symmetric,
  type Section,
} from '../shapes'

const ENTRY = CARS['ferrari-2026']

/** 2026 Formula 1 regulations, in metres. */
const CAR = {
  length: 5.4,
  width: 1.9,
  /** To the top of the airbox, the tallest point. */
  height: 0.96,
  wheelbase: 3.4,

  /** z of the front and rear axle lines. Their gap is the wheelbase. */
  frontAxle: 1.55,
  rearAxle: -1.85,
  /** z of the front wing's leading edge, and of the rear wing's trailing edge. */
  noseTip: 2.85,
  tail: -2.55,

  /** Overall width is measured across the tyres, so these follow. */
  frontWheel: (1.9 - 0.28) / 2,
  rearWheel: (1.9 - 0.375) / 2,

  /** 18-inch wheels: the rim is 0.4572m across, the tyre is built around it. */
  rimRadius: 0.2286,
  frontTyreRadius: 0.3525,
  rearTyreRadius: 0.355,
  frontTyreWidth: 0.28,
  rearTyreWidth: 0.375,
} as const satisfies CarDimensions

const RED = '#9b0610'
const WHITE = '#cbc8c0'

/** Radians the flaps turn between Corner Mode and Straight Mode. */
const FRONT_FLAP_TRAVEL = -0.3
const REAR_FLAP_TRAVEL = -0.56

/**
 * The livery, projected onto the car from the side.
 *
 * Across is nose to tail and up is height, so a line drawn here is a line along
 * the car, and it stays sharp however coarse the mesh under it is.
 */
function livery(): THREE.CanvasTexture | null {
  const width = 2048
  const height = 512
  const x = (z: number): number => ((z - CAR.tail) / CAR.length) * width
  const y = (metres: number): number => (1 - metres) * height
  const dice = random(0xf126)
  return paintTexture(width, height, (g) => {
    const area = (colour: string, points: [number, number][]): void => {
      g.fillStyle = colour
      g.beginPath()
      for (const [z, h] of points) g.lineTo(x(z), y(h))
      g.closePath()
      g.fill()
    }
    g.fillStyle = RED
    g.fillRect(0, 0, width, height)
    // White over the shoulders: from beside the driver, back along the engine cover,
    // and down to a point at the tail.
    area(WHITE, [
      [0.02, 1],
      [-0.06, 0.66],
      [-0.3, 0.585],
      [-1.0, 0.53],
      [-1.75, 0.38],
      [-2.2, 0.3],
      [-1.72, 0.62],
      [-1.35, 1],
    ])
    // A thin line of red shadow and one of black, which is what separates a
    // painted edge from two plastics meeting.
    g.lineWidth = 4
    g.strokeStyle = '#15110f'
    g.beginPath()
    for (const [z, h] of [
      [0.02, 1],
      [-0.06, 0.66],
      [-0.3, 0.585],
      [-1.0, 0.53],
      [-1.75, 0.38],
      [-2.2, 0.3],
    ] as const) {
      g.lineTo(x(z), y(h))
    }
    g.stroke()
    // Bare carbon along the bottom edge.
    g.fillStyle = '#141416'
    g.fillRect(0, y(0.135), width, height)
    // Panel gaps.
    g.strokeStyle = 'rgba(0, 0, 0, 0.45)'
    g.lineWidth = 1.5
    for (const z of [2.42, 1.92, 0.98, -0.42, -1.18, -1.62]) {
      g.beginPath()
      g.moveTo(x(z), y(0.14))
      g.lineTo(x(z - 0.06), y(1))
      g.stroke()
    }
    // Road dirt thrown up along the flanks, worst behind the front wheels.
    for (let i = 0; i < 2200; i++) {
      const at = dice() ** 0.8
      const high = 0.13 + 0.3 * dice() ** 2.4
      g.fillStyle = `rgba(24, 18, 15, ${0.05 + 0.22 * dice()})`
      g.fillRect(x(1.2 - at * 3.4), y(high), 1 + dice() * 7, 1 + dice() * 1.5)
    }
    // The small print every car is covered in.
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '700 13px Arial, sans-serif'
    g.fillStyle = 'rgba(240, 236, 228, 0.8)'
    for (const [z, h] of [
      [2.05, 0.29],
      [1.45, 0.3],
      [-1.35, 0.24],
    ] as const) {
      g.fillText('SLIPSTREAM', x(z), y(h))
    }
    // Cooling gills along the top of the sidepod.
    g.lineWidth = 5
    g.strokeStyle = 'rgba(0, 0, 0, 0.8)'
    for (let i = 0; i < 6; i++) {
      g.beginPath()
      g.moveTo(x(-0.62 - i * 0.085), y(0.5 - i * 0.018))
      g.lineTo(x(-0.68 - i * 0.085), y(0.44 - i * 0.018))
      g.stroke()
    }
  })
}

/** Lettering, all on one sheet: the number above, the names below. */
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
    write(ENTRY.number, 'italic 900 240px Arial, sans-serif', 256, 136, RED)
    write(ENTRY.number, 'italic 900 240px Arial, sans-serif', 768, 136, '#f4f2ec')
    write('SLIPSTREAM', 'italic 900 118px Arial, sans-serif', 512, 326, '#f4f2ec')
    write(ENTRY.driver, '800 84px Arial, sans-serif', 256, 446, '#15110f')
  })
}

/** Rectangles on the lettering sheet: left, top, width, height in pixels. */
const SHEET = {
  redNumber: [40, 20, 432, 232],
  whiteNumber: [552, 20, 432, 232],
  name: [90, 262, 844, 128],
  driver: [40, 396, 432, 100],
} as const

// --- bodywork ----------------------------------------------------------------

/** Nose and forward chassis, ending at the front edge of the cockpit. */
const NOSE: Section[] = [
  { z: 2.82, halfWidth: 0.03, bottom: 0.185, top: 0.21, squareness: 2.2 },
  { z: 2.77, halfWidth: 0.066, bottom: 0.17, top: 0.24, squareness: 2.6 },
  { z: 2.6, halfWidth: 0.09, bottom: 0.162, top: 0.298, squareness: 3 },
  { z: 2.2, halfWidth: 0.122, bottom: 0.165, top: 0.4, squareness: 3 },
  { z: 1.75, halfWidth: 0.15, bottom: 0.17, top: 0.49, squareness: 3.4 },
  { z: 1.3, halfWidth: 0.185, bottom: 0.15, top: 0.56, squareness: 3.8 },
  { z: 0.95, halfWidth: 0.25, bottom: 0.11, top: 0.61, squareness: 4 },
  { z: 0.74, halfWidth: 0.31, bottom: 0.09, top: 0.625, squareness: 4.2 },
]

/** The bottom of the survival cell, under the driver. Open above. */
const CELL: Section[] = [
  { z: 0.76, halfWidth: 0.31, bottom: 0.09, top: 0.36, squareness: 5 },
  { z: 0.2, halfWidth: 0.36, bottom: 0.07, top: 0.34, squareness: 5 },
  { z: -0.4, halfWidth: 0.38, bottom: 0.07, top: 0.36, squareness: 5 },
]

/** One side of the cockpit, on +x. */
const COCKPIT_SIDE: Section[] = [
  { z: 0.77, centreX: 0.255, halfWidth: 0.05, bottom: 0.16, top: 0.625, squareness: 3.4 },
  { z: 0.45, centreX: 0.315, halfWidth: 0.055, bottom: 0.14, top: 0.64, squareness: 3.4 },
  { z: 0.05, centreX: 0.335, halfWidth: 0.07, bottom: 0.14, top: 0.665, squareness: 3.4 },
  { z: -0.3, centreX: 0.31, halfWidth: 0.09, bottom: 0.14, top: 0.68, squareness: 3.4 },
  { z: -0.55, centreX: 0.26, halfWidth: 0.09, bottom: 0.14, top: 0.65, squareness: 3.2 },
]

/** Behind the driver, narrowing to the gearbox: the waist. */
const REAR_BODY: Section[] = [
  { z: -0.28, halfWidth: 0.35, bottom: 0.08, top: 0.63, squareness: 3.6 },
  { z: -0.75, halfWidth: 0.33, bottom: 0.08, top: 0.6, squareness: 3.4 },
  { z: -1.2, halfWidth: 0.245, bottom: 0.09, top: 0.5, squareness: 3.2 },
  { z: -1.6, halfWidth: 0.15, bottom: 0.11, top: 0.4, squareness: 3 },
  { z: -2, halfWidth: 0.09, bottom: 0.15, top: 0.33, squareness: 2.8 },
  { z: -2.4, halfWidth: 0.05, bottom: 0.21, top: 0.3, squareness: 2.6 },
]

/** Over the top, from the airbox above the driver's head. */
const ENGINE_COVER: Section[] = [
  { z: -0.31, halfWidth: 0.125, bottom: 0.56, top: 0.905, squareness: 2.6 },
  { z: -0.5, halfWidth: 0.16, bottom: 0.5, top: 0.925, squareness: 2.5 },
  { z: -0.85, halfWidth: 0.165, bottom: 0.4, top: 0.87, squareness: 2.5 },
  { z: -1.3, halfWidth: 0.115, bottom: 0.34, top: 0.73, squareness: 2.4 },
  { z: -1.75, halfWidth: 0.065, bottom: 0.28, top: 0.54, squareness: 2.3 },
  { z: -2.1, halfWidth: 0.035, bottom: 0.26, top: 0.4, squareness: 2.2 },
]

/** A sidepod on +x: high inlet, deep undercut, gone by the rear axle. */
const SIDEPOD: Section[] = [
  {
    z: 0.36,
    centreX: 0.51,
    halfWidth: 0.17,
    bottom: 0.37,
    top: 0.555,
    squareness: 4.4,
    tuck: 0.03,
  },
  {
    z: 0.12,
    centreX: 0.525,
    halfWidth: 0.198,
    bottom: 0.29,
    top: 0.565,
    squareness: 4.4,
    tuck: 0.12,
  },
  {
    z: -0.35,
    centreX: 0.52,
    halfWidth: 0.205,
    bottom: 0.18,
    top: 0.545,
    squareness: 4,
    tuck: 0.17,
  },
  {
    z: -0.8,
    centreX: 0.46,
    halfWidth: 0.19,
    bottom: 0.12,
    top: 0.475,
    squareness: 3.6,
    tuck: 0.15,
  },
  {
    z: -1.25,
    centreX: 0.35,
    halfWidth: 0.145,
    bottom: 0.1,
    top: 0.36,
    squareness: 3.2,
    tuck: 0.08,
  },
  { z: -1.65, centreX: 0.23, halfWidth: 0.09, bottom: 0.1, top: 0.26, squareness: 2.8, tuck: 0.02 },
  { z: -2, centreX: 0.13, halfWidth: 0.03, bottom: 0.15, top: 0.21, squareness: 2.6 },
]

/** The floor, ending in the diffuser ramp. Nearly rectangular in section. */
const FLOOR: Section[] = [
  { z: 1.05, halfWidth: 0.2, bottom: 0.032, top: 0.06, squareness: 8 },
  { z: 0.7, halfWidth: 0.6, bottom: 0.03, top: 0.058, squareness: 8 },
  { z: 0.4, halfWidth: 0.72, bottom: 0.028, top: 0.054, squareness: 8 },
  { z: -1.1, halfWidth: 0.72, bottom: 0.026, top: 0.052, squareness: 8 },
  { z: -1.45, halfWidth: 0.555, bottom: 0.028, top: 0.056, squareness: 8 },
  { z: -1.85, halfWidth: 0.52, bottom: 0.06, top: 0.09, squareness: 8 },
  { z: -2.25, halfWidth: 0.5, bottom: 0.17, top: 0.2, squareness: 8 },
]

/** The fin along the spine, with the notched trailing edge of the real car. */
function sharkFin(): THREE.BufferGeometry {
  const shape = new THREE.Shape()
  shape.moveTo(-0.7, 0.86)
  shape.lineTo(-0.92, 0.935)
  shape.lineTo(-1.62, 0.93)
  // Teeth down the trailing edge.
  const teeth = 6
  for (let i = 0; i < teeth; i++) {
    const t = i / teeth
    const z = -1.62 - t * 0.32
    const y = 0.93 - t * 0.45
    shape.lineTo(z - 0.075, y - 0.03)
    shape.lineTo(z - 0.045, y - 0.075)
  }
  shape.lineTo(-1.98, 0.36)
  shape.lineTo(-0.7, 0.5)
  shape.closePath()
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 0.012, bevelEnabled: false })
  geometry.translate(0, 0, -0.006)
  // Drawn along x; the car runs along z.
  geometry.rotateY(-Math.PI / 2)
  return geometry
}

function buildBodywork(bucket: Bucket): void {
  const both = (material: MaterialName, geometry: THREE.BufferGeometry): void => {
    bucket[material].push(geometry, mirrored(geometry))
  }

  for (const sections of [NOSE, REAR_BODY, ENGINE_COVER]) {
    bucket.paint.push(loft(smooth(sections)))
  }
  bucket.paint.push(loft(smooth(CELL, 3)), sharkFin())
  both('paint', loft(smooth(COCKPIT_SIDE)))
  both('paint', loft(smooth(SIDEPOD)))
  bucket.carbon.push(loft(smooth(FLOOR, 2)))

  both('shadowed', mouth(0.342, 0.515, 0.135, 0.385, 0.525))
  bucket.shadowed.push(mouth(-0.308, 0, 0.092, 0.755, 0.885))
  // Cockpit lining, and the headrest that wraps round behind the helmet.
  both(
    'shadowed',
    loft(
      [
        { z: 0.77, centreX: 0.2, halfWidth: 0.008, bottom: 0.3, top: 0.6, squareness: 8 },
        { z: 0.45, centreX: 0.255, halfWidth: 0.008, bottom: 0.3, top: 0.613, squareness: 8 },
        { z: 0.05, centreX: 0.26, halfWidth: 0.008, bottom: 0.3, top: 0.635, squareness: 8 },
        { z: -0.3, centreX: 0.215, halfWidth: 0.008, bottom: 0.3, top: 0.65, squareness: 8 },
      ],
      12,
    ),
  )
  bucket.shadowed.push(plate(0.52, 0.02, 1.05, [0, 0.35, 0.22]))
  bucket.shadowed.push(plate(0.5, 0.26, 0.05, [0, 0.49, 0.735]))
  const rest = new THREE.CatmullRomCurve3(
    [
      [0.215, 0.645, 0.2],
      [0.215, 0.665, -0.12],
      [0.13, 0.68, -0.25],
      [-0.13, 0.68, -0.25],
      [-0.215, 0.665, -0.12],
      [-0.215, 0.645, 0.2],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  )
  bucket.shadowed.push(new THREE.TubeGeometry(rest, 20, 0.048, 6, false))

  // The floor's raised outer edge, and the little wing that runs above it.
  both(
    'carbon',
    loft([
      { z: 0.42, centreX: 0.722, halfWidth: 0.008, bottom: 0.03, top: 0.1, squareness: 6 },
      { z: -0.4, centreX: 0.726, halfWidth: 0.008, bottom: 0.03, top: 0.075, squareness: 6 },
      { z: -1.12, centreX: 0.722, halfWidth: 0.008, bottom: 0.03, top: 0.11, squareness: 6 },
    ]),
  )
  both('carbon', plate(0.075, 0.007, 0.72, [0.69, 0.098, -0.72], -0.12))
  // The onboard camera above the airbox, an aerial, and the exhaust.
  bucket.carbon.push(plate(0.026, 0.05, 0.05, [0, 0.93, -0.44]))
  bucket.shadowed.push(plate(0.15, 0.028, 0.06, [0, 0.958, -0.43]))
  bucket.carbon.push(blade([0, 0.5, 1.72], [0, 0.565, 1.7], 0.02))
  const pipe = new THREE.CylinderGeometry(0.052, 0.058, 0.26, 18, 1, true)
  bucket.metal.push(pipe.rotateX(-Math.PI / 2).translate(0, 0.372, -2.22))
  bucket.shadowed.push(mouth(-2.27, 0, 0.048, 0.324, 0.42))

  // Turning vanes at the leading edge of the floor.
  for (const [x, z, height] of [
    [0.6, 0.62, 0.24],
    [0.67, 0.44, 0.18],
  ] as const) {
    both('carbon', plate(0.012, height, 0.26, [x, 0.05 + height / 2, z], 0.16))
  }
  // Diffuser strakes.
  for (const x of [0.17, 0.36]) both('carbon', plate(0.012, 0.12, 0.4, [x, 0.11, -2.03]))

  // Mirrors, out on stalks beside the cockpit.
  both(
    'paint',
    loft([
      { z: 0.66, centreX: 0.56, halfWidth: 0.05, bottom: 0.675, top: 0.705, squareness: 2.6 },
      { z: 0.62, centreX: 0.56, halfWidth: 0.095, bottom: 0.655, top: 0.722, squareness: 3 },
      { z: 0.56, centreX: 0.56, halfWidth: 0.1, bottom: 0.65, top: 0.725, squareness: 3.4 },
    ]),
  )
  both('metal', plate(0.17, 0.052, 0.004, [0.56, 0.6875, 0.557]))
  both('carbon', strut([0.3, 0.6, 0.62], [0.5, 0.665, 0.61], 0.008))
  both('carbon', strut([0.45, 0.56, 0.3], [0.56, 0.66, 0.59], 0.007))
}

/** One tube from mount to mount over the driver. The pillar in front is separate. */
function buildHalo(bucket: Bucket): void {
  const hoop = new THREE.CatmullRomCurve3(
    [
      [0.3, 0.66, -0.42],
      [0.315, 0.79, -0.24],
      [0.3, 0.845, 0.1],
      [0.2, 0.86, 0.46],
      [0, 0.865, 0.63],
      [-0.2, 0.86, 0.46],
      [-0.3, 0.845, 0.1],
      [-0.315, 0.79, -0.24],
      [-0.3, 0.66, -0.42],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  )
  bucket.carbon.push(new THREE.TubeGeometry(hoop, 44, 0.026, 8, false))
}

/** Front wing, middle to tip: high under the nose, dropping, then swept back. */
const FRONT_MAIN = symmetric(
  fair([
    station(0, 0.135, 2.8, 0.25, 0.02),
    station(0.16, 0.13, 2.8, 0.26, 0.03),
    station(0.34, 0.098, 2.785, 0.29, 0.07),
    station(0.6, 0.084, 2.745, 0.28, 0.1),
    station(0.8, 0.09, 2.69, 0.25, 0.12),
    station(0.893, 0.102, 2.65, 0.22, 0.12),
  ]),
)
/** Its two flaps, from the hinge. The inner end is a curl off the nose. */
const FRONT_HINGE: [number, number, number] = [0, 0.172, 2.51]
const FRONT_FLAPS = [
  symmetric(
    fair([
      station(0, -0.005, 0.02, 0.1, 0.2),
      station(0.14, -0.005, 0.02, 0.12, 0.26),
      station(0.36, -0.025, 0, 0.17, 0.42),
      station(0.65, -0.03, -0.04, 0.17, 0.44),
      station(0.885, -0.012, -0.1, 0.13, 0.36),
    ]),
  ),
  symmetric(
    fair([
      station(0.16, 0.036, -0.1, 0.07, 0.3),
      station(0.36, 0.068, -0.165, 0.13, 0.68),
      station(0.65, 0.066, -0.205, 0.13, 0.7),
      station(0.885, 0.045, -0.225, 0.1, 0.52),
    ]),
  ),
]

/** Rear wing: the main plane dips in the middle, where the air is cleanest. */
const REAR_MAIN = symmetric([
  station(0, 0.728, -2.06, 0.27, 0.16),
  station(0.2, 0.732, -2.06, 0.27, 0.17),
  station(0.4, 0.755, -2.07, 0.255, 0.2),
  station(0.5, 0.775, -2.08, 0.24, 0.2),
])
const REAR_HINGE: [number, number, number] = [0, 0.8, -2.34]
const REAR_FLAPS = [
  symmetric([station(0, 0, 0.005, 0.13, 0.52), station(0.494, 0.012, 0.005, 0.125, 0.5)]),
  symmetric([station(0, 0.078, -0.1, 0.105, 0.8), station(0.494, 0.084, -0.1, 0.1, 0.76)]),
]

/** The parts of both wings that do not move. */
function buildWings(bucket: Bucket): void {
  bucket.carbon.push(foil(FRONT_MAIN))
  const front = new THREE.Shape()
  front.moveTo(2.71, 0.058)
  front.quadraticCurveTo(2.7, 0.14, 2.56, 0.215)
  front.quadraticCurveTo(2.44, 0.285, 2.3, 0.292)
  front.quadraticCurveTo(2.262, 0.29, 2.262, 0.25)
  front.lineTo(2.285, 0.058)
  front.closePath()
  const rear = new THREE.Shape()
  rear.moveTo(-2.03, 0.66)
  rear.quadraticCurveTo(-2.03, 0.9, -2.12, 0.935)
  rear.lineTo(-2.42, 0.955)
  rear.quadraticCurveTo(-2.53, 0.957, -2.535, 0.89)
  rear.lineTo(-2.52, 0.68)
  rear.quadraticCurveTo(-2.45, 0.6, -2.3, 0.585)
  rear.closePath()
  const leg = new THREE.Shape()
  leg.moveTo(-2.16, 0.62)
  leg.lineTo(-2.42, 0.62)
  leg.quadraticCurveTo(-2.31, 0.45, -2.33, 0.2)
  leg.lineTo(-2.2, 0.2)
  leg.quadraticCurveTo(-2.2, 0.46, -2.16, 0.62)

  bucket.carbon.push(foil(REAR_MAIN, 0.1, 0.1))
  for (const side of [-1, 1]) {
    // Turned out towards the back, to push air round the tyre.
    bucket.paint.push(
      cutout(front, 0.012, side * 0.893, (z) => side * 0.045 * Math.max((2.6 - z) / 0.34, 0) ** 2),
    )
    bucket.carbon.push(plate(0.09, 0.01, 0.36, [side * 0.9, 0.06, 2.5]))
    bucket.carbon.push(blade([side * 0.06, 0.12, 2.7], [side * 0.055, 0.2, 2.62], 0.09, 0.01))
    bucket.paint.push(cutout(rear, 0.014, side * 0.503))
    bucket.carbon.push(cutout(leg, 0.012, side * 0.498))
    bucket.carbon.push(blade([side * 0.05, 0.28, -2.16], [side * 0.075, 0.74, -2.16], 0.11, 0.012))
  }
}

/** Wishbones, pushrods and track rods: what holds the wheels on. */
function buildSuspension(bucket: Bucket): void {
  const corners = [
    { z: CAR.frontAxle, x: CAR.frontWheel, inner: 0.15, upper: 0.46, lower: 0.2, rod: 0.24 },
    { z: CAR.rearAxle, x: CAR.rearWheel, inner: 0.1, upper: 0.35, lower: 0.16, rod: 0.3 },
  ]
  for (const [axle, { z, x, inner, upper, lower, rod }] of corners.entries()) {
    for (const side of [-1, 1]) {
      const hub = side * (x - 0.1)
      const hang = (part: THREE.BufferGeometry): THREE.BufferGeometry =>
        hung(part, axle * 2 + (side > 0 ? 1 : 0), inner, x - 0.1)
      for (const spread of [0.26, -0.22]) {
        bucket.carbon.push(
          hang(blade([side * inner, upper, z + spread], [hub, 0.44, z], 0.055)),
          hang(blade([side * inner, lower, z + spread], [hub, 0.19, z], 0.06)),
        )
      }
      bucket.carbon.push(
        hang(blade([side * inner, rod, z - 0.13], [hub, rod, z - 0.11], 0.045)),
        hang(blade([side * inner, upper - 0.02, z], [hub, 0.2, z], 0.032, 0.022)),
        hang(strut([hub, 0.19, z], [hub, 0.44, z], 0.03)),
      )
      // The brake drum's duct, a scoop on the inside of the wheel.
      const scoop = loft(
        [
          { z: z + 0.2, centreX: hub, halfWidth: 0.035, bottom: 0.27, top: 0.46, squareness: 5 },
          { z: z + 0.02, centreX: hub, halfWidth: 0.045, bottom: 0.2, top: 0.47, squareness: 4 },
          { z: z - 0.14, centreX: hub, halfWidth: 0.03, bottom: 0.24, top: 0.42, squareness: 4 },
        ],
        20,
      )
      bucket.carbon.push(hang(scoop))
      bucket.shadowed.push(hang(mouth(z + 0.2, hub, 0.026, 0.285, 0.445)))
    }
  }
}

// --- lettering ---------------------------------------------------------------

function labels(paint: THREE.Mesh): THREE.BufferGeometry[] {
  const placed: THREE.BufferGeometry[] = []
  // On the nose, read from in front of the car.
  placed.push(label(SHEET.whiteNumber, paint, [0, 0.5, 1.95], [-0.1, 0, 0], [0, 0, -0.12]))
  for (const side of [-1, 1]) {
    // A person beside the car sees the nose to their right on one side and to
    // their left on the other.
    const along = side
    placed.push(
      label(SHEET.redNumber, paint, [side * 0.05, 0.8, -1.33], [0, 0, along * 0.17], [0, 0.09, 0]),
      label(SHEET.name, paint, [side * 0.72, 0.42, -0.3], [0, 0, along * 0.42], [0, 0.062, 0]),
      label(SHEET.driver, paint, [side * 0.39, 0.625, 0.02], [0, 0, along * 0.13], [0, 0.024, 0]),
    )
  }
  return placed
}

// --- cameras -----------------------------------------------------------------

/**
 * Above the airbox, behind the driver's head — the shot every race is directed
 * from. The roll hoop tops out at y 0.92 and the airbox intake sits just behind
 * it, so 1.15 clears both without floating.
 */
const T_CAM: CameraRig = {
  view: 'tcam',
  label: 'T-cam',
  eye: [0, 1.15, -0.62],
  look: [0, 0.45, 14],
  stiffness: null,
  sprung: true,
  // Narrower than the chase: a long lens is what makes the trackside furniture
  // appear to arrive rather than pass, and this camera has furniture to arrive.
  baseFov: 55,
  fovGain: 12,
  fovSpeed: 80,
  shake: 1,
}

/**
 * The halo cam, at the driver's eyeline.
 *
 * Deliberately just above and ahead of the helmet (which is a sphere centred at
 * y 0.72, so its crown is about y 0.86) rather than inside it. A camera at the
 * visor sees the inside of the driver's own head, and the fix is not to delete
 * the helmet — it is to put the camera where the broadcast one actually is,
 * looking out through the front hoop.
 */
const COCKPIT: CameraRig = {
  view: 'cockpit',
  label: 'cockpit',
  eye: [0, 0.95, 0.24],
  look: [0, 0.62, 14],
  stiffness: null,
  sprung: true,
  // Wide, because an onboard lens is wide: it is what makes a barrier a metre
  // from the sidepod feel a metre away.
  baseFov: 72,
  fovGain: 8,
  fovSpeed: 80,
  shake: 1,
}

export const ferrari2026: CarModel = {
  dimensions: CAR,
  eye: { x: 0, y: 0.742, z: 0.12 },
  onboard: { tcam: T_CAM, cockpit: COCKPIT },
  // The helmet's own red and blue.
  visor: { band: [0.3, 0.006, 0.014], line: [0.22, 0.5, 0.72] },
  contact: {
    width: 2.9,
    length: 6.4,
    patches: [
      // Floor, front wing, nose, then a front and a rear tyre.
      { dark: 0.8, x: 0, z: -0.45, halfWidth: 0.6, halfLength: 1.35, soft: 0.5 },
      { dark: 0.5, x: 0, z: 2.6, halfWidth: 0.8, halfLength: 0.12, soft: 0.4 },
      { dark: 0.45, x: 0, z: 1.4, halfWidth: 0.15, halfLength: 1.1, soft: 0.5 },
      { dark: 0.95, x: 0.81, z: 1.55, halfWidth: 0.09, halfLength: 0.05, soft: 0.3 },
      { dark: 0.95, x: 0.76, z: -1.85, halfWidth: 0.14, halfLength: 0.05, soft: 0.34 },
    ],
  },
  tyre: {
    mark: 'MEDIUM  18"',
    colour: '#b59312',
    smear: 'rgba(178,146,20,0.34)',
    size: 52,
    at: 2.45,
    band: true,
  },
  // Raked in pairs, so the pattern has a direction.
  rim: { spokes: 10, spokeWidth: 0.02, pairing: 0.32, nut: 0xa30b14 },
  bodywork(bucket) {
    buildBodywork(bucket)
    buildHalo(bucket)
    buildWings(bucket)
    buildSuspension(bucket)
  },
  livery,
  wrap: null,
  lettering,
  labels,
  flaps: [
    { hinge: FRONT_HINGE, elements: FRONT_FLAPS, travel: FRONT_FLAP_TRAVEL },
    { hinge: REAR_HINGE, elements: REAR_FLAPS, travel: REAR_FLAP_TRAVEL },
  ],
  // One behind the gearbox, and since 2026 one down the back edge of each endplate.
  rainLight: () =>
    merged([
      plate(0.07, 0.09, 0.03, [0, 0.255, -2.41]),
      ...[-1, 1].map((side) => plate(0.018, 0.17, 0.012, [side * 0.503, 0.79, -2.532])),
    ]),
  screen: null,
  pillar: () => strut([0, 0.6, 0.8], [0, 0.85, 0.645], 0.017),
  cockpit: buildCockpit,
  helmet: () => buildHelmet(LECLERC),
  head: [0, 0.7, 0.02],
}
