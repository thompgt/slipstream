/**
 * The circuit, extruded into something you can see.
 *
 * The track pipeline already produces an evenly-spaced table of centreline
 * samples carrying width, banking, kerbs and what lies either side. This turns
 * that table into geometry, and it is deliberately the *same* table the physics
 * queries: if the road you can see and the road you can grip ever came from two
 * sources, they would drift, and the bug reads as "the kerbs are in the wrong
 * place" long after the cause is cold.
 *
 * One material and a handful of meshes. The road is a ribbon of parallel bands,
 * run-off, kerb, white line and asphalt and back out again, and each band gets
 * its own pair of vertices per sample so its colour stays crisp instead of
 * smearing into its neighbour. The ribbon is cut into chunks along the lap so the
 * parts behind the camera can be culled.
 *
 * Bands sit at slightly different heights — kerbs proud of the asphalt, grass
 * below it — because a flat ribbon of adjacent colours reads as paint on a car
 * park. The steps are a few centimetres and are cosmetic only; the physics is
 * still 2D and knows nothing about them.
 */

import * as THREE from 'three'
import { KERB_WIDTH, outerLateral } from '../track/layout'
import type { SurfaceType, TrackData, TrackSample } from '../track/spline'
import { paintTexture } from './canvas'
import { random } from './random'
import { LAMP_REACH } from './lampLight'
import { roadMaterial, rubberLine } from './roadSurface'
import { TILE_METRES } from './surfaceTexture'

/** Painted line width, m. */
const LINE_WIDTH = 0.2
/** Samples over which a kerb rises out of the ground at each end: about 6m. */
const KERB_RAMP = 3
/** Length of one red or white kerb block, m. */
const KERB_BLOCK = 1.5

const COLOURS: Record<SurfaceType | 'line', number> = {
  asphalt: 0x474645,
  concrete: 0x5b5a57,
  kerb: 0xb03428,
  grass: 0x2c4426,
  gravel: 0x8d7f61,
  line: 0xc9c9c4,
}

/** Vertical offsets, m. Small enough to be a texture substitute, not a ramp. */
const LIFT = {
  kerb: 0.05,
  grass: -0.08,
  gravel: -0.06,
  concrete: -0.02,
}

interface Band {
  /** Lateral offsets, m, left edge then right edge. */
  from: number
  to: number
  colour: number
  lift: number
}

const runoffColour = (kind: TrackSample['runoffLeft']): number => {
  switch (kind) {
    case 'gravel':
      return COLOURS.gravel
    case 'tarmac':
      return COLOURS.concrete
    // A wall is not a surface. Until barriers exist as geometry, the strip in
    // front of one is concrete, which is what it is at a real circuit anyway.
    case 'wall':
      return COLOURS.concrete
    default:
      return COLOURS.grass
  }
}

const runoffLift = (kind: TrackSample['runoffLeft']): number =>
  kind === 'gravel' ? LIFT.gravel : kind === 'grass' ? LIFT.grass : LIFT.concrete

/**
 * The seven bands across the road at one sample, left to right.
 *
 * Always seven, even where there is no kerb — a constant stride is what lets the
 * index buffer be built by arithmetic rather than bookkeeping, and a kerb-less
 * sample simply paints its kerb band the colour of the run-off behind it.
 */
function bandsAt(sample: TrackSample, bands: Band[]): Band[] {
  const w = sample.width
  const outer = w + KERB_WIDTH

  const leftRunoff = runoffColour(sample.runoffLeft)
  const rightRunoff = runoffColour(sample.runoffRight)

  const road = COLOURS.asphalt
  const line = COLOURS.line

  bands[0] = {
    from: -Math.max(outerLateral(sample, -1) + 0.2, outer),
    to: -outer,
    colour: leftRunoff,
    lift: runoffLift(sample.runoffLeft),
  }
  bands[1] = { from: -outer, to: -w, colour: leftRunoff, lift: runoffLift(sample.runoffLeft) }
  bands[2] = { from: -w, to: -w + LINE_WIDTH, colour: line, lift: 0 }
  const inner = w - LINE_WIDTH
  bands[3] = { from: -inner, to: inner, colour: road, lift: 0 }
  bands[4] = { from: w - LINE_WIDTH, to: w, colour: line, lift: 0 }
  bands[5] = { from: w, to: outer, colour: rightRunoff, lift: runoffLift(sample.runoffRight) }
  bands[6] = {
    from: outer,
    to: Math.max(w + sample.wallRight + 0.2, outer),
    colour: rightRunoff,
    lift: runoffLift(sample.runoffRight),
  }

  return bands
}

