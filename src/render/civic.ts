/**
 * The old city, which is what sector two runs through: the memorial park, the
 * cathedral, City Hall and the Supreme Court facing the Padang, the theatres and
 * museum by the river, and the Fullerton across it.
 *
 * Footprints, heights and the towers behind are from OpenStreetMap contributors
 * (ODbL). The columns, windows and mouldings are laid out by rule along each side that
 * can be seen from the road; their spacing and the lighting are estimates.
 */

import * as THREE from 'three'
import { FACADE, type Block } from './facade'
import { limited } from './pieces'
import { random } from './random'
import { LAMP, Uplit, tone, wash, type Point, type Tone } from './uplit'

type Plan = readonly (readonly [x: number, z: number])[]

interface Civic {
  name: string
  plan: Plan
  height: number
  stone: number
  lamp?: Tone
  /** Metres between columns or windows. */
  bay: number
  /** Storeys of windows. */
  floors: number
  /** Columns stand from here to here, m up, on every side longer than `long`. */
  order?: { from: number; to: number; long: number }
  /** How far the roof rises, and its tiles. Without one it is flat, behind a parapet. */
  roof?: { rise: number; tiles: number }
}

export const CIVIC: readonly Civic[] = [
  {
    name: 'cityHall',
    plan: [
      [-1393, 135],
      [-1342, 96],
      [-1422, -9],
      [-1473, 30],
    ],
    height: 25,
    stone: 0xc9c0ae,
    bay: 6.4,
    floors: 4,
    order: { from: 5.4, to: 18.6, long: 60 },
  },
  {
    name: 'supremeCourt',
    plan: [
      [-1443, 1],
      [-1440, 4],
      [-1424, -11],
      [-1437, -29],
      [-1435, -33],
      [-1451, -55],
      [-1457, -55],
      [-1472, -75],
      [-1491, -63],
      [-1520, -32],
      [-1473, 30],
      [-1463, 22],
    ],
    height: 22,
    stone: 0xbfb9ac,
    bay: 4.6,
    floors: 3,
    order: { from: 5.2, to: 17.2, long: 17 },
  },
  {
    name: 'fullerton',
    plan: [
      [-1360, -443],
      [-1358, -429],
      [-1321, -384],
      [-1302, -387],
      [-1294, -393],
      [-1295, -422],
      [-1289, -423],
      [-1279, -438],
      [-1282, -459],
      [-1287, -469],
      [-1297, -473],
      [-1303, -472],
      [-1309, -503],
      [-1316, -512],
      [-1337, -514],
      [-1345, -495],
      [-1361, -453],
    ],
    height: 34,
    stone: 0xd2c6ae,
    bay: 4.8,
    floors: 6,
    order: { from: 9.6, to: 23.6, long: 20 },
    roof: { rise: 4, tiles: 0x7c2c1c },
  },
  {
    name: 'cricketClub',
    // Six metres back from where it is: its steps come down to the kerb of a road that
    // is narrower than the one drawn here.
    plan: [
      [-1406, -88],
      [-1384, -102],
      [-1384, -113],
      [-1373, -122],
      [-1364, -120],
      [-1344, -136],
      [-1352, -148],
      [-1369, -139],
      [-1379, -145],
      [-1399, -141],
      [-1404, -126],
      [-1415, -103],
    ],
    height: 9.4,
    stone: 0xd8d2c0,
    bay: 3.6,
    floors: 2,
    order: { from: 0.6, to: 8.2, long: 14 },
    roof: { rise: 5.5, tiles: 0x8a3b22 },
  },
  {
    name: 'recreationClub',
    plan: [
      [-1196, 219],
      [-1182, 225],
      [-1144, 219],
      [-1132, 201],
      [-1118, 181],
      [-1125, 158],
      [-1202, 211],
    ],
    height: 13,
    stone: 0xb9bab4,
    bay: 4,
    floors: 3,
    roof: { rise: 2.6, tiles: 0x4a5a5e },
  },
  {
    name: 'waterboatHouse',
    plan: [
      [-1262, -372],
      [-1264, -361],
      [-1269, -353],
      [-1261, -345],
      [-1250, -347],
      [-1241, -358],
      [-1244, -373],
      [-1257, -377],
    ],
    height: 11,
    stone: 0xdfe0da,
    lamp: LAMP.white,
    bay: 3,
    floors: 3,
  },
  {
    name: 'artsHouse',
    plan: [
      [-1486, -114],
      [-1477, -122],
      [-1487, -140],
      [-1480, -146],
      [-1500, -169],
      [-1516, -176],
      [-1528, -178],
      [-1537, -169],
      [-1522, -150],
      [-1523, -137],
      [-1505, -124],
    ],
    height: 13,
    stone: 0xdcd8cc,
    bay: 4.2,
    floors: 2,
    order: { from: 0.8, to: 11.4, long: 20 },
    roof: { rise: 4, tiles: 0x7a3a26 },
  },
  {
    name: 'museum',
    plan: [
      [-1484, -253],
      [-1463, -262],
      [-1478, -278],
      [-1459, -295],
      [-1440, -302],
      [-1433, -319],
      [-1444, -341],
      [-1465, -329],
      [-1485, -351],
      [-1510, -313],
      [-1536, -287],
      [-1542, -258],
      [-1527, -241],
      [-1508, -220],
      [-1495, -232],
    ],
    height: 14,
    stone: 0xded9cc,
    bay: 4.4,
    floors: 3,
    roof: { rise: 5, tiles: 0x7d4128 },
  },
  {
    name: 'theatre',
    plan: [
      [-1420, -177],
      [-1405.5, -189.5],
      [-1438.5, -227],
      [-1453, -214.5],
    ],
    height: 16,
    stone: 0xe2dfd6,
    bay: 4.2,
    floors: 2,
    order: { from: 0.8, to: 13.2, long: 18 },
    roof: { rise: 5, tiles: 0x7b3a27 },
  },
  {
    name: 'concertHall',
    plan: [
      [-1426, -171.5],
      [-1440, -159],
      [-1473, -196.5],
      [-1459, -209],
    ],
    height: 16,
    stone: 0xe2dfd6,
    bay: 4.2,
    floors: 2,
    order: { from: 0.8, to: 13.2, long: 18 },
    roof: { rise: 5, tiles: 0x7b3a27 },
  },
  {
    name: 'cathedral',
    plan: [
      [-1342, 236],
      [-1330, 250],
      [-1339, 254],
      [-1325, 272],
      [-1313, 275],
      [-1298, 274],
      [-1301, 266],
      [-1295, 250],
      [-1288, 237],
      [-1295, 229],
      [-1308, 231],
      [-1314, 238],
      [-1328, 219],
      [-1341, 228],
    ],
    height: 12,
    stone: 0xe4e6e4,
    lamp: LAMP.white,
    bay: 4,
    floors: 1,
    roof: { rise: 9, tiles: 0x6d6a66 },
  },
  {
    name: 'oneFullerton',
    plan: [
      [-1204, -437],
      [-1196, -431],
      [-1186, -432],
      [-1178, -441],
      [-1178, -452],
      [-1250, -589],
      [-1263, -590],
      [-1274, -581],
      [-1273, -573],
    ],
    height: 11,
    stone: 0x7f898e,
    lamp: LAMP.white,
    bay: 5,
    floors: 2,
  },
]

