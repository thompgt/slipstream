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
import { LAMP_REACH, LAMP_SPACING } from './lampLight'
import { random } from './random'

const WALL = {
  height: 1.05,
  thickness: 0.35,
  /** Top of the upright part of the debris fence, m. Above it leans in. */
  fence: 3.5,
  /** How far the top leans over the wall, and how much higher it goes, m. */
  lean: 0.55,
  /** Metres between fence posts. */
  posts: 4,
  /** Samples per segment. Two is 4m, or 15cm of sag in the tightest hairpin. */
  stride: 2,
  /** Segments per culled piece. */
  chunk: 40,
  /** Metres one repeat of the board texture covers. */
  boards: 48,
} as const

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
const BOARDS: { text: string; back: string; ink: string; stripe?: string }[] = [
  { text: 'SLIPSTREAM', back: '#7d0f19', ink: '#dedbd4', stripe: '#c9a14a' },
  { text: '', back: '', ink: '' },
  { text: 'MARINA BAY', back: '#0e1f38', ink: '#d5dbe3', stripe: '#3f7fb5' },
  { text: 'NIGHT RACE', back: '#c9c7c0', ink: '#17191d', stripe: '#7d0f19' },
  { text: '', back: '', ink: '' },
  { text: 'SINGAPORE', back: '#8f141c', ink: '#e4e2dc' },
  { text: '4.927 KM', back: '#131518', ink: '#b8974a', stripe: '#b8974a' },
  { text: '', back: '', ink: '' },
]

/**
 * Concrete barriers with vinyl wrapped round some of them.
 *
 * What makes a wall concrete and not card is everything that is wrong with it:
 * the joint every four metres, runs of dirt down from the top, and a band of black
 * at wheel height where cars have been along it.
 */
