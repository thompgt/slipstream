/**
 * The towers, each where it stands and in its own shape.
 *
 * A skyline is recognised by its outline. A box can be any building; the wedge of One
 * Raffles Place beside the stacked octagons of UOB Plaza can only be Singapore. So every
 * tower is raised from its surveyed plan, setbacks and all, and drawn by the same wall
 * shader as the street frontage, in one mesh.
 *
 * The names on the roofs are invented. The real ones are not ours to publish.
 */

import * as THREE from 'three'
import { paintTexture } from './canvas'
import { FACADE, facadeMaterial, type Facade } from './facade'
import { TOWERS } from './skylineSurvey'

type Spot = readonly [x: number, z: number]

/** Floodlighting on a tower's top: colour, and how far down it comes, m. */
const CROWNS = [
  { colour: 0x000000, reach: 0.01 },
  { colour: 0xffb45a, reach: 11 },
  { colour: 0xe9f2ff, reach: 7 },
  { colour: 0x3f7dff, reach: 8 },
  { colour: 0x9a5cff, reach: 14 },
  { colour: 0xd8503c, reach: 7 },
  { colour: 0x8dffc8, reach: 6 },
] as const

const NAMES = [
  'MERIDIAN',
  'HARBOURNE',
  'OCTAVE',
  'STRAITS & CO',
  'KESTREL',
  'NORDHAVN',
  'LUMEN',
  'TANAMERA',
  'ORCHARD RE',
  'PALISADE',
  'SOLIS',
  'QUAYSIDE',
] as const

/** What the letters are lit in, one name after another. */
const SIGN_COLOURS = ['#ff5a48', '#f4f8ff', '#ffc46a', '#6fb4ff'] as const

/** A plan raised to a height, narrowing on the way if it has a second one. */
export interface Tower {
  facade: Facade
  base: number
  top: number
  crown: number
  /** Metres the roof falls from its high side to its low side. */
  slant: number
  sign: boolean
  /** Outline at the bottom, either way round. */
  plan: readonly Spot[]
  /** Outline at the top, corner for corner with `plan`. The same if left out. */
  roof?: readonly Spot[]
}

const signedArea = (plan: readonly Spot[]): number =>
  plan.reduce((sum, a, i) => {
    const b = plan[(i + 1) % plan.length]!
    return sum + a[0] * b[1] - b[0] * a[1]
  }, 0) / 2

export const SURVEYED: readonly Tower[] = TOWERS.map(
  ([facade, base, top, crown, slant, sign, outline]) => ({
    facade,
    base,
    top,
    crown,
    slant,
    sign: sign === 1,
    plan: Array.from({ length: outline.length / 2 }, (_, i): Spot => [
      outline[i * 2]!,
      outline[i * 2 + 1]!,
    ]),
  }),
)

export const middleOf = (plan: readonly Spot[]): { x: number; z: number; reach: number } => {
  const x = plan.reduce((sum, p) => sum + p[0], 0) / plan.length
  const z = plan.reduce((sum, p) => sum + p[1], 0) / plan.length
  return { x, z, reach: Math.max(...plan.map((p) => Math.hypot(p[0] - x, p[1] - z))) }
}

/** Painted panels, stone and metal, as in `facade.ts`. */
const WALLS = [0x6f7276, 0x8d857a, 0x5c6269, 0x77808a, 0x9aa0a3] as const

/**
 * @param facing What the names on the roofs are turned towards: the bay.
 */