/** The towers and the malls behind, drawn as ordinary buildings. */
export const CIVIC_BLOCKS: readonly Block[] = [
  // Raffles City and its hotels.
  { x: -1174, z: 405, width: 150, depth: 150, height: 30, heading: 0.76, facade: FACADE.podium },
  { x: -1180, z: 335, width: 44, depth: 36, height: 226, heading: 0.76, facade: FACADE.hotel },
  { x: -1180, z: 335, width: 36, depth: 44, height: 226.4, heading: 0.76, facade: FACADE.hotel },
  { x: -1210, z: 441, width: 39, depth: 40, height: 158, heading: 1.54, facade: FACADE.glass },
  { x: -1124, z: 425, width: 104, depth: 51, height: 88, heading: 0.74, facade: FACADE.hotel },
  // The new Supreme Court and its disc, and Parliament.
  { x: -1524, z: 54, width: 78, depth: 118, height: 27, heading: 0.64, facade: FACADE.glass },
  { x: -1575, z: -150, width: 65, depth: 35, height: 15, heading: 0.76, facade: FACADE.podium },
  { x: -1578, z: -89, width: 43, depth: 100, height: 15, heading: 0.74, facade: FACADE.podium },
  { x: -1476, z: 276, width: 36, depth: 36, height: 111, heading: 0.6, facade: FACADE.glass },
  // What the Esplanade's shells stand on.
  { x: -1004, z: -84, width: 100, depth: 62, height: 7, heading: 0.99, facade: FACADE.podium },
  // Raffles Place: Maybank, Bank of China, and the towers behind the Fullerton.
  { x: -1385, z: -474, width: 38, depth: 30, height: 175, heading: 1.26, facade: FACADE.glass },
  { x: -1420, z: -488, width: 31, depth: 34, height: 168, heading: 1.26, facade: FACADE.flats },
  { x: -1460, z: -508, width: 31, depth: 64, height: 174, heading: 0.22, facade: FACADE.glass },
  { x: -1366, z: -573, width: 51, depth: 34, height: 95, heading: 0.42, facade: FACADE.glass },
  { x: -1424, z: -563, width: 43, depth: 34, height: 148, heading: 0.16, facade: FACADE.glass },
  { x: -1460, z: -608, width: 40, depth: 41, height: 190, heading: 1.04, facade: FACADE.flats },
  { x: -1543, z: -510, width: 36, depth: 36, height: 162, heading: 1.02, facade: FACADE.glass },
  { x: -1651, z: -489, width: 34, depth: 34, height: 280, heading: 0.22, facade: FACADE.glass },
  { x: -1564, z: -593, width: 43, depth: 42, height: 283, heading: 0.22, facade: FACADE.glass },
  { x: -1610, z: -578, width: 44, depth: 44, height: 209, heading: 0.24, facade: FACADE.glass },
  { x: -1745, z: -488, width: 39, depth: 28, height: 188, heading: 0.6, facade: FACADE.flats },
]

