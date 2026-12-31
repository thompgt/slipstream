/**
 * Singapore, around the circuit.
 *
 * Landmarks stand at their real coordinates and roughly their real sizes, so the
 * view across the bay from the Esplanade or down from the Flyer is the right one.
 * They are shapes, not models. Every tower over sixty metres is real too (`skyline.ts`).
 * The low buildings between them are invented: podiums and setbacks, lining the streets
 * the circuit runs down and filling the ground behind.
 *
 * The invented ones are one instanced mesh and the towers another, both drawn by `facade.ts`;
 * all landmarks are one merged mesh with their lighting baked into vertex colours.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { marinaBayPlace } from '../track/circuits/marinaBay'
import type { LonLat } from '../track/survey'
import type { TrackData } from '../track/spline'
import { buildBlocks, massing, type Block } from './facade'
import { buildBridges, RIVER } from './bridges'
import { buildCivic, CIVIC_BLOCKS, CIVIC_GROUND, inCivic } from './civic'
import { boulevardBlocks, buildCrossings } from './crossings'
import { buildFurniture } from './furniture'
import { clock } from './people'
import { buildPark } from './park'
import { buildPits, expresswayPath } from './pits'
import { random } from './random'
import { sampleAt } from './paint'
import { buildSkyline, middleOf, SANDS_TOWERS, SKYPARK, SURVEYED } from './skyline'
import { buildStands } from './stands'
import { buildStreets } from './streets'
import { clearanceOf, disposeAll, offsetPoint } from './trackside'
import { buildWater, SHORE, type Water } from './water'

/**
 * The shoreline of the bay. Coarse beside the circuit; the far side, from the hotel round to
 * the financial district, is from OpenStreetMap contributors (ODbL). `RIVER` carries on
 * from the end of it.
 */
const BAY: readonly LonLat[] = [
  [103.85474, 1.29015],
  [103.85564, 1.29029],
  [103.85659, 1.28952],
  [103.85735, 1.28932],
  [103.86055, 1.28919],
  [103.861, 1.28863],
  [103.8636, 1.28827],
  [103.86477, 1.28876],
  [103.86567, 1.28669],
  [103.86519, 1.28504],
  [103.86305, 1.28565],
  [103.8626, 1.28586],
  [103.86109, 1.28627],
  [103.8595, 1.28681],
  [103.859, 1.28666],
  [103.85871, 1.28622],
  [103.85873, 1.28582],
  [103.85893, 1.28539],
  [103.85882, 1.28481],
  [103.85823, 1.28426],
  [103.85808, 1.28363],
  [103.85766, 1.28301],
  [103.85704, 1.28239],
  [103.85669, 1.28203],
  [103.85633, 1.28105],
  [103.85577, 1.28022],
  [103.85462, 1.28096],
  [103.8549, 1.28139],
  [103.85457, 1.28219],
  [103.85389, 1.28205],
  [103.85386, 1.28342],
  [103.85395, 1.28414],
  [103.85367, 1.28462],
  [103.85395, 1.28496],
  [103.85438, 1.28597],
]

/** Open water, with the city all round it: where its reflections are taken from. */
const BAY_MIDDLE: LonLat = [103.8562, 1.2852]

/** The Kallang Basin, east of the start straight, behind the grandstand. */
const BASIN: readonly LonLat[] = [
  [103.86505, 1.2887],
  [103.86488, 1.2905],
  [103.8647, 1.292],
  [103.86445, 1.2936],
  [103.86432, 1.2945],
  [103.8641, 1.2954],
  [103.8655, 1.2966],
  [103.8722, 1.2966],
  [103.8722, 1.2872],
  [103.8657, 1.2882],
]

export const LANDMARKS = {
  flyer: [103.8631, 1.2893],
  artScience: [103.8593, 1.2862],
} as const

export interface City {
  objects: THREE.Object3D[]
  /** True where nothing should be planted: water, buildings and grandstands. */
  isTaken: (x: number, z: number) => boolean
  /** Fill the stands near here with solid people, and move everybody. */
  update: (x: number, z: number, seconds: number) => void
  /** Light the first so many columns of the start lights. */
  startLights: (columns: number) => void
  /** Put the city in the water. Once, before the car is in the scene. */
  reflect: Water['reflect']
  dispose: () => void
}