export function buildSkyline(
  towers: readonly Tower[],
  facing: { x: number; z: number },
): THREE.Object3D[] {
  const positions: number[] = []
  const normals: number[] = []
  const colours: number[] = []
  const walls: number[] = []
  const styles: number[] = []
  const crowns: number[] = []
  const signs = { positions: [] as number[], uvs: [] as number[] }
  let named = 0
  const paint = new THREE.Color()
  const flood = new THREE.Color()

  for (const tower of towers) {
    const { base, top, facade } = tower
    // The wall shader reads along each wall in the direction its normal implies.
    const turn = <T>(list: readonly T[]): readonly T[] =>
      signedArea(tower.plan) > 0 ? [...list].reverse() : list
    const plan = turn(tower.plan)
    const roof = turn(tower.roof ?? tower.plan)
    const { x, z, reach } = middleOf(plan)
    // By the plan and not the height, so the stages of one tower match.
    const seed =
      Math.abs(Math.sin(Math.round(x / 60) * 12.9 + Math.round(z / 60) * 78.2) * 43758.5) % 1
    paint.setHex(WALLS[Math.floor(seed * WALLS.length)]!)
    const crown = CROWNS[tower.crown]!
    flood.setHex(crown.colour)
    // The high side is the one away from the water, so the slope faces it.
    const away = Math.atan2(x - facing.x, z - facing.z)
    const heightAt = ([px, pz]: Spot): number =>
      top -
      tower.slant * (0.5 - ((px - x) * Math.sin(away) + (pz - z) * Math.cos(away)) / (2 * reach))

    const corner = (
      at: Spot,
      y: number,
      along: number,
      normal: readonly [number, number, number],
      wall: number,
    ): void => {
      positions.push(at[0], y, at[1])
      normals.push(...normal)
      colours.push(paint.r, paint.g, paint.b)
      walls.push(along, base, wall)
      styles.push(seed, facade, 0)
      crowns.push(flood.r, flood.g, flood.b, Math.min(crown.reach, top - base))
    }

    let along = 0
    let best = { score: 0, a: plan[0]!, b: plan[0]!, normal: [0, 0] as Spot, y: top }
    plan.forEach((a, i) => {
      const next = (i + 1) % plan.length
      const b = plan[next]!
      const [c, d] = [roof[i]!, roof[next]!]
      const long = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (long < 0.01) return
      const normal = [-(b[1] - a[1]) / long, 0, (b[0] - a[0]) / long] as const
      const [from, to] = [along, along + long]
      const [ya, yb] = [heightAt(c), heightAt(d)]
      const edge = (ya + yb) / 2
      corner(a, base, from, normal, edge)
      corner(b, base, to, normal, edge)
      corner(d, yb, to, normal, edge)
      corner(a, base, from, normal, edge)
      corner(d, yb, to, normal, edge)
      corner(c, ya, from, normal, edge)
      along = to

      const [mx, mz] = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2]
      const off = Math.hypot(facing.x - mx, facing.z - mz)
      const turned = (normal[0] * (facing.x - mx) + normal[2] * (facing.z - mz)) / off
      const score = turned * Math.min(long, 34)
      if (score > best.score) {
        best = { score, a: c, b: d, normal: [normal[0], normal[2]], y: Math.min(ya, yb) }
      }
    })
    const flat = roof.map(([px, pz]) => new THREE.Vector2(px, -pz))
    for (const face of THREE.ShapeUtils.triangulateShape(flat, [])) {
      const [a, b, c] = face.map((i) => roof[i]!) as [Spot, Spot, Spot]
      const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0
      for (const at of up ? [a, b, c] : [a, c, b]) corner(at, heightAt(at), 0, [0, 1, 0], top)
    }

    if (tower.sign && best.score > 0) {
      const { a, b, normal, y } = best
      const long = Math.hypot(b[0] - a[0], b[1] - a[1])
      const wide = Math.min(long * 0.86, 44)
      const high = wide / 6
      const [mx, mz] = [(a[0] + b[0]) / 2 + normal[0] * 0.6, (a[1] + b[1]) / 2 + normal[1] * 0.6]
      const [ux, uz] = [((b[0] - a[0]) / long) * (wide / 2), ((b[1] - a[1]) / long) * (wide / 2)]
      const row = named++ % NAMES.length
      const [low, up] = [1 - (row + 1) / NAMES.length, 1 - row / NAMES.length]
      // Under the floodlit part, or it is white on white.
      const head = y - (tower.crown ? Math.min(crown.reach, top - base) : 0) - 1
      const foot = head - high
      signs.positions.push(mx - ux, foot, mz - uz, mx + ux, foot, mz + uz, mx + ux, head, mz + uz)
      signs.positions.push(mx - ux, foot, mz - uz, mx + ux, head, mz + uz, mx - ux, head, mz - uz)
      // Read from outside, and the whole scene is drawn in a mirror.
      signs.uvs.push(1, low, 0, low, 0, up, 1, low, 0, up, 1, up)
    }
  }

  const geometry = new THREE.BufferGeometry()
  const put = (name: string, values: number[], size: number): void => {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size))
  }
  put('position', positions, 3)
  put('normal', normals, 3)
  put('color', colours, 3)
  put('wall', walls, 3)
  put('style', styles, 3)
  put('crown', crowns, 4)
  const material = facadeMaterial()
  material.vertexColors = true
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'skyline'

  const letters = new THREE.BufferGeometry()
  letters.setAttribute('position', new THREE.Float32BufferAttribute(signs.positions, 3))
  letters.setAttribute('uv', new THREE.Float32BufferAttribute(signs.uvs, 2))
  const boards = new THREE.Mesh(
    letters,
    new THREE.MeshBasicMaterial({
      map: signTexture(),
      side: THREE.DoubleSide,
    }),
  )
  ;(boards.material as THREE.MeshBasicMaterial).color.setScalar(1.7)
  boards.name = 'roofNames'
  return [mesh, boards]
}