export const BANDS = 7
export const VERTICES_PER_SAMPLE = BANDS * 2
/** Samples per culled piece of road, about 480m. */
const CHUNK = 240
export function buildTrackMesh(track: TrackData): THREE.Group {
  const samples = track.samples
  const count = samples.length

  /**
   * One more row of vertices than there are samples.
   *
   * The circuit closes, and the obvious way to close it is to index the last
   * segment back to row zero. That works for position and colour, which are
   * identical at both ends — and breaks the grain UV, which is not: v runs from
   * zero to a few hundred and the wrap segment would interpolate all of it
   * backwards inside a single two-metre quad, painting a compressed smear of the
   * whole texture across the start line. The duplicate row costs fourteen
   * vertices and no triangles.
   */
  const rows = count + 1

  const positions = new Float32Array(rows * VERTICES_PER_SAMPLE * 3)
  const colours = new Float32Array(rows * VERTICES_PER_SAMPLE * 3)
  // Grain UVs, in tiles. Laid out in real metres — lateral offset across,
  // distance along the lap up — rather than per-band, so the aggregate runs
  // continuously across the white line instead of restarting at every edge.
  const uvs = new Float32Array(rows * VERTICES_PER_SAMPLE * 2)
  // What `roadSurface` draws the wear and the lamplight from.
  const across = new Float32Array(rows * VERTICES_PER_SAMPLE * 4)
  const lap = new Float32Array(rows * VERTICES_PER_SAMPLE * 3)
  const rubber = rubberLine(track)
  // The loop closes, so there are exactly as many segments as samples.
  const indices = new Uint32Array(count * BANDS * 6)

  const bands: Band[] = []
  const colour = new THREE.Color()

  // Stretch the tile very slightly so a whole number of them fits the lap. The
  // circuit closes, so a v of `distance / TILE_METRES` jumps from 1300-and-a-bit
  // back to zero across the start line and leaves one squeezed band of texture
  // right where every lap begins. A percent of scale is invisible; the seam is
  // not.
  const tilesPerLap = Math.max(1, Math.round(track.length / TILE_METRES))
  const tileAlong = track.length / tilesPerLap

  for (let i = 0; i < rows; i++) {
    // The closing row is sample zero again, so position, colour and the kerb
    // block pattern all come from there; only how far round the lap it is
    // differs, and that is the whole reason the row exists.
    const sample = samples[i % count]!
    const along = i === count ? track.length : sample.distance
    // Right of the direction of travel, matching `pointAt` in `track/spline`.
    const rightX = Math.cos(sample.heading)
    const rightZ = -Math.sin(sample.heading)
    // Banking raises the left side, so a point to the right of the centreline
    // drops. Zero everywhere on Monza; free to be right about anyway.
    const tilt = Math.sin(sample.banking)

    bandsAt(sample, bands)

    for (let b = 0; b < BANDS; b++) {
      const band = bands[b]!
      for (let edge = 0; edge < 2; edge++) {
        const lateral = edge === 0 ? band.from : band.to
        colour.setHex(band.colour)
        const vertex = (i * VERTICES_PER_SAMPLE + b * 2 + edge) * 3

        positions[vertex] = sample.x + rightX * lateral
        positions[vertex + 1] = sample.y - lateral * tilt + band.lift
        positions[vertex + 2] = sample.z + rightZ * lateral

        colours[vertex] = colour.r
        colours[vertex + 1] = colour.g
        colours[vertex + 2] = colour.b

        const at = i * VERTICES_PER_SAMPLE + b * 2 + edge
        const lamps = sample.width + sample.wallRight - LAMP_REACH
        across.set([lateral, sample.width, rubber[i % count]!, lamps], at * 4)
        lap.set([along, rightX, -rightZ], at * 3)
        const uv = at * 2
        uvs[uv] = lateral / TILE_METRES
        uvs[uv + 1] = along / tileAlong
      }
    }
  }

  for (let i = 0; i < count; i++) {
    // No modulo: `rows` already carries the duplicate that closes the lap.
    const next = i + 1
    for (let b = 0; b < BANDS; b++) {
      const leftHere = i * VERTICES_PER_SAMPLE + b * 2
      const rightHere = leftHere + 1
      const leftNext = next * VERTICES_PER_SAMPLE + b * 2
      const rightNext = leftNext + 1

      // Wound so the face normal points up: with x right and z forward,
      // (forward x right) is +y, so left-here, left-next, right-here it is.
      const at = (i * BANDS + b) * 6
      indices[at] = leftHere
      indices[at + 1] = leftNext
      indices[at + 2] = rightHere
      indices[at + 3] = rightHere
      indices[at + 4] = leftNext
      indices[at + 5] = rightNext
    }
  }

  const material = roadMaterial()

  // One set of buffers, several index ranges. Normals are straight up: the steps
  // between bands are millimetres and averaging across them only smudges the kerbs.
  const normals = new Float32Array(positions.length)
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1
  const position = new THREE.BufferAttribute(positions, 3)
  const normal = new THREE.BufferAttribute(normals, 3)
  const tint = new THREE.BufferAttribute(colours, 3)
  const uv = new THREE.BufferAttribute(uvs, 2)
  const acrossRoad = new THREE.BufferAttribute(across, 4)
  const alongLap = new THREE.BufferAttribute(lap, 3)

  const group = new THREE.Group()
  group.name = track.name
  const corner = new THREE.Vector3()
  for (let from = 0; from < count; from += CHUNK) {
    const to = Math.min(from + CHUNK, count)
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', position)
    geometry.setAttribute('normal', normal)
    geometry.setAttribute('color', tint)
    geometry.setAttribute('uv', uv)
    geometry.setAttribute('across', acrossRoad)
    geometry.setAttribute('along', alongLap)
    geometry.setIndex(new THREE.BufferAttribute(indices.slice(from * BANDS * 6, to * BANDS * 6), 1))
    // Computed by hand: the automatic one measures every vertex in the shared
    // buffer and would give each chunk the bounds of the whole circuit.
    const box = new THREE.Box3()
    for (let v = from * VERTICES_PER_SAMPLE; v < (to + 1) * VERTICES_PER_SAMPLE; v++) {
      box.expandByPoint(corner.fromBufferAttribute(position, v))
    }
    geometry.boundingBox = box
    geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

/**
 * One red block and one white, as they are by Sunday: paint worn through where
 * the tyres cross it, black streaks along it, and dirt in the ribs.
 */
function kerbPaint(): THREE.CanvasTexture | null {
  const width = 512
  const height = 128
  const dice = random(0x4e2b)
  const texture = paintTexture(width, height, (g) => {
    g.fillStyle = '#c3221a'
    g.fillRect(0, 0, width / 2, height)
    g.fillStyle = '#dddbd4'
    g.fillRect(width / 2, 0, width / 2, height)
    // Ribs across the kerb, one every 12cm.
    for (let x = 0; x < width; x += 20.5) {
      g.fillStyle = 'rgba(0,0,0,0.2)'
      g.fillRect(x, 0, 5, height)
      g.fillStyle = 'rgba(255,255,255,0.09)'
      g.fillRect(x + 5, 0, 4, height)
    }
    // Chips down to the concrete, then rubber, densest beside the road.
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(96,92,86,${0.15 + dice() * 0.4})`
      g.fillRect(dice() * width, dice() * height, 1 + dice() * 5, 1 + dice() * 3)
    }
    for (let i = 0; i < 70; i++) {
      const y = height * (1 - dice() ** 1.6)
      g.fillStyle = `rgba(18,17,17,${0.05 + dice() * 0.2})`
      // Twice, a repeat apart, so a streak runs off one end and on at the other.
      const x = dice() * width
      const long = 60 + dice() * 260
      const thick = 2 + dice() * 9
      g.fillRect(x, y, long, thick)
      g.fillRect(x - width, y, long, thick)
    }
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

/**
 * The kerbs, laid on top of the run-off as their own strip.
 *
 * Striped by a texture rather than by vertex colour. The road has a row
 * of vertices every 2m and a kerb block is 1.5m, so coloured vertices blend into
 * a pink smear.
 */
export function buildKerbs(track: TrackData): THREE.Mesh {
  const { samples } = track
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  // A whole number of stripes, so they meet cleanly at the start line.
  const pairs = Math.round(track.length / (KERB_BLOCK * 2))

  const kerbed = (i: number, side: number): boolean => {
    const s = samples[(i + samples.length) % samples.length]!
    return side < 0 ? s.kerbLeft : s.kerbRight
  }
  /** 0 at either end of a kerb, 1 once clear of them. */
  const risen = (i: number, side: number): number => {
    for (let k = 1; k <= KERB_RAMP; k++) {
      if (!kerbed(i - k, side) || !kerbed(i + k, side)) return (k - 1) / KERB_RAMP
    }
    return 1
  }

  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length; i++) {
      const here = samples[i]!
      const next = samples[(i + 1) % samples.length]!
      if (!(side < 0 ? here.kerbLeft && next.kerbLeft : here.kerbRight && next.kerbRight)) continue
      const base = positions.length / 3
      for (const [k, s] of [here, next].entries()) {
        const v = ((here.distance + k * track.spacing) / track.length) * pairs
        const rise = risen(i + k, side)
        // Flush with the road at the line, a ramp up to a flat top, and a face down
        // to the run-off behind. That edge is there twice, to stay an edge.
        for (const [out, height] of [
          [0, 0.004],
          [0.25, 0.006 + (LIFT.kerb - 0.006) * rise],
          [KERB_WIDTH, 0.008 + (LIFT.kerb + 0.007) * rise],
          [KERB_WIDTH, 0.008 + (LIFT.kerb + 0.007) * rise],
          [KERB_WIDTH + 0.02, LIFT.concrete - 0.01],
        ] as const) {
          const lateral = side * (s.width + out)
          positions.push(
            s.x + Math.cos(s.heading) * lateral,
            s.y + height,
            s.z - Math.sin(s.heading) * lateral,
          )
          uvs.push(v, 1 - Math.min(out / KERB_WIDTH, 1))
        }
      }
      for (const step of [0, 1, 3]) {
        const [a, b, c, d] = [base + step, base + step + 1, base + step + 5, base + step + 6]
        if (side > 0) indices.push(a, c, b, b, c, d)
        else indices.push(a, b, c, c, b, d)
      }
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ map: kerbPaint(), roughness: 0.6, envMapIntensity: 0.5 }),
  )
  mesh.name = 'kerbs'
  mesh.receiveShadow = true
  return mesh
}

/** The start line and the grid boxes behind it, laid just above the road. */
export function buildGridPaint(track: TrackData): THREE.Mesh {
  const positions: number[] = []
  const strip = (from: number, to: number, left: number, right: number): void => {
    const s =
      track.samples[Math.round((from + track.length) / track.spacing) % track.samples.length]!
    const at = (forward: number, lateral: number): void => {
      const along = forward - from
      positions.push(
        s.x + Math.sin(s.heading) * along + Math.cos(s.heading) * lateral,
        0.012,
        s.z + Math.cos(s.heading) * along - Math.sin(s.heading) * lateral,
      )
    }
    at(from, left)
    at(to, left)
    at(from, right)
    at(from, right)
    at(to, left)
    at(to, right)
  }
  const width = track.samples[0]!.width - LINE_WIDTH
  strip(0, 0.5, -width, width)
  for (let slot = 0; slot < 22; slot++) {
    const nose = -8 - slot * 8
    const centre = slot % 2 === 0 ? -2.6 : 2.6
    strip(nose, nose + 0.15, centre - 1.2, centre + 1.2)
    strip(nose - 1.6, nose, centre - 1.2, centre - 1.05)
    strip(nose - 1.6, nose, centre + 1.05, centre + 1.2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: COLOURS.line,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  )
  mesh.name = 'gridPaint'
  mesh.receiveShadow = true
  return mesh
}

/** Axis-aligned bounds of the sampled centreline, for sizing the terrain. */
export function trackBounds(track: TrackData): {
  centreX: number
  centreZ: number
  size: number
} {
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  for (const sample of track.samples) {
    if (sample.x < minX) minX = sample.x
    if (sample.z < minZ) minZ = sample.z
    if (sample.x > maxX) maxX = sample.x
    if (sample.z > maxZ) maxZ = sample.z
  }
  return {
    centreX: (minX + maxX) / 2,
    centreZ: (minZ + maxZ) / 2,
    size: Math.max(maxX - minX, maxZ - minZ) + 112,
  }
}
