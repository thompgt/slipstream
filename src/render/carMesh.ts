/**
 * The 2026 Ferrari.
 *
 * The strongest cue that something is a real racing car and not a toy is that it
 * is long and low, so every number in `CAR` is a regulation dimension and the
 * bodywork is drawn around them. The shapes are ours: the proportions, the glossy
 * red with white around the cockpit and engine cover, and the serrated fin follow
 * the real car, and there are no sponsors on it because their marks are not ours
 * to publish.
 *
 * Parts that share a material are merged into one mesh, because draw calls are the
 * budget that runs out first. What stays separate is what has to move: the wheels,
 * the flaps that open in Straight Mode, and the driver.
 */

import * as THREE from 'three'
import { paintTexture } from './canvas'
import { buildCockpit, type Cockpit } from './cockpit'
import { ENTRY } from './entry'
import { buildHelmet } from './helmet'
import {
  loft,
  merged,
  mirrored,
  panel,
  plate,
  smooth,
  strut,
  tinted,
  wing,
  type Section,
} from './shapes'

/** 2026 Formula 1 regulations, in metres. */
export const CAR = {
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

  /** 18-inch wheels: the rim is 0.4572m across, the tyre is built around it. */
  rimRadius: 0.2286,
  frontTyreRadius: 0.3525,
  rearTyreRadius: 0.355,
  frontTyreWidth: 0.28,
  rearTyreWidth: 0.375,
} as const

/** Wheel centres, x. Overall width is measured across the tyres, so these follow. */
const FRONT_TRACK = (CAR.width - CAR.frontTyreWidth) / 2
const REAR_TRACK = (CAR.width - CAR.rearTyreWidth) / 2

const RED = '#c2030f'
const WHITE = '#e9e6df'

/** Radians the flaps turn between Corner Mode and Straight Mode. */
const FRONT_FLAP_TRAVEL = 0.3
const REAR_FLAP_TRAVEL = 0.62

type MaterialName = 'paint' | 'carbon' | 'metal' | 'shadowed'
type Bucket = Record<MaterialName, THREE.BufferGeometry[]>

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
    // White over the shoulders: from ahead of the cockpit, back along the engine
    // cover, and down to a point at the tail.
    area(WHITE, [
      [1.15, 1],
      [0.78, 0.585],
      [-0.25, 0.575],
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
      [1.15, 1],
      [0.78, 0.585],
      [-0.25, 0.575],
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

const DECAL = { width: 1024, height: 512 }

/** Lettering, all on one sheet: the number above, the names below. */
function lettering(): THREE.CanvasTexture | null {
  return paintTexture(DECAL.width, DECAL.height, (g) => {
    g.clearRect(0, 0, DECAL.width, DECAL.height)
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

function createMaterials() {
  const lettered = lettering()
  return {
    /** Glossy. Clearcoat is what separates painted bodywork from plastic. */
    paint: new THREE.MeshPhysicalMaterial({
      map: livery(),
      roughness: 0.32,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
    }),
    /** Exposed weave: nearly black, but glossy enough to catch the lamps. */
    carbon: new THREE.MeshPhysicalMaterial({
      color: 0x101113,
      roughness: 0.42,
      metalness: 0.1,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
    }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.12, metalness: 1 }),
    /** Radiator mouths, cockpit interior: things light falls into. */
    shadowed: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.95 }),
    /** Slicks are matte and very dark, and almost never actually black. */
    rubber: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }),
    wheel: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.75,
    }),
    decal: new THREE.MeshStandardMaterial({
      map: lettered,
      transparent: true,
      // Without the sheet there is nothing to cut the letters out of.
      visible: lettered !== null,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    light: new THREE.MeshStandardMaterial({
      color: 0x2a0204,
      emissive: 0xff1a12,
      emissiveIntensity: 0,
    }),
  }
}

type Materials = ReturnType<typeof createMaterials>

// --- bodywork ----------------------------------------------------------------