/** Bake a colour, and a little shape, into a part that will be merged unlit. */
function lit(source: THREE.BufferGeometry, hex: number, strength = 1): THREE.BufferGeometry {
  const part = source.index ? source.toNonIndexed() : source
  part.deleteAttribute('uv')
  part.computeVertexNormals()
  const normal = part.getAttribute('normal')
  const colour = new THREE.Color(hex)
  const colours = new Float32Array(normal.count * 3)
  for (let i = 0; i < normal.count; i++) {
    // Uplighting: brightest where the surface faces down and to one side.
    const shade = 0.6 + 0.25 * normal.getX(i) - 0.15 * normal.getY(i)
    colours[i * 3] = colour.r * strength * shade
    colours[i * 3 + 1] = colour.g * strength * shade
    colours[i * 3 + 2] = colour.b * strength * shade
  }
  part.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return part
}

/** Tint a lit part from one colour at the ground to another at `top` metres. */
function climbing(
  part: THREE.BufferGeometry,
  foot: readonly number[],
  head: readonly number[],
  top: number,
): THREE.BufferGeometry {
  const [position, colour] = [part.getAttribute('position'), part.getAttribute('color')]
  for (let i = 0; i < colour.count; i++) {
    const t = Math.min(1, Math.max(0, position.getY(i) / top))
    const [r, g, b] = foot.map((from, k) => from + (head[k]! - from) * t)
    colour.setXYZ(i, colour.getX(i) * r!, colour.getY(i) * g!, colour.getZ(i) * b!)
  }
  return part
}

function buildLandmarks(): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []

  // --- The deck across the roofs of Marina Bay Sands: a boat, keel down ---------
  const hull = new THREE.ExtrudeGeometry(
    new THREE.Shape(SKYPARK.map(([x, z]) => new THREE.Vector2(x, -z))),
    { depth: 4, bevelThickness: 5, bevelSize: 5, bevelOffset: -5, bevelSegments: 2, steps: 1 },
  )
    .rotateX(-Math.PI / 2)
    .translate(0, 198, 0)
  parts.push(lit(hull, 0xd9ccff, 0.8))
  // The line of light along its edge, which is what is seen of it from the road.
  const edge = new THREE.ExtrudeGeometry(
    new THREE.Shape(SKYPARK.map(([x, z]) => new THREE.Vector2(x, -z))),
    { depth: 0.9, bevelEnabled: false },
  )
    .rotateX(-Math.PI / 2)
    .translate(0, 202.4, 0)
  parts.push(lit(edge, 0xf3ecff, 2.2))

  // --- Singapore Flyer -------------------------------------------------------
  const flyer = marinaBayPlace(LANDMARKS.flyer)
  const wheel: THREE.BufferGeometry[] = [
    lit(new THREE.TorusGeometry(75, 1.1, 6, 72), 0x4fc3ff, 2.8),
    lit(new THREE.TorusGeometry(71, 0.5, 4, 72), 0xc56bff, 2.4),
    lit(new THREE.CylinderGeometry(3, 3, 9, 12).rotateX(Math.PI / 2), 0xffffff, 0.8),
  ]
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2
    const x = Math.cos(angle)
    const y = Math.sin(angle)
    wheel.push(lit(new THREE.SphereGeometry(2.6, 6, 5).translate(x * 79, y * 79, 0), 0xfff2d0, 1.2))
    wheel.push(
      lit(
        new THREE.BoxGeometry(71, 0.22, 0.22).translate(35.5, 0, 0).rotateZ(angle),
        0x5a7fb0,
        0.7,
      ),
    )
  }
  for (const [side, foot] of [
    [-1, -28],
    [-1, 28],
    [1, -28],
    [1, 28],
  ] as const) {
    const leg = new THREE.CylinderGeometry(1.3, 1.3, 90, 8)
    leg.rotateZ(Math.atan2(foot, 85)).translate(-foot / 2, -42, side * 7)
    wheel.push(lit(leg, 0xcfd6df, 0.6))
  }
  for (const part of wheel) parts.push(part.rotateY(0.9).translate(flyer.x, 85, flyer.z))

  // --- ArtScience Museum: ten fingers opening from one palm --------------------
  // Washed in colour from the pond round it, and tallest on the side facing the city.
  const lotus = marinaBayPlace(LANDMARKS.artScience)
  for (let i = 0; i < 10; i++) {
    const height = 30 + 26 * Math.abs(Math.cos((i / 20) * Math.PI))
    const petal = new THREE.SphereGeometry(1, 12, 10)
      .scale(8.5, height / 2, 4.5)
      .translate(0, height / 2, 0)
      .rotateX(0.62)
      .translate(0, 3, 8)
      .rotateY((i / 10) * Math.PI * 2 - 1.2)
      .translate(lotus.x, 0, lotus.z)
    parts.push(climbing(lit(petal, 0xffffff, 0.9), [0.85, 0.35, 1], [0.35, 0.42, 0.75], 40))
  }

  const mesh = new THREE.Mesh(
    mergeGeometries(parts),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  )
  mesh.name = 'landmarks'
  mesh.frustumCulled = false
  return mesh
}

