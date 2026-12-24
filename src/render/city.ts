/**
 * Singapore, around the circuit.
 *
 * Landmarks stand at their real coordinates and roughly their real sizes, so the
 * view across the bay from the Esplanade or down from the Flyer is the right one.
 * They are shapes, not models. The ordinary buildings between them are invented:
 * boxes with lit windows, lining the streets the circuit runs down and thinning
 * out into a skyline.
 *
 * All buildings are one instanced mesh; all landmarks are one merged mesh with
 * their lighting baked into vertex colours.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { marinaBayPlace } from '../track/circuits/marinaBay'
import type { LonLat } from '../track/survey'
import type { TrackData } from '../track/spline'
import { paintTexture } from './canvas'
import { clearanceOf, disposeAll, offsetPoint, random } from './trackside'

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

interface Block {
  x: number
  z: number
  width: number
  depth: number
  height: number
  heading: number
}

export interface City {
  objects: THREE.Object3D[]
  /** True where nothing should be planted: water, buildings and grandstands. */
  isTaken: (x: number, z: number) => boolean
  dispose: () => void
}

/** Lit office windows, 32 by 32, as data so it exists in Node as well. */
function windowTexture(): THREE.DataTexture {
  const windows = 32
  const pixels = 4
  const size = windows * pixels
  const data = new Uint8Array(size * size * 4)
  const dice = random(0x51a9)
  for (let row = 0; row < windows; row++) {
    // Whole floors are often lit or dark together.
    const floor = dice()
    for (let column = 0; column < windows; column++) {
      const lit = dice() < 0.16 + floor * 0.38
      const strength = lit ? 0.35 + dice() * 0.65 : 0.035
      const warm = dice() < 0.65
      const colour = warm ? [255, 206, 140] : [196, 220, 255]
      for (let y = 0; y < pixels; y++) {
        for (let x = 0; x < pixels; x++) {
          const glass = x > 0 && y > 0 ? strength : 0.02
          const at = ((row * pixels + y) * size + column * pixels + x) * 4
          for (let c = 0; c < 3; c++) data[at + c] = Math.round(colour[c]! * glass)
          data[at + 3] = 255
        }
      }
    }
  }
  const texture = new THREE.DataTexture(data, size, size)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

/** Metres across which the window texture repeats: 32 bays of 2.4m. */
const WINDOW_TILE = 77

function buildBlocks(blocks: Block[]): THREE.InstancedMesh {
  const material = new THREE.MeshStandardMaterial({
    color: 0x2a2d33,
    roughness: 0.6,
    metalness: 0.1,
    emissive: 0xffffff,
    emissiveIntensity: 0.85,
    emissiveMap: windowTexture(),
  })
  // One unit box is stretched into every building, which would stretch the
  // windows too. Scaling the coordinates by the instance undoes it. Roofs get a
  // single dark texel.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      /* glsl */ `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 blockSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        float across = abs(normal.x) > 0.5 ? blockSize.z : blockSize.x;
        float shift = floor(fract(instanceMatrix[3].x * 0.137) * 32.0) / 32.0;
        vEmissiveMapUv = abs(normal.y) > 0.5
          ? vec2(0.0)
          : vec2(uv.x * across, uv.y * blockSize.y) / ${WINDOW_TILE.toFixed(1)} + shift;
      #endif
      `,
    )
  }

  const mesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    material,
    blocks.length,
  )
  const up = new THREE.Vector3(0, 1, 0)
  blocks.forEach((block, i) => {
    mesh.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(block.x, 0, block.z),
        new THREE.Quaternion().setFromAxisAngle(up, block.heading),
        new THREE.Vector3(block.width, block.height, block.depth),
      ),
    )
  })
  mesh.name = 'buildings'
  mesh.frustumCulled = false
  return mesh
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
    blocks.push({ ...tower, width: 26, depth: 62, height: 192, heading: along })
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
  parts.push(
    lit(new THREE.BoxGeometry(60, 24, 130).translate(gallery.x, 12, gallery.z), 0xd8c29a, 0.5),
  )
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
  parts.push(
    lit(new THREE.BoxGeometry(62, 36, 78).translate(fullerton.x, 18, fullerton.z), 0xf0c98a, 0.62),
  )

  const mesh = new THREE.Mesh(
    mergeGeometries(parts),
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  )
  mesh.name = 'landmarks'
  mesh.frustumCulled = false
  return mesh
}

/** Raked seats full of people, in 12m lengths. */
function buildStands(
  track: TrackData,
  clearance: (x: number, z: number) => number,
): THREE.InstancedMesh[] {
  const lengthOfOne = 12
  const depth = 10
  const rise = 7.5
  const spans: [from: number, to: number, side: number][] = [
    [4790, 230, 1],
    [2170, 2430, -1],
    [4350, 4530, 1],
    [1710, 1840, 1],
    [3540, 3680, 1],
  ]
  const matrices: THREE.Matrix4[] = []
  const up = new THREE.Vector3(0, 1, 0)
  for (const [from, to, side] of spans) {
    const span = (to - from + track.length) % track.length
    for (let d = 0; d < span; d += lengthOfOne) {
      const index = Math.round((((from + d) % track.length) / track.length) * track.samples.length)
      const sample = track.samples[index % track.samples.length]!
      const lateral = sample.width + (side < 0 ? sample.wallLeft : sample.wallRight) + 3
      const [backX, backZ] = offsetPoint(sample, side * (lateral + depth))
      if (clearance(backX, backZ) < depth) continue
      const [x, z] = offsetPoint(sample, side * lateral)
      const turn = new THREE.Quaternion().setFromAxisAngle(
        up,
        sample.heading + (side < 0 ? Math.PI : 0),
      )
      matrices.push(
        new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), turn, new THREE.Vector3(1, 1, 1)),
      )
    }
  }

  const slope = Math.hypot(depth, rise)
  const seats = new THREE.PlaneGeometry(lengthOfOne, slope)
    .rotateX(-Math.PI / 2)
    .rotateY(-Math.PI / 2)
    .rotateZ(Math.atan2(rise, depth))
    .translate(depth / 2, 1.8 + rise / 2, 0)
  const crowd = paintTexture(256, 256, (g) => {
    const dice = random(0xc0de)
    g.fillStyle = '#17181c'
    g.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 12) {
      for (let x = 0; x < 256; x += 7) {
        if (dice() < 0.12) continue
        // A Ferrari crowd, mostly.
        const red = dice() < 0.4
        const level = 0.4 + dice() * 0.6
        g.fillStyle = red
          ? `rgb(${190 * level},${24 * level},${30 * level})`
          : `rgb(${170 * level},${165 * level},${175 * level})`
        g.fillRect(x, y + 4, 5, 7)
        g.fillStyle = `rgb(${176 * level},${130 * level},${104 * level})`
        g.fillRect(x + 1, y, 3, 4)
      }
    }
  })
  const seating = new THREE.InstancedMesh(
    seats,
    new THREE.MeshStandardMaterial({ map: crowd, roughness: 1, side: THREE.DoubleSide }),
    matrices.length,
  )
  const frame = new THREE.InstancedMesh(
    mergeGeometries([
      new THREE.BoxGeometry(0.3, 1.8, lengthOfOne).translate(0, 0.9, 0),
      new THREE.BoxGeometry(0.3, rise + 6, 0.3).translate(depth, (rise + 6) / 2, 0),
      new THREE.BoxGeometry(depth + 2, 0.25, lengthOfOne).translate(depth / 2, rise + 6, 0),
    ]),
    new THREE.MeshStandardMaterial({ color: 0x6c7076, roughness: 0.7, metalness: 0.3 }),
    matrices.length,
  )
  matrices.forEach((matrix, i) => {
    seating.setMatrixAt(i, matrix)
    frame.setMatrixAt(i, matrix)
  })
  seating.name = 'crowd'
  frame.name = 'stands'
  for (const mesh of [seating, frame]) mesh.frustumCulled = false
  return [seating, frame]
}

/** The truss over the start line. */
function buildGantry(track: TrackData): THREE.Mesh {
  const start = track.samples[0]!
  const half = start.width + Math.max(start.wallLeft, start.wallRight) + 0.8
  const parts = [
    new THREE.BoxGeometry(half * 2, 1.1, 0.5).translate(0, 7, 0),
    new THREE.BoxGeometry(0.5, 7.5, 0.5).translate(-half, 3.75, 0),
    new THREE.BoxGeometry(0.5, 7.5, 0.5).translate(half, 3.75, 0),
  ].map((part) => lit(part, 0x9aa0a8, 0.35))
  for (let i = 0; i < 5; i++) {
    parts.push(
      lit(new THREE.BoxGeometry(0.5, 0.5, 0.1).translate((i - 2) * 1.1, 6.9, -0.3), 0xff1a10, 2.4),
    )
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(
      parts.map((part) => part.rotateY(start.heading).translate(start.x, 0, start.z)),
    ),
    new THREE.MeshBasicMaterial({ vertexColors: true }),
  )
  mesh.name = 'startGantry'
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
  const isWater = (x: number, z: number): boolean => insidePolygon(bay, x, z)

  const dice = random(0x5196)
  const blocks: Block[] = []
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

  // The pit building, down the inside of the main straight.
  for (let d = -110; d <= 170; d += 28) {
    const index = Math.round(((d + track.length) % track.length) / track.spacing)
    const sample = track.samples[index % track.samples.length]!
    const [x, z] = offsetPoint(sample, -(sample.width + sample.wallLeft + 24))
    if (clearance(x, z) < 12) continue
    blocks.push({ x, z, width: 18, depth: 28, height: 15, heading: sample.heading })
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

  const shape = new THREE.Shape(bay.map(({ x, z }) => new THREE.Vector2(x, -z)))
  const water = new THREE.Mesh(
    new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x070c14, roughness: 0.16, metalness: 0.2 }),
  )
  water.position.y = -0.1
  water.name = 'bay'

  const stands = buildStands(track, clearance)
  const seats: THREE.Vector3[] = []
  const matrix = new THREE.Matrix4()
  for (let i = 0; i < stands[0]!.count; i++) {
    stands[0]!.getMatrixAt(i, matrix)
    seats.push(new THREE.Vector3(5, 0, 0).applyMatrix4(matrix))
  }
  const isTaken = (x: number, z: number): boolean =>
    isWater(x, z) ||
    seats.some((seat) => Math.hypot(seat.x - x, seat.z - z) < 11) ||
    blocks.some((b) => Math.hypot(b.x - x, b.z - z) < Math.hypot(b.width, b.depth) / 2 + 3)

  const objects = [
    buildBlocks(blocks),
    landmarks,
    water,
    ...stands,
    buildGantry(track),
    buildBridge(track),
  ]
  return { objects, isTaken, dispose: () => disposeAll(objects) }
}
