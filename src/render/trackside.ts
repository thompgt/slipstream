/**
 * Everything beside a street circuit that follows the road.
 *
 * Perceived speed comes almost entirely from things sweeping past the edges of
 * vision, and on a street circuit those things are concrete, wire and lamps, all
 * close. Everything here is measured from the track samples, the same table the
 * physics reads, so the wall you see is the wall you hit.
 *
 * What does not follow the road (the skyline, the bay, landmarks at their real
 * positions) is in `city.ts`.
 *
 * Walls and fences are ribbons cut into pieces along the lap so those behind the
 * camera are culled. Lamps, trees and braking boards are instanced or merged, one
 * draw call each.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { barrierLateral } from '../track/layout'
import type { TrackData, TrackSample } from '../track/spline'
import { paintTexture } from './canvas'
import { LAMP_SPACING } from './trackMesh'

const WALL = {
  height: 1.05,
  thickness: 0.35,
  /** Top of the debris fence, m. */
  fence: 3.9,
  /** Samples per segment. Two is 4m, or 15cm of sag in the tightest hairpin. */
  stride: 2,
  /** Segments per culled piece. */
  chunk: 40,
  /** Metres one repeat of the board texture covers. */
  boards: 72,
} as const

/** Deterministic: scenery is a property of the circuit, not of the page load. */
export function random(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }
}

/** A point `lateral` metres to the right of the centreline at this sample. */
export const offsetPoint = (sample: TrackSample, lateral: number): [number, number] => [
  sample.x + Math.cos(sample.heading) * lateral,
  sample.z - Math.sin(sample.heading) * lateral,
]

const wallAt = (sample: TrackSample, side: number): number =>
  side * barrierLateral(sample.width, side < 0 ? sample.wallLeft : sample.wallRight)

/**
 * How far a point is outside the walls of the nearest piece of track, m.
 *
 * The circuit doubles back on itself, so something placed clear of the road it
 * was measured from can be standing in the middle of another part of the lap.
 */
export function clearanceOf(track: TrackData): (x: number, z: number) => number {
  const { samples } = track
  return (x, z) => {
    let best = Infinity
    for (let i = 0; i < samples.length; i += 3) {
      const s = samples[i]!
      const gap = Math.hypot(s.x - x, s.z - z) - s.width - Math.max(s.wallLeft, s.wallRight)
      if (gap < best) best = gap
    }
    return best
  }
}

/** Original wording only: no real sponsor's name or mark belongs in this repo. */
const BOARDS: { text: string; back: string; ink: string }[] = [
  { text: 'SLIPSTREAM', back: '#8d1420', ink: '#f2efe9' },
  { text: '', back: '#8b8d8f', ink: '#000' },
  { text: 'MARINA BAY', back: '#10233f', ink: '#e9eef5' },
  { text: 'NIGHT RACE', back: '#e4e2dc', ink: '#15171b' },
  { text: '', back: '#8b8d8f', ink: '#000' },
  { text: 'SINGAPORE', back: '#b3131f', ink: '#ffffff' },
  { text: '4.927 KM', back: '#16181c', ink: '#d8b45a' },
  { text: '', back: '#8b8d8f', ink: '#000' },
]