const boardTexture = (): THREE.CanvasTexture | null => {
  const width = 4096
  const height = 128
  const dice = random(0x77a1)
  const texture = paintTexture(width, height, (g) => {
    const bay = width / BOARDS.length
    g.fillStyle = '#77756f'
    g.fillRect(0, 0, width, height)
    for (let i = 0; i < 5200; i++) {
      const tone = dice() < 0.5 ? '40,38,35' : '168,164,156'
      g.fillStyle = `rgba(${tone},${0.03 + dice() * 0.12})`
      g.fillRect(dice() * width, dice() * height, 1 + dice() * 9, 1 + dice() * 5)
    }
    BOARDS.forEach((board, i) => {
      if (!board.text) return
      // Short of the edges: concrete shows above and below the vinyl.
      g.fillStyle = board.back
      g.fillRect(i * bay + 3, 13, bay - 6, 94)
      if (board.stripe) {
        g.fillStyle = board.stripe
        g.fillRect(i * bay + 3, 98, bay - 6, 4)
      }
      g.fillStyle = board.ink
      g.font = '800 62px "Arial Narrow", Arial, sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(board.text, (i + 0.5) * bay, 59)
    })
    // Joints between castings.
    for (let x = 0; x < width; x += width / (WALL.boards / 4)) {
      g.fillStyle = 'rgba(8,8,8,0.75)'
      g.fillRect(x, 0, 3, height)
      g.fillStyle = 'rgba(255,255,255,0.12)'
      g.fillRect(x + 3, 0, 2, height)
    }
    // Dirt running down from the cap.
    for (let i = 0; i < 420; i++) {
      const long = 20 + dice() * 90
      const run = g.createLinearGradient(0, 0, 0, long)
      run.addColorStop(0, `rgba(22,20,18,${0.1 + dice() * 0.25})`)
      run.addColorStop(1, 'rgba(22,20,18,0)')
      g.fillStyle = run
      g.fillRect(dice() * width, 0, 1 + dice() * 7, long)
    }
    // Rubber and paint left at wheel height.
    for (let i = 0; i < 150; i++) {
      g.fillStyle = `rgba(12,12,12,${0.06 + dice() * 0.22})`
      g.fillRect(dice() * width, 62 + dice() * 42, 30 + dice() * 240, 1 + dice() * 5)
    }
    const foot = g.createLinearGradient(0, height - 34, 0, height)
    foot.addColorStop(0, 'rgba(14,13,12,0)')
    foot.addColorStop(1, 'rgba(14,13,12,0.7)')
    g.fillStyle = foot
    g.fillRect(0, height - 34, width, 34)
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** Four metres of debris fence: cables and mesh, mostly holes. The posts are solid. */
const fenceTexture = (): THREE.CanvasTexture | null => {
  const texture = paintTexture(512, 384, (g) => {
    g.clearRect(0, 0, 512, 384)
    g.strokeStyle = 'rgba(150,152,155,0.5)'
    g.lineWidth = 1.1
    for (let x = -384; x < 512; x += 12.8) {
      g.beginPath()
      g.moveTo(x, 0)
      g.lineTo(x + 384, 384)
      g.moveTo(x + 384, 0)
      g.lineTo(x, 384)
      g.stroke()
    }
    g.fillStyle = 'rgba(165,167,170,0.9)'
    for (const y of [2, 78, 154, 230, 306]) g.fillRect(0, y, 512, 2.5)
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

function buildWalls(track: TrackData): THREE.Object3D[] {
  const { samples } = track
  const steps = Math.floor(samples.length / WALL.stride)
  const wallMaterial = new THREE.MeshStandardMaterial({
    map: boardTexture(),
    roughness: 0.82,
    envMapIntensity: 0.5,
    side: THREE.DoubleSide,
  })
  const fenceMaterial = new THREE.MeshBasicMaterial({
    map: fenceTexture(),
    color: 0x55585c,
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
        const f = (d: number): number => d / WALL.posts
        const top = WALL.fence
        // The lean that throws a wheel back at the circuit.
        const over = side * (WALL.thickness - WALL.lean)
        const inA = offsetPoint(here, wallAt(here, side) + over)
        const inB = offsetPoint(next, wallAt(next, side) + over)
        const peak = top + WALL.lean
        fence.quad(
          side,
          [outA, h, f(d0), 0],
          [outB, h, f(d1), 0],
          [outA, top, f(d0), 0.8],
          [outB, top, f(d1), 0.8],
        )
        fence.quad(
          side,
          [outA, top, f(d0), 0.8],
          [outB, top, f(d1), 0.8],
          [inA, peak, f(d0), 1],
          [inB, peak, f(d1), 1],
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
  objects.push(buildPosts(track), buildPavement(track))
  return objects
}

/** Fence posts: an upright on the back of the wall, cranked over at the top. */
function buildPosts(track: TrackData): THREE.InstancedMesh {
  const { samples } = track
  const step = Math.round(WALL.posts / track.spacing)
  const upright = WALL.fence - 0.3
  const lean = Math.hypot(WALL.lean, WALL.lean)
  const post = mergeGeometries([
    // Three sides and no ends: there are 2,400 of these.
    new THREE.CylinderGeometry(0.05, 0.05, upright, 3, 1, true).translate(0, 0.3 + upright / 2, 0),
    new THREE.CylinderGeometry(0.04, 0.05, lean, 3, 1, true)
      .translate(0, lean / 2, 0)
      .rotateZ(Math.PI / 4)
      .translate(0, WALL.fence, 0),
  ])
  const matrices: THREE.Matrix4[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const one = new THREE.Vector3(1, 1, 1)
  for (let i = 0; i < samples.length; i += step) {
    const sample = samples[i]!
    for (const side of [-1, 1]) {
      const [x, z] = offsetPoint(sample, wallAt(sample, side) + side * (WALL.thickness + 0.04))
      const turn = new THREE.Quaternion().setFromAxisAngle(
        up,
        sample.heading + (side > 0 ? 0 : Math.PI),
      )
      matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), turn, one))
    }
  }
  const mesh = new THREE.InstancedMesh(
    post,
    new THREE.MeshStandardMaterial({ color: 0x5d6064, roughness: 0.5, metalness: 0.7 }),
    matrices.length,
  )
  matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix))
  mesh.name = 'fencePosts'
  mesh.frustumCulled = false
  return mesh
}

/**
 * The pavement behind the wall. A circuit that stops dead at its barriers looks
 * like a slot car set; the street carries on.
 */
function buildPavement(track: TrackData): THREE.Mesh {
  const { samples } = track
  const strip = ribbon()
  const reach = 9
  const steps = Math.floor(samples.length / WALL.stride)
  for (let step = 0; step < steps; step++) {
    const here = samples[step * WALL.stride]!
    const next = samples[((step + 1) % steps) * WALL.stride]!
    const d0 = here.distance / 3
    const d1 = d0 + (WALL.stride * track.spacing) / 3
    for (const side of [-1, 1]) {
      const at = (s: TrackSample, out: number): [number, number] =>
        offsetPoint(s, wallAt(s, side) + side * (WALL.thickness + out))
      strip.quad(
        side,
        [at(here, 0), -0.11, d0, 0],
        [at(next, 0), -0.11, d1, 0],
        [at(here, reach), -0.11, d0, reach / 3],
        [at(next, reach), -0.11, d1, reach / 3],
      )
    }
  }
  const dice = random(0x9a7e)
  const map = paintTexture(256, 256, (g) => {
    g.fillStyle = '#2b2a28'
    g.fillRect(0, 0, 256, 256)
    for (let y = 0; y < 256; y += 32) {
      for (let x = 0; x < 256; x += 64) {
        const tone = 62 + dice() * 26
        g.fillStyle = `rgb(${tone + 6},${tone + 2},${tone - 4})`
        g.fillRect(x + ((y / 32) % 2) * 32 + 1, y + 1, 62, 30)
        if ((y / 32) % 2) g.fillRect(1, y + 1, 30, 30)
      }
    }
  })
  if (map) map.wrapS = map.wrapT = THREE.RepeatWrapping
  const mesh = new THREE.Mesh(
    strip.build(),
    new THREE.MeshStandardMaterial({
      map,
      color: 0x8c8c8c,
      roughness: 0.9,
      side: THREE.DoubleSide,
    }),
  )
  mesh.name = 'pavement'
  return mesh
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
  const reach = 1.1 + LAMP_REACH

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

  const mast = new THREE.CylinderGeometry(0.09, 0.17, height, 8, 1, true).translate(
    0,
    height / 2,
    0,
  )
  const arm = new THREE.BoxGeometry(reach, 0.12, 0.12).translate(-reach / 2, height, 0)
  const frame = new THREE.BoxGeometry(0.9, 0.16, 2.6).translate(-reach, height - 0.02, 0)
  // Eight separate floodlights to a bank, not one glowing slab.
  const lamp = mergeGeometries(
    [-0.24, 0.24].flatMap((x) =>
      [-0.9, -0.3, 0.3, 0.9].map((z) =>
        new THREE.PlaneGeometry(0.34, 0.42)
          .rotateX(Math.PI / 2)
          .translate(x - reach, height - 0.12, z),
      ),
    ),
  )

  const structure = new THREE.InstancedMesh(
    mergeGeometries([mast, arm, frame]),
    new THREE.MeshStandardMaterial({ color: 0x6f747b, roughness: 0.5, metalness: 0.7 }),
    matrices.length,
  )
  // Brighter than white on purpose: past 1.0 is what the bloom picks up.
  const glow = new THREE.MeshBasicMaterial({
    color: 0xfff3e0,
    fog: false,
    side: THREE.DoubleSide,
  })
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
      size: 5,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  )
  // Right under a lamp its halo would fill the screen, then vanish all at once
  // when its centre left the frame.
  halos.material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <logdepthbuf_vertex>',
      '#include <logdepthbuf_vertex>\n gl_PointSize = min(gl_PointSize, 110.0);',
    )
  }
  halos.name = 'lampHalos'
  halos.frustumCulled = false
  return [structure, lights, halos]
}

/** A spray of leaves, several to a card. */
const leafTexture = (): THREE.CanvasTexture | null =>
  paintTexture(256, 256, (g) => {
    const dice = random(0x1eaf)
    g.clearRect(0, 0, 256, 256)
    for (let i = 0; i < 520; i++) {
      // Denser in the middle, so the edge of a card is a ragged one.
      const angle = dice() * Math.PI * 2
      const out = 112 * dice() ** 0.6
      g.save()
      g.translate(128 + Math.cos(angle) * out, 128 + Math.sin(angle) * out)
      g.rotate(dice() * Math.PI * 2)
      const tone = 0.5 + dice() * 0.7
      g.fillStyle = `rgb(${74 * tone},${104 * tone},${46 * tone})`
      g.beginPath()
      g.ellipse(0, 0, 8.5, 3.6, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  })

/** A trunk that forks low and spreads wide, which is what a rain tree does. */
function branches(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const limb = (from: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number): void => {
    const along = to.clone().sub(from)
    const geometry = new THREE.CylinderGeometry(
      thin,
      thick,
      along.length(),
      thick > 0.2 ? 6 : 3,
      1,
      true,
    )
    geometry.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        along.clone().normalize(),
      ),
    )
    const middle = from.clone().add(to).multiplyScalar(0.5)
    parts.push(geometry.translate(middle.x, middle.y, middle.z))
  }
  const fork = new THREE.Vector3(0.1, 2.9, 0)
  limb(new THREE.Vector3(0, 0, 0), fork, 0.32, 0.22)
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.4 * (i % 2)
    const reach = (r: number, y: number): THREE.Vector3 =>
      new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r)
    limb(fork, reach(1.5, 4.7), 0.15, 0.09)
    limb(reach(1.5, 4.7), reach(3.2, 5.9), 0.09, 0.04)
  }
  return mergeGeometries(parts)
}