/** Open ground nothing may be invented on: middle and radius, m. */
export const CIVIC_GROUND: readonly { x: number; z: number; radius: number }[] = [
  { x: -1030, z: 262, radius: 85 },
  { x: -1310, z: 250, radius: 75 },
  { x: -1240, z: 60, radius: 110 },
  { x: -1310, z: -40, radius: 100 },
  { x: -1200, z: -60, radius: 90 },
  { x: -1010, z: -90, radius: 90 },
  { x: -1500, z: -240, radius: 60 },
  { x: -1150, z: -410, radius: 60 },
  ...CIVIC.map(({ plan }) => {
    const [x, z] = middleOf(plan)
    return { x, z, radius: Math.max(...plan.map((p) => Math.hypot(p[0] - x, p[1] - z))) }
  }),
]

function middleOf(plan: Plan): readonly [number, number] {
  const sum = plan.reduce(([x, z], p) => [x + p[0], z + p[1]] as const, [0, 0] as const)
  return [sum[0] / plan.length, sum[1] / plan.length]
}

/** Is this inside one of these buildings, or right against it? */
export function inCivic(x: number, z: number): boolean {
  return CIVIC.some(({ plan }) => {
    let inside = false
    for (let i = 0, j = plan.length - 1; i < plan.length; j = i++) {
      const [a, b] = [plan[i]!, plan[j]!]
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]]
      const t = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)
      const near = Math.min(1, Math.max(0, t))
      if (Math.hypot(a[0] + dx * near - x, a[1] + dz * near - z) < 5) return true
      if (a[1] > z !== b[1] > z && x < (dx * (z - a[1])) / dz + a[0]) inside = !inside
    }
    return inside
  })
}

