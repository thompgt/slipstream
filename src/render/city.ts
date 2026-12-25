/**
 * Singapore, around the circuit.
 *
 * Landmarks stand at their real coordinates and roughly their real sizes, so the
 * view across the bay from the Esplanade or down from the Flyer is the right one.
 * They are shapes, not models. The ordinary buildings between them are invented:
 * podiums, towers and setbacks, lining the streets the circuit runs down and thinning
 * out into a skyline.
 *
 * All buildings are one instanced mesh, drawn by `facade.ts`; all landmarks are one merged mesh with
 * their lighting baked into vertex colours.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { marinaBayPlace } from '../track/circuits/marinaBay'
import type { LonLat } from '../track/survey'
import type { TrackData } from '../track/spline'
import { buildBlocks, FACADE, massing, type Block } from './facade'
import { boulevardBlocks, buildCrossings } from './crossings'
import { buildFurniture } from './furniture'
import { clock } from './people'
import { buildPits, expresswayPath } from './pits'
import { random } from './random'
import { sampleAt } from './paint'
import { buildStands } from './stands'
import { clearanceOf, disposeAll, offsetPoint } from './trackside'

/** The shoreline of the bay, traced coarsely. */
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
  [103.86468, 1.28139],
  [103.86037, 1.27977],
  [103.85731, 1.28076],
  [103.85551, 1.28363],
  [103.85438, 1.28597],
  [103.85425, 1.28669],
  [103.85468, 1.28903],
]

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
  /** The three hotel towers, south to north. */
  sands: [
    [103.86015, 1.28175],
    [103.86055, 1.28268],
    [103.86095, 1.28361],
  ],
  flyer: [103.8631, 1.2893],
  artScience: [103.8593, 1.2862],
  esplanade: [
    [103.8553, 1.29055],
    [103.8562, 1.29035],
  ],
  fullerton: [103.853, 1.2857],
  gallery: [103.8515, 1.2904],
  stamford: [103.8533, 1.29345],
  /** Middle of the financial district, where the tall towers are. */
  downtown: [103.851, 1.2835],
  /** The Padang: a cricket field, and the one open space on the lap. */
  padang: [103.8527, 1.2901],
} as const

export interface City {
  objects: THREE.Object3D[]
  /** True where nothing should be planted: water, buildings and grandstands. */
  isTaken: (x: number, z: number) => boolean
  /** Fill the stands near here with solid people, and move everybody. */
  update: (x: number, z: number, seconds: number) => void
  /** Light the first so many columns of the start lights. */
  startLights: (columns: number) => void
  dispose: () => void
}

/** Bake a colour, and a little shape, into a part that will be merged unlit. */
function lit(
  source: THREE.BufferGeometry,
  hex: number,
  strength = 1,
  /** 0..1, how much each triangle's brightness varies: panels catching the light. */
  facets = 0,
): THREE.BufferGeometry {
  const dice = random(0xface)
  const part = source.index ? source.toNonIndexed() : source
  part.deleteAttribute('uv')
  part.computeVertexNormals()
  const normal = part.getAttribute('normal')
  const colour = new THREE.Color(hex)
  const colours = new Float32Array(normal.count * 3)
  let panel = 1
  for (let i = 0; i < normal.count; i++) {
    // Uplighting: brightest where the surface faces down and to one side.
    if (i % 3 === 0) panel = 1 - facets * dice()
    const shade = panel * (0.6 + 0.25 * normal.getX(i) - 0.15 * normal.getY(i))
    colours[i * 3] = colour.r * strength * shade
    colours[i * 3 + 1] = colour.g * strength * shade
    colours[i * 3 + 2] = colour.b * strength * shade
  }
  part.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return part
}