function insidePolygon(
  polygon: readonly { x: number; z: number }[],
  x: number,
  z: number,
): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!
    const b = polygon[j]!
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

/** Is this in the bay, the river or the basin? */
export function waterTest(): (x: number, z: number) => boolean {
  const [bay, basin] = shorelines()
  return (x, z) => insidePolygon(bay, x, z) || insidePolygon(basin, x, z)
}

const shorelines = () =>
  [
    [...BAY.map((at) => marinaBayPlace(at)), ...RIVER],
    BASIN.map((at) => marinaBayPlace(at)),
  ] as const

export function buildCity(track: TrackData): City {
  const clearance = clearanceOf(track)
  const [bay, basin] = shorelines()
  const isWater = waterTest()

  const dice = random(0x5196)
  const blocks: Block[] = [...boulevardBlocks(track), ...CIVIC_BLOCKS]
  const towers = [...SURVEYED, ...SANDS_TOWERS]
  const standing = towers.map(({ plan }) => middleOf(plan))
  // Kept clear of invented buildings: the landmarks' own ground, and the Padang.
  const reserved = [
    ...SANDS_TOWERS.map(({ plan }) => ({ ...middleOf(plan), radius: 60 })),
    { ...marinaBayPlace(LANDMARKS.flyer), radius: 95 },
    { ...marinaBayPlace(LANDMARKS.artScience), radius: 60 },
    ...CIVIC_GROUND,
    // Sector two is park, river and monuments on both sides, all of them known.
    ...Array.from({ length: 44 }, (_, i) => 1720 + i * 40).flatMap((at) =>
      [-46, 46].map((lateral) => {
        const [x, z] = offsetPoint(sampleAt(track, at), lateral)
        return { x, z, radius: 46 }
      }),
    ),
    ...expresswayPath().map(({ x, z }) => ({ x, z, radius: 24 })),
    // The pit building.
    ...[-180, -140, -100, -60, -20, 20, 60, 100, 140].map((at) => {
      const s = sampleAt(track, at)
      const [x, z] = offsetPoint(s, -36)
      return { x, z, radius: 32 }
    }),
    // Park and promenade: nothing taller than a tree between the road and the water,
    // or round the first corners.
    // Republic Boulevard has nothing on it but trees and the expressway, and the hotels
    // on the left of Raffles Boulevard stand well back.
    ...Array.from({ length: 16 }, (_, i) => 480 + i * 30).flatMap((at) =>
      [-48, 48].map((lateral) => {
        const [x, z] = offsetPoint(sampleAt(track, at), lateral)
        return { x, z, radius: 46 }
      }),
    ),
    ...Array.from({ length: 13 }, (_, i) => 930 + i * 30).map((at) => {
      const [x, z] = offsetPoint(sampleAt(track, at), -44)
      return { x, z, radius: 42 }
    }),
    ...[-330, -270, -210, -150, -90, -30, 30, 90, 150, 210, 270, 330, 390, 450].map((at) => {
      const s = sampleAt(track, at)
      const [x, z] = offsetPoint(s, 45)
      return { x, z, radius: 62 }
    }),
  ]
  const tryBlock = (block: Block): void => {
    const reach = Math.hypot(block.width, block.depth) / 2
    if (clearance(block.x, block.z) < reach + 4) return
    if (reserved.some((r) => Math.hypot(r.x - block.x, r.z - block.z) < r.radius + reach * 0.6))
      return
    for (const [ox, oz] of [
      [0, 0],
      [reach, 0],
      [-reach, 0],
      [0, reach],
      [0, -reach],
    ] as const) {
      if (isWater(block.x + ox, block.z + oz)) return
    }
    for (const tower of standing) {
      const gap = Math.hypot(tower.x - block.x, tower.z - block.z)
      if (gap < reach * 0.8 + tower.reach * 0.85) return
    }
    for (const other of blocks) {
      const gap = Math.hypot(other.x - block.x, other.z - block.z)
      if (gap < reach * 0.75 + Math.hypot(other.width, other.depth) * 0.375) return
    }
    blocks.push(block)
  }

  // Street frontage first, so the canyon is built before the filler behind it.
  for (let i = 0; i < track.samples.length; i += 16) {
    const sample = track.samples[i]!
    for (const side of [-1, 1]) {
      const width = 22 + dice() * 18
      const depth = 24 + dice() * 26
      const wall = side < 0 ? sample.wallLeft : sample.wallRight
      const [x, z] = offsetPoint(
        sample,
        side * (sample.width + wall + 20 + dice() * 10 + width / 2),
      )
      const height = 14 + dice() ** 2 * 44
      tryBlock({ x, z, width, depth, height, heading: sample.heading })
    }
  }

  // Then what fills the ground between the real towers. Everything tall inside the survey is
  // in it, so what is invented there stays low; past its edges the city has to go on.
  const centre = marinaBayPlace([103.8578, 1.2895])
  for (let i = 0; i < 900; i++) {
    const angle = dice() * Math.PI * 2
    const radius = 1750 * Math.sqrt(dice())
    const x = centre.x + Math.cos(angle) * radius
    const z = centre.z + Math.sin(angle) * radius
    const surveyed = x > -2350 && x < 250 && z > -1700 && z < 1200
    const height = 12 + dice() ** 2 * (surveyed ? 42 : 95)
    const width = 24 + dice() * 26
    tryBlock({
      x,
      z,
      width,
      depth: 24 + dice() * 26,
      height,
      heading: Math.floor(dice() * 4) * 0.4,
    })
  }

  const landmarks = buildLandmarks()
  const middle = marinaBayPlace(BAY_MIDDLE)

  // Lamps along the water, but not where the circuit has it: up close they have no posts.
  const promenade = bay.slice(0, BAY.length - 1).flatMap((a, i) => {
    const b = bay[i + 1]!
    const count = Math.floor(Math.hypot(b.x - a.x, b.z - a.z) / 13)
    return Array.from({ length: count }, (_, k) => ({
      x: a.x + ((b.x - a.x) * k) / count,
      z: a.z + ((b.z - a.z) * k) / count,
    })).filter(({ x, z }) => clearance(x, z) > 90)
  })

  const seenFromWater = [
    ...towers.map(({ top }, i) => ({ ...standing[i]!, top })),
    { ...marinaBayPlace(LANDMARKS.artScience), reach: 30, top: 50 },
  ]
  const water = buildWater([bay, basin], middle, clock, (bearing) => {
    // The tower that stands highest that way, seen from the middle of the water.
    let [highest, distance] = [0.06, SHORE]
    seenFromWater.forEach(({ x, z, reach, top }) => {
      const [dx, dz] = [x - middle.x, z - middle.z]
      const away = Math.hypot(dx, dz)
      const turn = Math.atan2(dx, dz) - bearing
      const off = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))
      // Wider than it is, so the gaps between the hotel's towers do not count as gaps.
      if (off > (reach + 25) / away || top / away < highest) return
      highest = top / away
      distance = away
    })
    return distance
  })

  const stands = buildStands(track, clearance)
  const isTaken = (x: number, z: number): boolean =>
    isWater(x, z) ||
    inCivic(x, z) ||
    standing.some((tower) => Math.hypot(tower.x - x, tower.z - z) < tower.reach + 3) ||
    stands.middles.some((seat) => Math.hypot(seat.x - x, seat.z - z) < 11) ||
    blocks.some((b) => {
      const [dx, dz] = [x - b.x, z - b.z]
      const across = dx * Math.cos(b.heading) - dz * Math.sin(b.heading)
      const along = dx * Math.sin(b.heading) + dz * Math.cos(b.heading)
      return Math.abs(across) < b.width / 2 + 4 && Math.abs(along) < b.depth / 2 + 4
    })

  const pits = buildPits(track, clearance)
  const objects = [
    ...buildBlocks(blocks.flatMap(massing), clearance),
    ...buildSkyline(towers, middle),
    ...buildStreets(clock, promenade, (x, z) => clearance(x, z) < 26 || isTaken(x, z)),
    landmarks,
    water.mesh,
    ...stands.objects,
    ...pits.objects,
    ...buildCrossings(track),
    ...buildFurniture(track),
    ...buildCivic(clearance),
    ...buildBridges(track),
    ...buildPark(track, isTaken),
  ]
  return {
    objects,
    isTaken,
    update(x, z, seconds) {
      clock.value = seconds
      stands.update(x, z)
    },
    startLights: pits.lights.show,
    reflect: water.reflect,
    dispose() {
      disposeAll(objects)
      water.dispose()
    },
  }
}