function build(spec: Civic, clearance: (x: number, z: number) => number): Uplit {
  const out = new Uplit()
  const dice = random(spec.plan.length * 7919 + spec.height)
  const { plan, height, bay, floors, order, roof } = spec
  const lamp = spec.lamp ?? LAMP.warm
  const stone = tone(spec.stone, lamp)
  const bright = tone(spec.stone, lamp, 1.25)
  const room = tone(0xffd9a0)
  const glass: Tone = [0.012, 0.015, 0.02]
  const area = plan.reduce((sum, p, i) => {
    const q = plan[(i + 1) % plan.length]!
    return sum + p[0] * q[1] - q[0] * p[1]
  }, 0)
  const turn = area > 0 ? 1 : -1
  const foot = 1.1
  const eaves = height - 2.6
  const light = wash(0, 7, 0.55, 0.07)

  plan.forEach((a, i) => {
    const b = plan[(i + 1) % plan.length]!
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    const [ux, uz] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length]
    const [nx, nz] = [uz * turn, -ux * turn]
    /** `s` metres along this side, `o` out from it. */
    const at = (s: number, y: number, o: number): Point => [
      a[0] + ux * s + nx * o,
      y,
      a[1] + uz * s + nz * o,
    ]
    const band = (
      from: number,
      to: number,
      low: number,
      high: number,
      o: number,
      colour: Tone,
      l0: number,
      l1 = l0,
    ): void =>
      out.quad(at(from, low, o), at(to, low, o), at(from, high, o), at(to, high, o), colour, l0, l1)
    /** A moulding: its face, its top, and the bright underside. */
    const ledge = (low: number, high: number, o: number, l: number): void => {
      band(-o, length + o, low, high, o, bright, l * 1.1, l * 0.7)
      out.quad(at(0, low, 0), at(length, low, 0), at(-o, low, o), at(length + o, low, o), stone, l)
      out.quad(
        at(-o, high, o),
        at(length + o, high, o),
        at(0, high, 0),
        at(length, high, 0),
        stone,
        0.1,
      )
    }

    const [mx, , mz] = at(length / 2, 0, 0)
    const away = clearance(mx, mz)
    const seen = away < 130 && clearance(mx + nx * 14, mz + nz * 14) < away + 3
    band(0, length, 0, eaves * 0.5, 0, stone, light(0), light(eaves * 0.5))
    band(0, length, eaves * 0.5, height, 0, stone, light(eaves * 0.5), light(height) + 0.1)
    if (!seen) return

    // Rusticated below: a shadow between each course and the next.
    for (let y = 0.7; y < Math.min(4.6, height * 0.3); y += 0.75) {
      band(0, length, y, y + 0.07, 0.03, stone, 0.2)
    }
    // Quoins, so that a corner is a corner.
    for (const s of [0, length - 0.9]) band(s, s + 0.9, foot, eaves, 0.12, bright, 0.72, 0.3)
    ledge(eaves, eaves + 0.9, 0.9, 0.42)
    ledge(height - 0.4, height, 0.35, 0.3)
    ledge(foot - 0.3, foot, 0.25, 0.6)
    const bays = Math.max(1, Math.round((length - 1) / bay))
    const step = length / bays
    const columns = order && length >= order.long
    const storey = (eaves - foot) / floors
    for (let k = 0; k < bays; k++) {
      const s = (k + 0.5) * step
      const wide = Math.min(1.05, step * 0.27)
      for (let f = 0; f < floors; f++) {
        const [low, high] = [foot + f * storey + storey * 0.22, foot + (f + 1) * storey - 0.55]
        // The frame, then the pane set in it, half of them with somebody home.
        band(
          s - wide - 0.22,
          s + wide + 0.22,
          low - 0.2,
          high + 0.25,
          0.08,
          bright,
          light(low) * 1.15,
        )
        const home = dice() < 0.42
        band(
          s - wide,
          s + wide,
          low,
          high,
          0.14,
          home ? room : glass,
          home ? 0.5 : 1,
          home ? 0.85 : 1,
        )
        if (home) band(s - 0.05, s + 0.05, low, high, 0.18, stone, 0.25)
      }
    }
    if (!order || !columns) return
    const { from, to } = order
    const thick = Math.min(0.85, (to - from) / 17)
    const gap = 2.1
    // The podium they stand on and the beam they carry.
    band(0, length, 0, from, gap + 0.8, stone, 0.5, 0.36)
    out.quad(
      at(0, from, 0),
      at(length, from, 0),
      at(0, from, gap + 0.8),
      at(length, from, gap + 0.8),
      bright,
      0.75,
    )
    band(0, length, to, to + 1.7, gap + 0.7, bright, 0.55, 0.34)
    out.quad(
      at(0, to, 0),
      at(length, to, 0),
      at(0, to, gap + 0.7),
      at(length, to, gap + 0.7),
      stone,
      0.6,
    )
    out.quad(
      at(0, to + 1.7, gap + 0.7),
      at(length, to + 1.7, gap + 0.7),
      at(0, to + 1.7, 0),
      at(length, to + 1.7, 0),
      stone,
      0.12,
    )
    const shaft = wash(from, 8, 0.75, 0.16)
    for (let k = 0; k <= bays; k++) {
      const s = Math.min(length - thick, Math.max(thick, k * step))
      const sides = 9
      const ring = (y: number, r: number, n: number): Point => {
        const angle = (n / sides) * Math.PI * 2
        return at(s + Math.cos(angle) * r, y, gap + Math.sin(angle) * r)
      }
      for (let n = 0; n < sides; n++) {
        const round = 0.62 + 0.38 * Math.sin(((n + 0.5) / sides) * Math.PI * 2 + 0.5)
        const half = (from + to) / 2
        out.quad(
          ring(from, thick, n),
          ring(from, thick, n + 1),
          ring(half, thick * 0.96, n),
          ring(half, thick * 0.96, n + 1),
          bright,
          shaft(from) * round,
          shaft(half) * round,
        )
        out.quad(
          ring(half, thick * 0.96, n),
          ring(half, thick * 0.96, n + 1),
          ring(to, thick * 0.84, n),
          ring(to, thick * 0.84, n + 1),
          bright,
          shaft(half) * round,
          (shaft(to) + 0.12) * round,
        )
      }
      for (const [low, high] of [
        [from, from + 0.45],
        [to - 0.55, to],
      ] as const) {
        const r = thick * 1.35
        band(s - r, s + r, low, high, gap + r, bright, low === from ? 0.95 : 0.6)
      }
    }
  })

  const [cx, cz] = middleOf(plan)
  const flat = THREE.ShapeUtils.triangulateShape(
    plan.map(([x, z]) => new THREE.Vector2(x, z)),
    [],
  )
  const cap = (y: number, by: number, colour: Tone, l: number): void => {
    for (const face of flat) {
      const [p, q, r] = face.map((k): Point => {
        const [x, z] = plan[k]!
        return [cx + (x - cx) * by, y, cz + (z - cz) * by]
      })
      out.triangle(p!, q!, r!, colour, l)
    }
  }
  if (roof) {
    const tiles = tone(roof.tiles, [1, 0.9, 0.8])
    plan.forEach((a, i) => {
      const b = plan[(i + 1) % plan.length]!
      const inset = (p: readonly [number, number], y: number, by: number): Point => [
        cx + (p[0] - cx) * by,
        y,
        cz + (p[1] - cz) * by,
      ]
      const [y0, y1] = [height, height + roof.rise]
      out.quad(
        inset(a, y0, 1),
        inset(b, y0, 1),
        inset(a, y1, 0.72),
        inset(b, y1, 0.72),
        tiles,
        0.34,
        0.14,
      )
    })
    cap(height + roof.rise, 0.72, tiles, 0.12)
  } else {
    cap(height - 0.9, 1, stone, 0.05)
  }
  return out
}