function buildLandmarks(blocks: Block[]): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []

  // --- Marina Bay Sands: three towers and the deck across their roofs ---------
  const towers = LANDMARKS.sands.map((at) => marinaBayPlace(at))
  const south = towers[0]!
  const north = towers[2]!
  const along = Math.atan2(north.x - south.x, north.z - south.z)
  for (const tower of towers) {
    blocks.push({
      ...tower,
      width: 26,
      depth: 62,
      height: 192,
      heading: along,
      facade: FACADE.hotel,
    })
  }
  const deck = new THREE.CylinderGeometry(1, 0.72, 9, 32)
    .scale(20, 1, 172)
    .rotateY(along)
    .translate((south.x + north.x) / 2, 198, (south.z + north.z) / 2)
  parts.push(lit(deck, 0xd9c9ff, 0.75))

  // --- Singapore Flyer -------------------------------------------------------
  const flyer = marinaBayPlace(LANDMARKS.flyer)
  const wheel: THREE.BufferGeometry[] = [
    lit(new THREE.TorusGeometry(75, 1.1, 6, 72), 0x4fc3ff, 1.6),
    lit(new THREE.TorusGeometry(71, 0.5, 4, 72), 0xc56bff, 1.4),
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
  const lotus = marinaBayPlace(LANDMARKS.artScience)
  for (let i = 0; i < 10; i++) {
    const height = 34 + 18 * Math.abs(Math.cos((i / 10) * Math.PI))
    const petal = new THREE.SphereGeometry(1, 10, 8)
      .scale(8.5, height / 2, 5)
      .translate(0, height / 2, 0)
      .rotateX(0.62)
      .translate(0, 3, 8)
      .rotateY((i / 10) * Math.PI * 2)
      .translate(lotus.x, 0, lotus.z)
    parts.push(lit(petal, 0xf0f2f6, 0.75))
  }

  // --- Esplanade: two spiked shells --------------------------------------------
  for (const at of LANDMARKS.esplanade) {
    const { x, z } = marinaBayPlace(at)
    const shell = new THREE.IcosahedronGeometry(1, 9).scale(33, 25, 26).translate(x, 2, z)
    parts.push(lit(shell, 0xd9b98a, 0.55, 0.85))
  }

  // --- National Gallery and its dome -------------------------------------------
  const gallery = marinaBayPlace(LANDMARKS.gallery)
  blocks.push({ ...gallery, width: 60, depth: 130, height: 24, heading: 0, facade: FACADE.flats })
  parts.push(
    lit(
      new THREE.SphereGeometry(13, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(1, 1.25, 1)
        .translate(gallery.x, 27, gallery.z - 25),
      0x79c0a8,
      0.6,
    ),
  )

  // --- Fullerton Hotel: warm, square and solid ---------------------------------
  const fullerton = marinaBayPlace(LANDMARKS.fullerton)
  blocks.push({ ...fullerton, width: 62, depth: 78, height: 36, heading: 0, facade: FACADE.flats })

  const mesh = new THREE.Mesh(
    mergeGeometries(parts),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  )
  mesh.name = 'landmarks'
  mesh.frustumCulled = false
  return mesh
}

/** Anderson Bridge: three white steel arches the road runs between. */
function buildBridge(track: TrackData): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []
  const at = (d: number): (typeof track.samples)[number] =>
    track.samples[Math.round(d / track.spacing)]!
  for (const side of [-1, 1]) {
    const points: THREE.Vector3[] = []
    for (let i = 0; i <= 10; i++) {
      const sample = at(2765 + i * 9)
      const wall = side < 0 ? sample.wallLeft : sample.wallRight
      const [x, z] = offsetPoint(sample, side * (sample.width + wall + 0.9))
      const height = 0.4 + 7.4 * Math.sin((i / 10) * Math.PI)
      points.push(new THREE.Vector3(x, height, z))
      if (i > 0 && i < 10) {
        parts.push(new THREE.BoxGeometry(0.25, height, 0.25).translate(x, height / 2, z))
      }
    }
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 30, 0.42, 6))
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(parts.map((part) => lit(part, 0xe9edf2, 0.8))),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  )
  mesh.name = 'andersonBridge'
  return mesh
}

function insidePolygon(polygon: { x: number; z: number }[], x: number, z: number): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!
    const b = polygon[j]!
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside
  }
  return inside
}

export function buildCity(track: TrackData): City {
  const clearance = clearanceOf(track)
  const bay = BAY.map((at) => marinaBayPlace(at))
  const basin = BASIN.map((at) => marinaBayPlace(at))
  const isWater = (x: number, z: number): boolean =>
    insidePolygon(bay, x, z) || insidePolygon(basin, x, z)

  const dice = random(0x5196)
  const blocks: Block[] = boulevardBlocks(track)
  const downtown = marinaBayPlace(LANDMARKS.downtown)
  // Kept clear of invented buildings: the landmarks' own ground, and the Padang.
  const reserved = [
    ...LANDMARKS.sands.map((at) => ({ ...marinaBayPlace(at), radius: 70 })),
    { ...marinaBayPlace(LANDMARKS.flyer), radius: 95 },
    { ...marinaBayPlace(LANDMARKS.artScience), radius: 60 },
    ...LANDMARKS.esplanade.map((at) => ({ ...marinaBayPlace(at), radius: 65 })),
    { ...marinaBayPlace(LANDMARKS.fullerton), radius: 75 },
    { ...marinaBayPlace(LANDMARKS.gallery), radius: 95 },
    { ...marinaBayPlace(LANDMARKS.padang), radius: 100 },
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
      const near = Math.max(0, 1 - Math.hypot(x - downtown.x, z - downtown.z) / 750)
      const height = 16 + dice() ** 2 * 80 + near * 110 * dice()
      tryBlock({ x, z, width, depth, height, heading: sample.heading })
    }
  }

  // Then the skyline.
  const centre = marinaBayPlace([103.8578, 1.2895])
  for (let i = 0; i < 900; i++) {
    const angle = dice() * Math.PI * 2
    const radius = 1750 * Math.sqrt(dice())
    const x = centre.x + Math.cos(angle) * radius
    const z = centre.z + Math.sin(angle) * radius
    const near = Math.max(0, 1 - Math.hypot(x - downtown.x, z - downtown.z) / 480)
    const height = 18 + dice() ** 2 * 95 + near * (90 + 150 * dice())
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

  const stamford = marinaBayPlace(LANDMARKS.stamford)
  blocks.push({ ...stamford, width: 44, depth: 44, height: 226, heading: 0.4 })
  const landmarks = buildLandmarks(blocks)

  const shapes = [bay, basin].map(
    (shore) => new THREE.Shape(shore.map(({ x, z }) => new THREE.Vector2(x, -z))),
  )
  const water = new THREE.Mesh(
    new THREE.ShapeGeometry(shapes).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x070c14, roughness: 0.16, metalness: 0.2 }),
  )
  water.position.y = -0.1
  water.name = 'bay'

  const stands = buildStands(track, clearance)
  const isTaken = (x: number, z: number): boolean =>
    isWater(x, z) ||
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
    landmarks,
    water,
    ...stands.objects,
    ...pits.objects,
    ...buildCrossings(track),
    ...buildFurniture(track),
    buildBridge(track),
  ]
  return {
    objects,
    isTaken,
    update(x, z, seconds) {
      clock.value = seconds
      stands.update(x, z)
    },
    startLights: pits.lights.show,
    dispose: () => disposeAll(objects),
  }
}
