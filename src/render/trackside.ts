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
import { MARINA_BAY_GARAGES } from '../track/circuits/marinaBay'
import { barrierLateral, outerLateral } from '../track/layout'
import type { TrackData, TrackSample } from '../track/spline'
import { paintTexture } from './canvas'
import { LAMP_REACH, LAMP_SPACING, MAST_SPACING } from './lampLight'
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
  chunk: 56,
  /** Metres one repeat of the board texture covers. */
  boards: 24,
} as const

/** A point `lateral` metres to the right of the centreline at this sample. */
export const offsetPoint = (sample: TrackSample, lateral: number): [number, number] => [
  sample.x + Math.cos(sample.heading) * lateral,
  sample.z - Math.sin(sample.heading) * lateral,
]

const wallAt = (sample: TrackSample, side: number): number => side * outerLateral(sample, side)

/** Metres from the line, negative before it. */
const fromLine = (track: TrackData, sample: TrackSample): number =>
  sample.distance > track.length / 2 ? sample.distance - track.length : sample.distance

/** Where the garages stand there is no wall: they are the wall. */
const beforeGarages = (track: TrackData, sample: TrackSample, side: number): boolean => {
  const at = fromLine(track, sample)
  return side < 0 && at >= MARINA_BAY_GARAGES[0] && at <= MARINA_BAY_GARAGES[1]
}

/**
 * How far a point is outside the walls of the nearest piece of track, m.
 *
 * The circuit doubles back on itself, so something placed clear of the road it
 * was measured from can be standing in the middle of another part of the lap.
 */
export function clearanceOf(track: TrackData): (x: number, z: number) => number {
  const { samples } = track
  // Per side: past the pits the circuit is three times as wide on the left.
  const reach = samples.map((s) => [outerLateral(s, -1), outerLateral(s, 1)] as const)
  return (x, z) => {
    let best = Infinity
    for (let i = 0; i < samples.length; i += 3) {
      const s = samples[i]!
      const dx = x - s.x
      const dz = z - s.z
      const right = dx * Math.cos(s.heading) - dz * Math.sin(s.heading)
      const gap = Math.hypot(dx, dz) - reach[i]![right < 0 ? 0 : 1]
      if (gap < best) best = gap
    }
    return best
  }
}

/**
 * Concrete barriers wrapped in vinyl, end to end.
 *
 * Two rows in one texture: the blue that runs round the start and the first corners,
 * and the darker mix for the rest of the lap. What keeps either from being a flat
 * strip of colour is the lip of concrete above and below, the joint every four
 * metres, and the rubber left at wheel height.
 *
 * Original wording only: no real sponsor's name or mark belongs in this repo.
 */