/** The court's green dome on its drum, and the pediment over the door. */
function courtDome(out: Uplit): void {
  const [x, z] = [-1456, -35]
  const stone = tone(0xc4beb0)
  const copper = tone(0x5fa58b, LAMP.white)
  out.add(new THREE.CylinderGeometry(9.4, 9.4, 3, 32).translate(x, 23, z), stone, wash(21, 5, 0.6))
  out.add(
    new THREE.CylinderGeometry(7.4, 7.4, 6, 32, 1, true).translate(x, 27, z),
    stone,
    wash(24, 4, 0.85),
  )
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2
    out.add(
      new THREE.CylinderGeometry(0.42, 0.48, 5.4, 6).translate(
        x + Math.cos(angle) * 8.5,
        27,
        z + Math.sin(angle) * 8.5,
      ),
      stone,
      wash(24, 5, 1.05),
    )
  }
  out.add(new THREE.CylinderGeometry(9.2, 9.2, 0.8, 32).translate(x, 30.2, z), stone, () => 0.5)
  out.add(
    new THREE.SphereGeometry(8, 32, 10, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, 1.02, 1)
      .translate(x, 30.5, z),
    copper,
    wash(30, 7, 0.62, 0.12),
  )
  out.add(new THREE.CylinderGeometry(1.1, 1.3, 2.6, 10).translate(x, 39.4, z), stone, () => 0.75)
  out.add(new THREE.ConeGeometry(1.4, 1.9, 10).translate(x, 41.6, z), copper, () => 0.4)
  // Faces the Padang, as the whole front does.
  const gable = new THREE.Shape(
    [
      [-13, 0],
      [13, 0],
      [0, 5.2],
    ].map(([u, v]) => new THREE.Vector2(u, v)),
  )
  out.add(
    new THREE.ExtrudeGeometry(gable, { depth: 4, bevelEnabled: false })
      .rotateY(Math.PI / 2 + 0.64)
      .translate(-1438, 19, -31),
    stone,
    wash(19, 6, 0.7, 0.12),
  )
}