/** Nose and forward chassis, ending at the front edge of the cockpit. */
const NOSE: Section[] = [
  { z: 2.8, halfWidth: 0.06, bottom: 0.17, top: 0.235, squareness: 2.6 },
  { z: 2.62, halfWidth: 0.092, bottom: 0.16, top: 0.3, squareness: 2.8 },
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
  { z: -0.31, halfWidth: 0.125, bottom: 0.56, top: CAR.height - 0.02, squareness: 2.6 },
  { z: -0.5, halfWidth: 0.16, bottom: 0.5, top: CAR.height, squareness: 2.5 },
  { z: -0.85, halfWidth: 0.165, bottom: 0.4, top: 0.9, squareness: 2.5 },
  { z: -1.3, halfWidth: 0.115, bottom: 0.34, top: 0.73, squareness: 2.4 },
  { z: -1.75, halfWidth: 0.065, bottom: 0.28, top: 0.54, squareness: 2.3 },
  { z: -2.1, halfWidth: 0.035, bottom: 0.26, top: 0.4, squareness: 2.2 },
]

/** A sidepod on +x: high inlet, deep undercut, gone by the rear axle. */
const SIDEPOD: Section[] = [
  { z: 0.34, centreX: 0.51, halfWidth: 0.165, bottom: 0.35, top: 0.55, squareness: 3.6 },
  { z: 0.1, centreX: 0.525, halfWidth: 0.2, bottom: 0.31, top: 0.56, squareness: 3.6 },
  { z: -0.35, centreX: 0.52, halfWidth: 0.21, bottom: 0.24, top: 0.545, squareness: 3.4 },
  { z: -0.8, centreX: 0.47, halfWidth: 0.19, bottom: 0.18, top: 0.49, squareness: 3.2 },
  { z: -1.25, centreX: 0.36, halfWidth: 0.145, bottom: 0.14, top: 0.38, squareness: 3 },
  { z: -1.65, centreX: 0.23, halfWidth: 0.09, bottom: 0.13, top: 0.28, squareness: 2.8 },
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

/** A hole: a short dark plug set just proud of the surface it is cut in. */
const mouth = (z: number, x: number, half: number, low: number, high: number) =>
  loft([
    { z: z + 0.006, centreX: x, halfWidth: half, bottom: low, top: high, squareness: 3.4 },
    { z: z - 0.05, centreX: x, halfWidth: half, bottom: low, top: high, squareness: 3.4 },
  ])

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
  bucket.carbon.push(loft(smooth(FLOOR, 3)))

  both('shadowed', mouth(0.342, 0.515, 0.135, 0.385, 0.525))
  bucket.shadowed.push(mouth(-0.308, 0, 0.098, 0.77, 0.915))
  // Cockpit lining, and the headrest that wraps round behind the helmet.
  both(
    'shadowed',
    loft([
      { z: 0.77, centreX: 0.2, halfWidth: 0.008, bottom: 0.3, top: 0.6, squareness: 8 },
      { z: 0.45, centreX: 0.255, halfWidth: 0.008, bottom: 0.3, top: 0.613, squareness: 8 },
      { z: 0.05, centreX: 0.26, halfWidth: 0.008, bottom: 0.3, top: 0.635, squareness: 8 },
      { z: -0.3, centreX: 0.215, halfWidth: 0.008, bottom: 0.3, top: 0.65, squareness: 8 },
    ]),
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
  bucket.shadowed.push(new THREE.TubeGeometry(rest, 28, 0.048, 8, false))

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
  bucket.carbon.push(new THREE.TubeGeometry(hoop, 56, 0.026, 10, false))
}

/** The parts of both wings that do not move. */
function buildWings(bucket: Bucket): void {
  const front = { thickness: 0.09, camber: 0.09 }
  bucket.carbon.push(
    wing({ span: 1.78, chord: 0.3, angle: -0.06, position: [0, 0.105, 2.7], ...front }),
  )
  for (const side of [-1, 1]) {
    bucket.paint.push(plate(0.014, 0.2, 0.44, [side * 0.893, 0.17, 2.6], side * -0.06))
    // The footplate, which turns air out around the tyre.
    bucket.carbon.push(plate(0.1, 0.012, 0.42, [side * 0.88, 0.07, 2.6]))
    bucket.carbon.push(strut([side * 0.055, 0.12, 2.72], [side * 0.06, 0.21, 2.64], 0.014))
  }

  bucket.carbon.push(
    wing({
      span: 1.0,
      chord: 0.26,
      thickness: 0.1,
      camber: 0.1,
      angle: -0.12,
      position: [0, 0.72, -2.27],
    }),
  )
  for (const side of [-1, 1]) {
    bucket.paint.push(plate(0.018, 0.36, 0.42, [side * 0.505, 0.78, -2.335]))
    bucket.carbon.push(plate(0.014, 0.36, 0.2, [side * 0.5, 0.42, -2.28], side * 0.08))
    bucket.carbon.push(strut([side * 0.045, 0.28, -2.2], [side * 0.09, 0.71, -2.26], 0.013))
  }
}

/** Wishbones, pushrods and track rods: what holds the wheels on. */
function buildSuspension(bucket: Bucket): void {
  const corners = [
    { z: CAR.frontAxle, x: FRONT_TRACK, inner: 0.15, upper: 0.46, lower: 0.2, rod: 0.24 },
    { z: CAR.rearAxle, x: REAR_TRACK, inner: 0.1, upper: 0.35, lower: 0.16, rod: 0.3 },
  ]
  for (const { z, x, inner, upper, lower, rod } of corners) {
    for (const side of [-1, 1]) {
      const hub = side * (x - 0.1)
      for (const spread of [0.24, -0.2]) {
        bucket.carbon.push(
          strut([side * inner, upper, z + spread], [hub, 0.44, z], 0.014),
          strut([side * inner, lower, z + spread], [hub, 0.19, z], 0.015),
        )
      }
      bucket.carbon.push(
        strut([side * inner, rod, z - 0.13], [hub, rod, z - 0.11], 0.011),
        strut([side * inner, upper - 0.02, z], [hub, 0.2, z], 0.012),
        strut([hub, 0.19, z], [hub, 0.44, z], 0.03),
      )
    }
  }
}

// --- lettering ---------------------------------------------------------------

/**
 * Lay a label on the bodywork by dropping each point of it onto the surface.
 * A flat one floats off a curved sidepod at its ends and sinks in at its middle.
 */
function label(
  sheet: readonly [number, number, number, number],
  surface: THREE.Mesh,
  ...where: Parameters<typeof panel>
): THREE.BufferGeometry {
  const geometry = panel(where[0], where[1], where[2], [10, 4])
  const uv = geometry.getAttribute('uv')
  const [left, top, width, height] = sheet
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      (left + uv.getX(i) * width) / DECAL.width,
      1 - (top + (1 - uv.getY(i)) * height) / DECAL.height,
    )
  }
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const ray = new THREE.Raycaster()
  const from = new THREE.Vector3()
  const out = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    out.fromBufferAttribute(normal, i)
    from.fromBufferAttribute(position, i).addScaledVector(out, 0.2)
    ray.set(from, out.clone().negate())
    ray.far = 0.45
    const hit = ray.intersectObject(surface)[0]
    if (hit) from.copy(hit.point).addScaledVector(out, 0.003)
    else from.fromBufferAttribute(position, i)
    position.setXYZ(i, from.x, from.y, from.z)
  }
  return geometry
}