const boardTexture = (): THREE.CanvasTexture | null => {
  const width = 4096
  const row = 192
  const dice = random(0x77a1)
  const texture = paintTexture(width, row * 2, (g) => {
    const vinyl = (
      top: number,
      x: number,
      wide: number,
      text: string,
      back: string,
      ink: string,
    ): void => {
      g.fillStyle = back
      g.fillRect(x, top + 10, wide, row - 26)
      g.fillStyle = ink
      g.font = '800 108px "Arial Narrow", Arial, sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, x + wide / 2 - 20, top + 95)
      const half = g.measureText(text).width / 2
      const mark = x + wide / 2 + half + 14
      g.fillStyle = '#e8b416'
      g.beginPath()
      g.moveTo(mark, top + 130)
      g.lineTo(mark + 24, top + 52)
      g.lineTo(mark + 50, top + 52)
      g.lineTo(mark + 26, top + 130)
      g.fill()
    }
    g.fillStyle = '#8d8b84'
    g.fillRect(0, 0, width, row * 2)
    const bay = width / 4
    for (let i = 0; i < 4; i++) {
      vinyl(0, i * bay, bay, i % 2 ? 'MARINA BAY' : 'SLIPSTREAM', '#123a9c', '#f3f2ee')
    }
    vinyl(row, 0, bay, 'NIGHT RACE', '#14161b', '#f0eee8')
    vinyl(row, bay, bay, 'SLIPSTREAM', '#14161b', '#f0eee8')
    vinyl(row, bay * 2, bay, 'SINGAPORE', '#a8161c', '#f0eee8')
    vinyl(row, bay * 3, bay, 'MARINA BAY', '#0f2f80', '#f0eee8')
    for (const top of [0, row]) {
      for (let x = 0; x < width; x += width / (WALL.boards / 4)) {
        g.fillStyle = 'rgba(5,6,10,0.55)'
        g.fillRect(x, top, 4, row)
      }
      for (let i = 0; i < 260; i++) {
        g.fillStyle = `rgba(10,10,12,${0.03 + dice() * 0.12})`
        g.fillRect(dice() * width, top + 105 + dice() * 62, 40 + dice() * 260, 1 + dice() * 5)
      }
      const foot = g.createLinearGradient(0, top + row - 40, 0, top + row)
      foot.addColorStop(0, 'rgba(14,13,12,0)')
      foot.addColorStop(1, 'rgba(14,13,12,0.6)')
      g.fillStyle = foot
      g.fillRect(0, top + row - 40, width, 40)
    }
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** Four metres of debris fence: cables and mesh, mostly holes. The posts are solid. */
const fenceTexture = (): THREE.CanvasTexture | null => {
  const texture = paintTexture(512, 384, (g) => {
    g.clearRect(0, 0, 512, 384)
    g.strokeStyle = 'rgba(176,180,184,0.55)'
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
  const boards = boardTexture()
  const wallMaterial = new THREE.MeshStandardMaterial({
    map: boards,
    // The strings light both walls alike. The key light comes from one side only.
    emissive: 0x6a6660,
    emissiveMap: boards,
    roughness: 0.6,
    envMapIntensity: 0.5,
    side: THREE.DoubleSide,
  })
  const fenceMaterial = new THREE.MeshBasicMaterial({
    map: fenceTexture(),
    color: 0x7d8286,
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

      // Blue round the start and the first corners, the darker mix elsewhere.
      const at = fromLine(track, here)
      const blue = (at > -420 && at < 640) || Math.floor(here.distance / 420) % 3 === 0
      const v = (up: number): number => (blue ? 0.503 : 0.003) + up * 0.494

      const run = (side: number, faceA: number, faceB: number, behind: boolean): void => {
        const a = offsetPoint(here, faceA)
        const b = offsetPoint(next, faceB)
        const outA = offsetPoint(here, faceA + side * WALL.thickness)
        const outB = offsetPoint(next, faceB + side * WALL.thickness)
        // Lettering runs with the lap on the left wall and against it on the
        // right, because that is left-to-right for someone facing each of them.
        const u = (d: number): number => (side < 0 ? d : -d) / WALL.boards
        const h = WALL.height
        // Inner face, then the cap on the clean concrete lip of the texture.
        wall.quad(
          side,
          [a, 0, u(d0), v(0)],
          [b, 0, u(d1), v(0)],
          [a, h, u(d0), v(1)],
          [b, h, u(d1), v(1)],
        )
        wall.quad(
          side,
          [a, h, 0.2, 0.985],
          [b, h, 0.2, 0.985],
          [outA, h, 0.2, 0.985],
          [outB, h, 0.2, 0.985],
        )
        if (behind) {
          wall.quad(
            -side,
            [outA, 0, -u(d0), v(0)],
            [outB, 0, -u(d1), v(0)],
            [outA, h, -u(d0), v(1)],
            [outB, h, -u(d1), v(1)],
          )
        }
        const f = (d: number): number => d / WALL.posts
        const top = WALL.fence
        // The lean that throws a wheel back at the circuit.
        const over = side * (WALL.thickness - WALL.lean)
        const inA = offsetPoint(here, faceA + over)
        const inB = offsetPoint(next, faceB + over)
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

      for (const side of [-1, 1]) {
        if (beforeGarages(track, here, side)) continue
        run(side, wallAt(here, side), wallAt(next, side), false)
      }
      if (here.pit?.walled && next.pit?.walled) {
        run(
          -1,
          -barrierLateral(here.width, here.wallLeft),
          -barrierLateral(next.width, next.wallLeft),
          true,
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
  const upright = WALL.fence - 0.75
  const crank = (from: [number, number], to: [number, number]): THREE.BufferGeometry => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
    return new THREE.CylinderGeometry(0.055, 0.055, Math.hypot(dx, dy) + 0.04, 3, 1, true)
      .rotateZ(-Math.atan2(dx, dy))
      .translate((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0)
  }
  const post = mergeGeometries([
    // Three sides and no ends: there are 2,400 of these.
    new THREE.CylinderGeometry(0.06, 0.06, upright, 3, 1, true).translate(0, 0.3 + upright / 2, 0),
    // Bent over in two goes, so the top is a curve and not an elbow.
    crank([0, WALL.fence - 0.45], [-0.16, WALL.fence + 0.05]),
    crank([-0.16, WALL.fence + 0.05], [-WALL.lean, WALL.fence + WALL.lean]),
  ])
  const matrices: THREE.Matrix4[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const one = new THREE.Vector3(1, 1, 1)
  const stand = (sample: TrackSample, side: number, face: number): void => {
    const [x, z] = offsetPoint(sample, face + side * (WALL.thickness + 0.04))
    const turn = new THREE.Quaternion().setFromAxisAngle(
      up,
      sample.heading + (side > 0 ? 0 : Math.PI),
    )
    matrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), turn, one))
  }
  for (let i = 0; i < samples.length; i += step) {
    const sample = samples[i]!
    for (const side of [-1, 1]) {
      if (!beforeGarages(track, sample, side)) stand(sample, side, wallAt(sample, side))
    }
    if (sample.pit?.walled) stand(sample, -1, -barrierLateral(sample.width, sample.wallLeft))
  }
  const mesh = new THREE.InstancedMesh(
    post,
    new THREE.MeshStandardMaterial({ color: 0xb4b9bc, roughness: 0.55, metalness: 0.25 }),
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
      if (beforeGarages(track, here, side)) continue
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
 * The lamps: strings of them on a cable over the edge of the road, held up by a mast
 * every so often.
 *
 * The string is the look of the race. From the car it is a dotted line that draws the
 * next corner before the road does, and its beat overhead is what speed is counted by.
 * One runs on the right for the whole lap; the pits have a second, over the pit wall.
 */
function buildLamps(
  track: TrackData,
  clearance: (x: number, z: number) => number,
): THREE.Object3D[] {
  const masts: THREE.Matrix4[] = []
  const strung: THREE.Matrix4[] = []
  const heads: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const one = new THREE.Vector3(1, 1, 1)
  const height = 10.5
  const reach = 1.1 + LAMP_REACH
  const every = Math.round(MAST_SPACING / LAMP_SPACING)

  const hang = (i: number, side: number, face: number): void => {
    const sample =
      track.samples[Math.round((i * LAMP_SPACING) / track.spacing) % track.samples.length]!
    const turn = new THREE.Quaternion().setFromAxisAngle(
      up,
      sample.heading + (side > 0 ? 0 : Math.PI),
    )
    const place = (lateral: number): THREE.Matrix4 => {
      const [x, z] = offsetPoint(sample, lateral)
      return new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), turn, one)
    }
    const lamp = place(face - side * LAMP_REACH)
    strung.push(lamp)
    heads.push(lamp.elements[12]!, height - 0.3, lamp.elements[14]!)
    if (i % every === 0) masts.push(place(face + side * 1.1))
  }

  const count = Math.round(track.length / LAMP_SPACING)
  for (let i = 0; i < count; i++) {
    const sample =
      track.samples[Math.round((i * LAMP_SPACING) / track.spacing) % track.samples.length]!
    // Whichever side is free. Where the circuit runs beside itself neither may be.
    for (const side of [1, -1]) {
      const [x, z] = offsetPoint(sample, wallAt(sample, side) + side * 1.1)
      const uneven = Math.abs(outerLateral(sample, -1) - outerLateral(sample, 1))
      if (clearance(x, z) < -uneven - 0.5) continue
      hang(i, side, wallAt(sample, side))
      break
    }
    if (sample.pit?.walled) hang(i, -1, -barrierLateral(sample.width, sample.wallLeft) - 0.6)
  }

  const structure = new THREE.InstancedMesh(
    mergeGeometries([
      new THREE.CylinderGeometry(0.09, 0.17, height + 0.6, 8, 1, true).translate(
        0,
        height / 2 + 0.3,
        0,
      ),
      new THREE.BoxGeometry(reach, 0.1, 0.1).translate(-reach / 2, height, 0),
    ]),
    new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.5, metalness: 0.5 }),
    masts.length,
  )
  const string = new THREE.InstancedMesh(
    mergeGeometries([
      new THREE.CylinderGeometry(0.03, 0.03, LAMP_SPACING + 0.3, 3, 1, true)
        .rotateX(Math.PI / 2)
        .translate(0, height, 0),
      new THREE.BoxGeometry(0.55, 0.2, 0.85).translate(0, height - 0.12, 0),
    ]),
    new THREE.MeshStandardMaterial({ color: 0x4b5054, roughness: 0.6 }),
    strung.length,
  )
  // Brighter than white on purpose: past 1.0 is what the bloom picks up.
  const glow = new THREE.MeshBasicMaterial({
    color: 0xfff3e0,
    fog: false,
    side: THREE.DoubleSide,
  })
  glow.color.multiplyScalar(9)
  // Hangs a little below its housing, so it is seen along the road as well as from
  // underneath.
  const lights = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.46, 0.1, 0.74).translate(0, height - 0.27, 0),
    glow,
    strung.length,
  )
  masts.forEach((matrix, i) => structure.setMatrixAt(i, matrix))
  strung.forEach((matrix, i) => {
    string.setMatrixAt(i, matrix)
    lights.setMatrixAt(i, matrix)
  })
  structure.name = 'lampMasts'
  string.name = 'lampString'
  lights.name = 'lamps'
  for (const mesh of [structure, string, lights]) mesh.frustumCulled = false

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
      size: 2.6,
      transparent: true,
      opacity: 0.45,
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
      '#include <logdepthbuf_vertex>\n gl_PointSize = min(gl_PointSize, 60.0);',
    )
  }
  halos.name = 'lampHalos'
  halos.frustumCulled = false
  return [structure, string, lights, halos]
}

/** A spray of leaves, several to a card. */
const leafTexture = (): THREE.CanvasTexture | null =>
  paintTexture(512, 512, (g) => {
    const dice = random(0x1eaf)
    g.clearRect(0, 0, 512, 512)
    g.scale(2, 2)
    for (let i = 0; i < 1500; i++) {
      // Denser in the middle, so the edge of a card is a ragged one.
      const angle = dice() * Math.PI * 2
      const out = 112 * dice() ** 0.6
      g.save()
      g.translate(128 + Math.cos(angle) * out, 128 + Math.sin(angle) * out)
      g.rotate(dice() * Math.PI * 2)
      const tone = 0.5 + dice() * 0.7
      g.fillStyle = `rgb(${74 * tone},${104 * tone},${46 * tone})`
      g.beginPath()
      g.ellipse(0, 0, 5, 2.1, 0, 0, Math.PI * 2)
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
  for (let i = 0; i < 46; i++) {
    const angle = i * 2.39996
    const out = Math.sqrt((i + 0.5) / 46)
    const lump = 0.35 * Math.sin(angle * 3) + 0.5 * (dice() - 0.5)
    at.set(
      Math.cos(angle) * out * 4.3,
      7.1 - 1.7 * out * out + lump - (i % 3 === 0 ? 0.8 : 0),
      Math.sin(angle) * out * 4.3,
    )
    const size = 2.5 + dice() * 1.2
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
      // Two deep, so the gaps between the near ones are filled by the far ones.
      for (const row of [5, 15]) {
        if (dice() > (row > 5 ? 0.2 : 0.48)) continue
        const [x, z] = offsetPoint(sample, wallAt(sample, side) + side * (row + dice() * 8))
        if (clearance(x, z) < 3.5 || !allowed(x, z)) continue
        places.push({ x, z, scale: 0.8 + dice() * 0.7 })
      }
    }
  }

  const trunks = new THREE.InstancedMesh(
    branches(),
    new THREE.MeshStandardMaterial({ color: 0x4a3d31, roughness: 0.95 }),
    places.length,
  )
  const leaves = new THREE.MeshStandardMaterial({
    map: leafTexture(),
    vertexColors: true,
    // Thinned by the smoothing samples, not cut at a threshold, so a crown has a
    // ragged edge at any distance.
    alphaToCoverage: true,
    alphaTest: 0.12,
    roughness: 0.8,
    envMapIntensity: 0.3,
    side: THREE.DoubleSide,
  })
  // Lit by the crown's normals, whichever side of a card is showing. Three.js turns
  // the normal round on the back of one, which left half of every crown black.
  leaves.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\n normal = normalize(vNormal);',
    )
  }
  const canopies = new THREE.InstancedMesh(foliage(), leaves, places.length)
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