/**
 * The canopy: cards of leaves laid over an umbrella.
 *
 * Their normals point out of the umbrella and not out of the cards, so the crown is
 * lit as one soft shape instead of as sixty flat ones.
 */
function foliage(): THREE.BufferGeometry {
  const dice = random(0x7ee5)
  const parts: THREE.BufferGeometry[] = []
  const at = new THREE.Vector3()
  for (let i = 0; i < 62; i++) {
    const angle = i * 2.39996
    const out = Math.sqrt((i + 0.5) / 62)
    const lump = 0.35 * Math.sin(angle * 3) + 0.5 * (dice() - 0.5)
    at.set(
      Math.cos(angle) * out * 4.3,
      7.1 - 1.7 * out * out + lump - (i % 3 === 0 ? 0.8 : 0),
      Math.sin(angle) * out * 4.3,
    )
    const size = 2 + dice() * 1.1
    const card = new THREE.PlaneGeometry(size, size)
    card.rotateX(-Math.PI / 2 + (dice() - 0.5) * 1.9)
    card.rotateY(dice() * Math.PI * 2)
    card.rotateZ((dice() - 0.5) * 1.3)
    card.translate(at.x, at.y, at.z)
    const position = card.getAttribute('position')
    const normal = card.getAttribute('normal')
    const colours = new Float32Array(position.count * 3)
    for (let v = 0; v < position.count; v++) {
      const y = position.getY(v)
      const n = new THREE.Vector3(position.getX(v), (y - 4.4) * 1.7, position.getZ(v)).normalize()
      normal.setXYZ(v, n.x, n.y, n.z)
      // Dark inside and underneath, where leaves shade leaves.
      const light = Math.min(1, Math.max(0.22, 0.25 + (y - 5) * 0.33))
      colours.set([light, light, light], v * 3)
    }
    card.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    parts.push(card)
  }
  return mergeGeometries(parts)
}

/** Rain trees along the parks, lit from above by the street. */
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

  const trunks = new THREE.InstancedMesh(
    branches(),
    new THREE.MeshStandardMaterial({ color: 0x4a3d31, roughness: 0.95 }),
    places.length,
  )
  const canopies = new THREE.InstancedMesh(
    foliage(),
    new THREE.MeshStandardMaterial({
      map: leafTexture(),
      vertexColors: true,
      alphaTest: 0.45,
      roughness: 0.8,
      envMapIntensity: 0.3,
      side: THREE.DoubleSide,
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