function buildLettering(paint: THREE.Mesh): THREE.BufferGeometry {
  const labels: THREE.BufferGeometry[] = []
  // On the nose, read from in front of the car.
  labels.push(label(SHEET.whiteNumber, paint, [0, 0.5, 1.95], [-0.1, 0, 0], [0, 0, -0.12]))
  for (const side of [-1, 1]) {
    // A person beside the car sees the nose to their right on one side and to
    // their left on the other.
    const along = side
    labels.push(
      label(SHEET.redNumber, paint, [side * 0.05, 0.8, -1.33], [0, 0, along * 0.17], [0, 0.09, 0]),
      label(SHEET.name, paint, [side * 0.72, 0.42, -0.3], [0, 0, along * 0.42], [0, 0.062, 0]),
      label(SHEET.driver, paint, [side * 0.39, 0.625, 0.02], [0, 0, along * 0.13], [0, 0.024, 0]),
    )
  }
  return merged(labels)
}

// --- wheels ------------------------------------------------------------------

/**
 * A tyre as a lathed profile: a cylinder's hard edge catches the lamps as a bright
 * ring and reads as plastic. The coloured band is broken in two places, which is
 * how a spinning wheel is seen to spin.
 */
function tyreGeometry(radius: number, width: number): THREE.BufferGeometry {
  const half = width / 2
  const shoulder = 0.024
  const segments = 40
  const side: [number, number][] = [
    [CAR.rimRadius * 0.98, half - 0.02],
    [radius * 0.76, half - 0.004],
    [radius * 0.84, half],
    [radius * 0.9, half],
    [radius - shoulder, half - 0.004],
    [radius - 0.005, half - shoulder],
    [radius, half - shoulder * 2],
  ]
  const profile = [
    ...side.map(([r, x]) => new THREE.Vector2(r, -x)),
    ...[...side].reverse().map(([r, x]) => new THREE.Vector2(r, x)),
  ]
  const geometry = new THREE.LatheGeometry(profile, segments).toNonIndexed()
  geometry.rotateZ(Math.PI / 2)

  const position = geometry.getAttribute('position')
  const colours = new Float32Array(position.count * 3)
  const rubber = new THREE.Color(0x17181a)
  const band = new THREE.Color(0xd9b400)
  for (let i = 0; i < position.count; i += 3) {
    let y = 0
    let z = 0
    let x = 0
    for (let k = 0; k < 3; k++) {
      x += position.getX(i + k) / 3
      y += position.getY(i + k) / 3
      z += position.getZ(i + k) / 3
    }
    const r = Math.hypot(y, z) / radius
    const turn = Math.abs(Math.atan2(y, z)) / Math.PI
    const marked = Math.abs(x) > half - 0.003 && r > 0.835 && r < 0.9 && turn > 0.14 && turn < 0.86
    const c = marked ? band : rubber
    for (let k = 0; k < 3; k++) colours.set([c.r, c.g, c.b], (i + k) * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry
}

function rimGeometry(width: number): THREE.BufferGeometry {
  const half = width / 2
  const r = CAR.rimRadius
  const dark = 0x1b1c1f
  const parts: THREE.BufferGeometry[] = []
  const lathe = (points: [number, number][], colour: number): void => {
    const g = new THREE.LatheGeometry(
      points.map(([radius, x]) => new THREE.Vector2(radius, x)),
      40,
    )
    g.rotateZ(Math.PI / 2)
    parts.push(tinted(g, colour))
  }
  // Both lips, and the brake drum that fills the middle.
  lathe(
    [
      [r * 0.9, -half + 0.05],
      [r, -half + 0.012],
      [r, half - 0.012],
      [r * 0.9, half - 0.05],
    ],
    0x3a3c41,
  )
  lathe(
    [
      [0.001, -half + 0.075],
      [r * 0.9, -half + 0.075],
      [r * 0.9, half - 0.075],
      [0.001, half - 0.075],
    ],
    0x0b0b0d,
  )
  for (const side of [-1, 1]) {
    for (let i = 0; i < 10; i++) {
      const spoke = new THREE.BoxGeometry(0.022, r * 0.86, 0.02)
      spoke.translate(side * (half - 0.05), r * 0.52, 0)
      // Raked in pairs, so the pattern has a direction.
      spoke.rotateX((Math.floor(i / 2) / 5) * Math.PI * 2 + (i % 2) * 0.32)
      parts.push(tinted(spoke, dark))
    }
    const nut = new THREE.CylinderGeometry(0.03, 0.036, 0.05, 6)
    nut.rotateZ(Math.PI / 2)
    nut.translate(side * (half - 0.045), 0, 0)
    parts.push(tinted(nut, 0xa30b14))
  }
  return merged(parts)
}

/**
 * One wheel, as two nested groups: the outer steers and the inner spins. A single
 * object turned on both axes applies the second in the wrong frame and wobbles
 * like a supermarket trolley.
 */
function buildWheel(radius: number, width: number, materials: Materials) {
  const steer = new THREE.Group()
  const spin = new THREE.Group()
  steer.add(spin)
  spin.add(
    new THREE.Mesh(tyreGeometry(radius, width), materials.rubber),
    new THREE.Mesh(rimGeometry(width), materials.wheel),
  )
  return { steer, spin }
}

// --- the car -----------------------------------------------------------------

export interface CarMesh {
  /** Add this to the scene. Positioned and rotated by the renderer. */
  group: THREE.Group
  /**
   * Everything that is not a wheel, as one child.
   *
   * Pitch and roll are applied here rather than to `group`, so the body leans on
   * its suspension while the wheels stay flat on the road.
   */
  body: THREE.Group
  /** Front-left, front-right: these steer. */
  steering: THREE.Group[]
  /** All four spin groups, in the order FL, FR, RL, RR. */
  spinning: THREE.Group[]
  /** Steering wheel, dash and arms. */
  cockpit: Cockpit
  /** The driver's head. Hidden when the camera is inside it. */
  helmet: THREE.Object3D
  /**
   * See through the halo's pillar. A driver's two eyes look round either side of it;
   * one camera cannot, and would lose the apex behind it.
   */
  fadePillar: (faded: boolean) => void
  /** 0 is Corner Mode, 1 is flaps flat for the straight. */
  setWings: (open: number) => void
  /** The red light at the back, 0..1. It flashes while the car is harvesting. */
  setRainLight: (level: number) => void
  dispose: () => void
}

export function buildCarMesh(): CarMesh {
  const materials = createMaterials()
  const group = new THREE.Group()
  const body = new THREE.Group()
  group.add(body)

  const bucket: Bucket = { paint: [], carbon: [], metal: [], shadowed: [] }
  buildBodywork(bucket)
  buildHalo(bucket)
  buildWings(bucket)
  buildSuspension(bucket)

  for (const name of Object.keys(bucket) as MaterialName[]) {
    const mesh = new THREE.Mesh(merged(bucket[name]), materials[name])
    mesh.name = name
    body.add(mesh)
    if (name === 'paint') {
      // The livery is projected from the side: see `livery`.
      const position = mesh.geometry.getAttribute('position')
      const uv = mesh.geometry.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (position.getZ(i) - CAR.tail) / CAR.length, position.getY(i))
      }
      body.add(new THREE.Mesh(buildLettering(mesh), materials.decal))
    }
  }

  // Flaps, each hinged about its own group's origin.
  const flap = (
    hinge: [number, number, number],
    span: number,
    elements: [number, number, number, number][],
  ): THREE.Group => {
    const hinged = new THREE.Group()
    hinged.position.set(...hinge)
    const parts = elements.map(([chord, angle, y, z]) =>
      wing({ span, chord, thickness: 0.09, camber: 0.12, angle, position: [0, y, z] }),
    )
    hinged.add(new THREE.Mesh(merged(parts), materials.carbon))
    body.add(hinged)
    return hinged
  }
  const frontFlap = flap([0, 0.15, 2.52], 1.76, [
    [0.2, -0.3, 0.02, -0.02],
    [0.15, -0.5, 0.075, -0.13],
  ])
  const rearFlap = flap([0, 0.79, -2.36], 0.985, [
    [0.18, -0.42, 0.01, -0.02],
    [0.14, -0.72, 0.085, -0.11],
  ])

  const light = new THREE.Mesh(plate(0.07, 0.09, 0.03, [0, 0.255, -2.41]), materials.light)
  body.add(light)

  const pillarMaterial = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.5 })
  const pillar = new THREE.Mesh(strut([0, 0.6, 0.8], [0, 0.85, 0.645], 0.017), pillarMaterial)
  body.add(pillar)

  const cockpit = buildCockpit()
  const helmet = buildHelmet()
  helmet.mesh.position.set(0, 0.7, 0.02)
  body.add(cockpit.group, helmet.mesh)

  const steering: THREE.Group[] = []
  const spinning: THREE.Group[] = []
  const front = { z: CAR.frontAxle, r: CAR.frontTyreRadius, w: CAR.frontTyreWidth, steers: true }
  const rear = { z: CAR.rearAxle, r: CAR.rearTyreRadius, w: CAR.rearTyreWidth, steers: false }
  for (const corner of [
    { x: -FRONT_TRACK, ...front },
    { x: FRONT_TRACK, ...front },
    { x: -REAR_TRACK, ...rear },
    { x: REAR_TRACK, ...rear },
  ]) {
    const { steer, spin } = buildWheel(corner.r, corner.w, materials)
    steer.position.set(corner.x, corner.r, corner.z)
    // Wheels hang off `group`, not `body`: the body leans, the wheels do not.
    group.add(steer)
    if (corner.steers) steering.push(steer)
    spinning.push(spin)
  }

  return {
    group,
    body,
    steering,
    spinning,
    cockpit,
    helmet: helmet.mesh,
    fadePillar(faded) {
      pillarMaterial.transparent = faded
      pillarMaterial.opacity = faded ? 0.3 : 1
      pillarMaterial.needsUpdate = true
    },
    setWings(open) {
      frontFlap.rotation.x = open * FRONT_FLAP_TRAVEL
      rearFlap.rotation.x = open * REAR_FLAP_TRAVEL
    },
    setRainLight(level) {
      materials.light.emissiveIntensity = level * 6
    },
    dispose() {
      group.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
      })
      for (const material of Object.values(materials)) {
        if ('map' in material) material.map?.dispose()
        material.dispose()
      }
      pillarMaterial.dispose()
      cockpit.dispose()
      helmet.dispose()
    },
  }
}