function signTexture(): THREE.Texture | null {
  const [width, row] = [512, 85]
  return paintTexture(width, row * NAMES.length, (g) => {
    g.fillStyle = '#05070a'
    g.fillRect(0, 0, width, row * NAMES.length)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    NAMES.forEach((name, i) => {
      g.font = '700 62px Arial, sans-serif'
      g.fillStyle = SIGN_COLOURS[i % SIGN_COLOURS.length]!
      g.fillText(name, width / 2, row * (i + 0.53), width * 0.94)
    })
  })
}

// --- Marina Bay Sands ---------------------------------------------------------

/** Outlines of the three towers, bay side first, from OpenStreetMap contributors (ODbL). */
const SANDS: readonly (readonly [Spot, Spot, Spot, Spot])[] = [
  [
    [-578, -913],
    [-618, -957],
    [-579, -992],
    [-539, -948],
  ],
  [
    [-513, -818],
    [-546, -870],
    [-503, -897],
    [-470, -845],
  ],
  [
    [-470, -737],
    [-489, -780],
    [-460, -793],
    [-438, -742],
  ],
]

/** The deck over their roofs, from the same place. It runs on past the northern one. */
export const SKYPARK: readonly Spot[] = [
  [-456, -716],
  [-446, -695],
  [-441, -691],
  [-435, -689],
  [-427, -697],
  [-426, -725],
  [-439, -768],
  [-470, -839],
  [-508, -898],
  [-554, -954],
  [-595, -994],
  [-609, -987],
  [-617, -978],
  [-621, -966],
  [-568, -912],
  [-531, -862],
  [-494, -799],
]

/** Height of the roofs, and of the floor where the leaning half meets the upright one, m. */
const SANDS_HEIGHT = 193
const SANDS_JOIN = 78

/**
 * Each tower is two slabs. The one on the bay stands up straight; the other starts well
 * behind it and leans in until they touch, a third of the way up.
 */
export const SANDS_TOWERS: readonly Tower[] = SANDS.flatMap(([a, b, c, d]) => {
  /** The strip of the plan between two fractions of the way back from the bay. */
  const strip = (from: number, to: number): readonly Spot[] => {
    const back = (p: Spot, q: Spot, t: number): Spot => [
      p[0] + (q[0] - p[0]) * t,
      p[1] + (q[1] - p[1]) * t,
    ]
    return [back(a, d, from), back(b, c, from), back(b, c, to), back(a, d, to)]
  }
  const slab = { facade: FACADE.hotel, crown: 0, slant: 0, sign: false } as const
  return [
    { ...slab, base: 0, top: SANDS_HEIGHT, plan: strip(0, 0.38) },
    { ...slab, base: 0, top: SANDS_JOIN, plan: strip(0.68, 1), roof: strip(0.38, 0.74) },
    { ...slab, base: SANDS_JOIN, top: SANDS_HEIGHT, plan: strip(0.38, 0.74) },
  ]
})