function spires(out: Uplit): void {
  const white = tone(0xe8ebea, LAMP.white)
  // The cathedral's tower, and the spire that is the only thing here meant to be one.
  const [x, z] = [-1337, 221]
  const tower = (size: number, low: number, high: number): THREE.BufferGeometry =>
    new THREE.BoxGeometry(size, high - low, size, 1, 3)
      .rotateY(0.64)
      .translate(x, (low + high) / 2, z)
  out.add(tower(11, 0, 24), white, wash(0, 16, 0.75, 0.12))
  out.add(tower(8.6, 24, 34), white, wash(24, 8, 0.8, 0.12))
  out.add(
    new THREE.ConeGeometry(4.6, 29, 8, 5).translate(x, 48.5, z),
    white,
    wash(34, 16, 0.85, 0.14),
  )
  for (const [dx, dz] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    for (const [r, y, tall] of [
      [5, 24, 7],
      [3.9, 34, 6],
    ] as const) {
      const [c, s] = [Math.cos(0.64), Math.sin(0.64)]
      out.add(
        new THREE.ConeGeometry(0.75, tall, 4).translate(
          x + r * (dx * c + dz * s),
          y + tall / 2,
          z + r * (dz * c - dx * s),
        ),
        white,
        wash(y, 6, 0.9, 0.14),
      )
    }
  }
  // Lancets.
  const dark: Tone = [0.02, 0.02, 0.025]
  for (const [low, high, out_] of [
    [5, 13, 5.55],
    [16, 22, 5.55],
    [26, 32, 4.35],
  ] as const) {
    for (let side = 0; side < 4; side++) {
      for (const across of [-1.7, 1.7]) {
        out.add(
          new THREE.PlaneGeometry(1.2, high - low)
            .translate(across, (low + high) / 2, out_)
            .rotateY(0.64 + (side * Math.PI) / 2)
            .translate(x, 0, z),
          dark,
          () => 1,
        )
      }
    }
  }
  // The civilian war memorial: four shafts, one for each community, 68m tall.
  for (const [dx, dz] of [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ] as const) {
    out.add(
      new THREE.CylinderGeometry(0.75, 1.5, 67.4, 4, 6)
        .rotateY(Math.PI / 4 + 0.7)
        .translate(-1036 + dx * 2.1, 33.7, 272 + dz * 2.1),
      white,
      wash(0, 34, 0.95, 0.1),
    )
  }
  // The theatres' clock tower.
  const cream = tone(0xe2dfd6)
  const [cx, cz] = [-1426, -178]
  const stage = (size: number, low: number, high: number): THREE.BufferGeometry =>
    new THREE.BoxGeometry(size, high - low, size, 1, 3)
      .rotateY(0.75)
      .translate(cx, (low + high) / 2, cz)
  out.add(stage(8, 0, 30), cream, wash(12, 14, 0.6, 0.14))
  out.add(stage(9, 30, 31), cream, () => 0.6)
  out.add(stage(6.8, 31, 41), cream, wash(31, 8, 0.8, 0.14))
  out.add(
    new THREE.SphereGeometry(3.6, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(cx, 41, cz),
    cream,
    wash(41, 4, 0.7, 0.14),
  )
  out.add(new THREE.ConeGeometry(0.5, 8, 6).translate(cx, 48, cz), cream, () => 0.4)
  for (let side = 0; side < 4; side++) {
    out.add(
      new THREE.CircleGeometry(2, 24)
        .translate(0, 36, 3.5)
        .rotateY(0.75 + (side * Math.PI) / 2)
        .translate(cx, 0, cz),
      [1, 0.93, 0.75],
      () => 1.3,
    )
  }
}

/** Head of a lion, tail of a fish, and it spouts into the bay. */
function merlion(out: Uplit): void {
  const [x, z] = [-1152, -406]
  const white = tone(0xeef0f0, LAMP.white)
  const light = wash(0, 9, 0.95, 0.2)
  const profile = [
    [2.2, 0],
    [2.4, 0.7],
    [1.7, 1.2],
    [1.5, 2.2],
    [1.75, 3.4],
    [1.45, 4.8],
    [1.5, 5.6],
    [1.95, 6.4],
    [1.9, 7.4],
    [1.2, 8.3],
    [0, 8.6],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  out.add(new THREE.LatheGeometry(profile, 14).translate(x, 0, z), white, light)
  out.add(
    new THREE.BoxGeometry(1.5, 1.3, 1.3).rotateY(0.3).translate(x + 1.9, 6.7, z - 0.5),
    white,
    light,
  )
  out.add(
    new THREE.TorusGeometry(1.7, 0.42, 6, 12)
      .rotateY(Math.PI / 2 + 0.3)
      .translate(x + 0.5, 6.9, z - 0.1),
    white,
    light,
  )
  out.add(
    new THREE.SphereGeometry(2.7, 10, 5).scale(1, 0.32, 1).translate(x, 0.5, z),
    tone(0x9fc4d8, LAMP.white),
    () => 0.6,
  )
  const jet = Array.from({ length: 7 }, (_, i) => {
    const t = i / 6
    return new THREE.Vector3(x + 2.6 + t * 12, 6.5 + t * 1.6 - t * t * 8, z - 0.7 - t * 3.7)
  })
  out.add(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(jet), 12, 0.22, 5),
    [0.75, 0.88, 1],
    () => 0.8,
  )
}

/** The Esplanade: glass shells under a skin of pointed sunshades, lit from inside. */
function esplanade(out: Uplit): void {
  for (const [x, z, long, wide, tall, heading] of [
    [-1036, -124, 45, 30, 31, 1.32],
    [-981, -43, 50, 31, 31, 1.3],
  ] as const) {
    const [around, up] = [56, 13]
    const point = (i: number, j: number, swell: number): Point => {
      const angle = (i / around) * Math.PI * 2
      // Stops short of the pole, where the panels would be slivers.
      const rise = (j / up) * 1.42
      const [c, s] = [Math.cos(rise) ** 0.8, Math.sin(rise)]
      const [px, pz] = [Math.cos(angle) * c * (wide + swell), Math.sin(angle) * c * (long + swell)]
      return [
        x + px * Math.sin(heading) + pz * Math.cos(heading),
        s * (tall + swell) + 0.5,
        z + px * Math.cos(heading) - pz * Math.sin(heading),
      ]
    }
    const shade = tone(0xb9bfb0, [1, 0.93, 0.8])
    const inside = tone(0xffcf8c)
    for (let j = 0; j < up; j++) {
      for (let i = 0; i < around; i++) {
        const k = i + (j % 2) * 0.5
        const [a, b, c, d] = [
          point(k, j, 0),
          point(k + 1, j, 0),
          point(k + 0.5, j + 1, 0),
          point(k + 0.5, j - 0.4, 0),
        ]
        const tip = point(k + 0.5, j + 0.22, 2.1)
        const glow = 0.42 * (1 - (0.6 * j) / up)
        // The glass behind, then the hood over it: bright beneath, dull on top.
        out.triangle(a, b, c, inside, glow)
        out.triangle(a, tip, c, shade, 0.2)
        out.triangle(tip, b, c, shade, 0.34)
        out.triangle(a, d, tip, inside, glow * 1.3)
      }
    }
    const lid = point(0, up, 0)
    for (let i = 0; i < around; i++) {
      out.triangle(point(i, up, 0), point(i + 1, up, 0), [x, lid[1] + 0.6, z], shade, 0.16)
    }
  }
}

export function buildCivic(clearance: (x: number, z: number) => number): THREE.Mesh[] {
  const monuments = new Uplit()
  courtDome(monuments)
  spires(monuments)
  merlion(monuments)
  const shells = new Uplit()
  esplanade(shells)
  return [
    ...CIVIC.map((spec) => limited(build(spec, clearance).mesh(spec.name), 900)),
    monuments.mesh('monuments'),
    shells.mesh('esplanade'),
  ]
}