const boardTexture = (): THREE.CanvasTexture | null => {
  const texture = paintTexture(4096, 64, (g) => {
    const width = 4096 / BOARDS.length
    BOARDS.forEach((board, i) => {
      g.fillStyle = board.back
      g.fillRect(i * width, 0, width, 64)
      g.fillStyle = 'rgba(0,0,0,0.35)'
      g.fillRect(i * width, 0, 3, 64)
      g.fillRect(i * width, 57, width, 7)
      g.fillStyle = board.ink
      g.font = 'italic 700 44px Arial, sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(board.text, (i + 0.5) * width, 31)
    })
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** One 4m bay of debris fence: posts, cables and mesh, mostly holes. */
const fenceTexture = (): THREE.CanvasTexture | null => {
  const texture = paintTexture(256, 192, (g) => {
    g.clearRect(0, 0, 256, 192)
    g.strokeStyle = 'rgba(205,210,216,0.42)'
    g.lineWidth = 1
    for (let x = -192; x < 256; x += 8) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + 192, 192)
      g.moveTo(x + 192, 0)
      g.lineTo(x, 192)
      g.stroke()
    }
    g.fillStyle = 'rgba(190,196,203,0.8)'
    for (const y of [2, 50, 98, 146]) g.fillRect(0, y, 256, 2)
    g.fillStyle = 'rgba(150,155,162,1)'
    g.fillRect(0, 0, 6, 192)
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

function buildWalls(track: TrackData): THREE.Object3D[] {
  const { samples } = track
  const steps = Math.floor(samples.length / WALL.stride)
  const wallMaterial = new THREE.MeshStandardMaterial({
    map: boardTexture(),
    roughness: 0.75,
    side: THREE.DoubleSide,
  })
  const fenceMaterial = new THREE.MeshBasicMaterial({
    map: fenceTexture(),
    color: 0x8a8f96,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  })

  const objects: THREE.Object3D[] = []
  for (let from = 0; from < steps; from += WALL.chunk) {
    const wall = ribbon()
    const fence = ribbon()

    for (let step = from; step < Math.min(from + WALL.chunk, steps); step++) {
      const here = samples[step * WALL.stride]!
      const next = samples[((step + 1) % steps) * WALL.stride]!
      const d0 = here.distance
      const d1 = d0 + WALL.stride * track.spacing

      for (const side of [-1, 1]) {
        const a = offsetPoint(here, wallAt(here, side))
        const b = offsetPoint(next, wallAt(next, side))
        const outA = offsetPoint(here, wallAt(here, side) + side * WALL.thickness)
        const outB = offsetPoint(next, wallAt(next, side) + side * WALL.thickness)
        // Lettering runs with the lap on the left wall and against it on the
        // right, because that is left-to-right for someone facing each of them.
        const u = (d: number): number => (side < 0 ? d : -d) / WALL.boards
        const h = WALL.height
        // Inner face, then the cap on the clean concrete strip of the texture.
        wall.quad(side, [a, 0, u(d0), 0], [b, 0, u(d1), 0], [a, h, u(d0), 1], [b, h, u(d1), 1])
        wall.quad(
          side,
          [a, h, 0.2, 0.5],
          [b, h, 0.2, 0.5],
          [outA, h, 0.2, 0.5],
          [outB, h, 0.2, 0.5],
        )
        const f = (d: number): number => d / 4
        const top = WALL.fence
        fence.quad(
          side,
          [outA, h, f(d0), 0],
          [outB, h, f(d1), 0],
          [outA, top, f(d0), 1],
          [outB, top, f(d1), 1],
        )
      }
    }

    const wallMesh = new THREE.Mesh(wall.build(), wallMaterial)
    wallMesh.name = 'walls'
    wallMesh.receiveShadow = true
    const fenceMesh = new THREE.Mesh(fence.build(), fenceMaterial)
    fenceMesh.name = 'fence'
    objects.push(wallMesh, fenceMesh)
  }
  return objects
}

type Corner = [at: [number, number], y: number, u: number, v: number]

/** Collects quads whose lit side faces the road. */
function ribbon(): {
  quad: (side: number, a: Corner, b: Corner, c: Corner, d: Corner) => void
  build: () => THREE.BufferGeometry
} {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  return {
    quad(side, a, b, c, d) {
      const at = positions.length / 3
      for (const [point, y, u, v] of [a, b, c, d]) {
        positions.push(point[0], y, point[1])
        uvs.push(u, v)
      }
      if (side < 0) indices.push(at, at + 2, at + 1, at + 1, at + 2, at + 3)
      else indices.push(at, at + 1, at + 2, at + 2, at + 1, at + 3)
    },
    build() {
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      return geometry
    },
  }
}

/**
 * The lamps: a mast behind the right-hand wall, an arm over the road, and a bank
 * of lights on the end. At a regular spacing, because a regular beat overhead is
 * what the eye counts speed by.
 */
function buildLamps(
  track: TrackData,
  clearance: (x: number, z: number) => number,
): THREE.Object3D[] {
  const matrices: THREE.Matrix4[] = []
  const heads: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const height = 10.5
  const reach = 4.2

  const count = Math.floor(track.length / LAMP_SPACING)
  for (let i = 0; i < count; i++) {
    const sample = track.samples[Math.round((i * LAMP_SPACING) / track.spacing)]!
    // Whichever side is free. Where the circuit runs beside itself neither may be.
    for (const side of [1, -1]) {
      const [x, z] = offsetPoint(sample, wallAt(sample, side) + side * 1.1)
      if (clearance(x, z) < -Math.abs(sample.wallLeft - sample.wallRight) - 0.5) continue
      const turn = new THREE.Quaternion().setFromAxisAngle(
        up,
        sample.heading + (side > 0 ? 0 : Math.PI),
      )
      matrices.push(
        new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), turn, new THREE.Vector3(1, 1, 1)),
      )
      const [hx, hz] = offsetPoint(sample, wallAt(sample, side) + side * (1.1 - reach))
      heads.push(hx, height - 0.35, hz)
      break
    }
  }

  const mast = new THREE.BoxGeometry(0.28, height, 0.28).translate(0, height / 2, 0)
  const arm = new THREE.BoxGeometry(reach, 0.22, 0.22).translate(-reach / 2, height, 0)
  const frame = new THREE.BoxGeometry(0.9, 0.16, 2.6).translate(-reach, height - 0.02, 0)
  const lamp = new THREE.BoxGeometry(0.7, 0.06, 2.3).translate(-reach, height - 0.14, 0)

  const structure = new THREE.InstancedMesh(
    mergeGeometries([mast, arm, frame]),
    new THREE.MeshStandardMaterial({ color: 0x6f747b, roughness: 0.5, metalness: 0.7 }),
    matrices.length,
  )
  // Brighter than white on purpose: past 1.0 is what the bloom picks up.
  const glow = new THREE.MeshBasicMaterial({ color: 0xfff3e0, fog: false })
  glow.color.multiplyScalar(9)
  const lights = new THREE.InstancedMesh(lamp, glow, matrices.length)
  matrices.forEach((matrix, i) => {
    structure.setMatrixAt(i, matrix)
    lights.setMatrixAt(i, matrix)
  })
  structure.name = 'lampMasts'
  lights.name = 'lamps'
  for (const mesh of [structure, lights]) mesh.frustumCulled = false

  const flare = paintTexture(64, 64, (g) => {
    const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    fade.addColorStop(0, 'rgba(255,246,230,0.9)')
    fade.addColorStop(0.25, 'rgba(255,240,215,0.22)')
    fade.addColorStop(1, 'rgba(255,235,200,0)')
    g.fillStyle = fade
    g.fillRect(0, 0, 64, 64)
  })
  const halos = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(heads, 3)),
    new THREE.PointsMaterial({
      map: flare,
      size: 7,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  )
  halos.name = 'lampHalos'
  halos.frustumCulled = false
  return [structure, lights, halos]
}

/** Rain trees along the parks, lit from below by the street. */
function buildTrees(
  track: TrackData,
  clearance: (x: number, z: number) => number,
  allowed: (x: number, z: number) => boolean,
): THREE.InstancedMesh[] {
  const dice = random(0xb17e)
  const places: { x: number; z: number; scale: number }[] = []
  for (let i = 0; i < track.samples.length; i += 7) {
    const sample = track.samples[i]!
    for (const side of [-1, 1]) {
      if (dice() > 0.62) continue
      const [x, z] = offsetPoint(sample, wallAt(sample, side) + side * (5 + dice() * 9))
      if (clearance(x, z) < 3.5 || !allowed(x, z)) continue
      places.push({ x, z, scale: 0.8 + dice() * 0.7 })
    }
  }

  const trunk = new THREE.CylinderGeometry(0.18, 0.3, 4.6, 6, 1, true).translate(0, 2.3, 0)
  // A rain tree is an umbrella: wide, flat, and held well up.
  // Lumpy, or it reads as a stone on a stick.
  const canopy = new THREE.IcosahedronGeometry(3.1, 2)
  const leaves = canopy.getAttribute('position')
  for (let i = 0; i < leaves.count; i++) {
    const [x, y, z] = [leaves.getX(i), leaves.getY(i), leaves.getZ(i)]
    const lump =
      1 + 0.16 * Math.sin(x * 2.3 + z * 1.1) * Math.cos(z * 2.7 - y) + 0.1 * Math.sin(y * 4 + x * 3)
    leaves.setXYZ(i, x * lump * 1.35, y * lump * (y < 0 ? 0.3 : 0.7) + 6, z * lump * 1.35)
  }
  const trunks = new THREE.InstancedMesh(
    trunk,
    new THREE.MeshStandardMaterial({ color: 0x3a3029, roughness: 0.95 }),
    places.length,
  )
  const canopies = new THREE.InstancedMesh(
    canopy,
    new THREE.MeshStandardMaterial({
      color: 0x26381c,
      emissive: 0x060a03,
      roughness: 0.95,
      flatShading: true,
    }),
    places.length,
  )
  const up = new THREE.Vector3(0, 1, 0)
  places.forEach((tree, i) => {
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(tree.x, 0, tree.z),
      new THREE.Quaternion().setFromAxisAngle(up, dice() * Math.PI * 2),
      new THREE.Vector3().setScalar(tree.scale),
    )
    trunks.setMatrixAt(i, matrix)
    canopies.setMatrixAt(i, matrix)
  })
  trunks.name = 'treeTrunks'
  canopies.name = 'treeCanopies'
  for (const mesh of [trunks, canopies]) mesh.frustumCulled = false
  return [trunks, canopies]
}

/** Where the car has to be slowed from speed, m from the line. */
const BRAKING_POINTS = [262, 1640, 2466, 2882, 3448, 4204]

/** 150, 100 and 50 boards: the only reference a driver has for a braking point. */
function buildBrakingBoards(track: TrackData): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []
  const at = (distance: number): TrackSample =>
    track.samples[
      Math.round(((distance + track.length) % track.length) / track.spacing) % track.samples.length
    ]!
  for (const corner of BRAKING_POINTS) {
    ;[150, 100, 50].forEach((metres, slot) => {
      const sample = at(corner - metres)
      for (const side of [-1, 1]) {
        const [x, z] = offsetPoint(sample, wallAt(sample, side) + side * 0.2)
        // Built facing -z. The scene is mirrored once at its root, so u is laid
        // out backwards here to read forwards there.
        const board = new THREE.PlaneGeometry(1.1, 0.9).rotateY(Math.PI)
        const uv = board.getAttribute('uv')
        for (let i = 0; i < uv.count; i++) uv.setX(i, (slot + 1 - uv.getX(i)) / 3)
        board.rotateY(sample.heading).translate(x, 1.75, z)
        parts.push(board)
      }
    })
  }
  const map = paintTexture(384, 104, (g) => {
    ;['150', '100', '50'].forEach((text, i) => {
      g.fillStyle = '#f4f2ec'
      g.fillRect(i * 128, 0, 128, 104)
      g.fillStyle = '#111317'
      g.font = '700 62px Arial, sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, i * 128 + 64, 55)
    })
  })
  const mesh = new THREE.Mesh(
    mergeGeometries(parts),
    new THREE.MeshStandardMaterial({ map, roughness: 0.6, side: THREE.DoubleSide }),
  )
  mesh.name = 'brakingBoards'
  return mesh
}

export interface Trackside {
  /** Add each of these to the scene. */
  objects: THREE.Object3D[]
  dispose: () => void
}

/**
 * @param allowed Whether a tree may stand here: false over water and buildings.
 */
export function buildTrackside(
  track: TrackData,
  allowed: (x: number, z: number) => boolean = () => true,
): Trackside {
  const clearance = clearanceOf(track)
  const objects = [
    ...buildWalls(track),
    ...buildLamps(track, clearance),
    ...buildTrees(track, clearance, allowed),
    buildBrakingBoards(track),
  ]
  return { objects, dispose: () => disposeAll(objects) }
}

/** Free the geometry, materials and textures of everything under these objects. */
export function disposeAll(objects: THREE.Object3D[]): void {
  for (const object of objects) {
    object.traverse((child) => {
      if (!(child instanceof THREE.Mesh || child instanceof THREE.Points)) return
      child.geometry.dispose()
      const materials = Array.isArray(child.material) ? child.material : [child.material]
      for (const material of materials as (THREE.Material & { map?: THREE.Texture | null })[]) {
        material.map?.dispose()
        material.dispose()
      }
    })
  }
}
