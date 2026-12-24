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
import { KERB_WIDTH } from '../track/layout'
import type { SurfaceType, TrackData, TrackSample } from '../track/spline'
import { surfaceGrain, TILE_METRES } from './surfaceTexture'

/** Painted line width, m. */
const LINE_WIDTH = 0.15
/** Length of one red or white kerb block, m. */
const KERB_BLOCK = 1.5

const COLOURS: Record<SurfaceType | 'line' | 'groove' | 'kerbRed' | 'kerbWhite', number> = {
  asphalt: 0x4a4c50,
  concrete: 0x55575a,
  kerb: 0xb03428,
  grass: 0x2c4426,
  gravel: 0x8d7f61,
  line: 0xd8dade,
  // Rubber laid down where every car drives.
  groove: 0x2e2f32,
  kerbRed: 0xb03428,
  kerbWhite: 0xcfd2d6,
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
  /** Colour at the right edge, where it differs from the left. */
  colourTo?: number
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
 * The nine bands across the road at one sample, left to right.
 *
 * Always nine, even where there is no kerb — a constant stride is what lets the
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
    from: -Math.max(w + sample.wallLeft + 0.2, outer),
    to: -outer,
    colour: leftRunoff,
    lift: runoffLift(sample.runoffLeft),
  }
  bands[1] = { from: -outer, to: -w, colour: leftRunoff, lift: runoffLift(sample.runoffLeft) }
  bands[2] = { from: -w, to: -w + LINE_WIDTH, colour: line, lift: 0 }
  const inner = w - LINE_WIDTH
  const groove = COLOURS.groove
  bands[3] = { from: -inner, to: -w * 0.45, colour: road, colourTo: groove, lift: 0 }
  bands[4] = { from: -w * 0.45, to: w * 0.45, colour: groove, lift: 0 }
  bands[5] = { from: w * 0.45, to: inner, colour: groove, colourTo: road, lift: 0 }
  bands[6] = { from: w - LINE_WIDTH, to: w, colour: line, lift: 0 }
  bands[7] = { from: w, to: outer, colour: rightRunoff, lift: runoffLift(sample.runoffRight) }
  bands[8] = {
    from: outer,
    to: Math.max(w + sample.wallRight + 0.2, outer),
    colour: rightRunoff,
    lift: runoffLift(sample.runoffRight),
  }

  return bands
}

export const BANDS = 9
export const VERTICES_PER_SAMPLE = BANDS * 2
/** Samples per culled piece of road, about 160m. */
const CHUNK = 80
/** Metres between lamps, shared with `trackside` so the pools sit under them. */
export const LAMP_SPACING = 28

/** How brightly the lamps light the road at this distance round the lap. */
const pool = (distance: number): number =>
  0.86 + 0.14 * Math.cos((distance / LAMP_SPACING) * Math.PI * 2)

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
   * whole texture across the start line. The duplicate row costs eighteen
   * vertices and no triangles.
   */
  const rows = count + 1

  const positions = new Float32Array(rows * VERTICES_PER_SAMPLE * 3)
  const colours = new Float32Array(rows * VERTICES_PER_SAMPLE * 3)
  // Grain UVs, in tiles. Laid out in real metres — lateral offset across,
  // distance along the lap up — rather than per-band, so the aggregate runs
  // continuously across the white line instead of restarting at every edge.
  const uvs = new Float32Array(rows * VERTICES_PER_SAMPLE * 2)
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
        colour.setHex(edge === 0 ? band.colour : (band.colourTo ?? band.colour))
        colour.multiplyScalar(pool(along))
        const vertex = (i * VERTICES_PER_SAMPLE + b * 2 + edge) * 3

        positions[vertex] = sample.x + rightX * lateral
        positions[vertex + 1] = sample.y - lateral * tilt + band.lift
        positions[vertex + 2] = sample.z + rightZ * lateral

        colours[vertex] = colour.r
        colours[vertex + 1] = colour.g
        colours[vertex + 2] = colour.b

        const uv = (i * VERTICES_PER_SAMPLE + b * 2 + edge) * 2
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

  const grain = surfaceGrain()
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    // Multiplies the band colours rather than replacing them: kerbs stay red and
    // white and the lines stay painted, they just stop being flat.
    map: grain,
    // The same map on roughness, so the aggregate catches the sun unevenly.
    // Tarmac that reflects perfectly uniformly is tarmac that looks like felt.
    roughnessMap: grain,
    // Polished street asphalt, not a rough circuit surface: under lamps it has a
    // sheen, and that is what puts the lights on the road.
    roughness: 0.84,
    envMapIntensity: 0.55,
    metalness: 0,
  })

  // One set of buffers, several index ranges. Normals are straight up: the steps
  // between bands are millimetres and averaging across them only smudges the kerbs.
  const normals = new Float32Array(positions.length)
  for (let i = 1; i < normals.length; i += 3) normals[i] = 1
  const position = new THREE.BufferAttribute(positions, 3)
  const normal = new THREE.BufferAttribute(normals, 3)
  const tint = new THREE.BufferAttribute(colours, 3)
  const uv = new THREE.BufferAttribute(uvs, 2)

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
 * The kerbs, laid on top of the run-off as their own strip.
 *
 * Striped by a two-texel texture rather than by vertex colour. The road has a row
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

  for (const side of [-1, 1]) {
    for (let i = 0; i < samples.length; i++) {
      const here = samples[i]!
      const next = samples[(i + 1) % samples.length]!
      if (!(side < 0 ? here.kerbLeft && next.kerbLeft : here.kerbRight && next.kerbRight)) continue
      const base = positions.length / 3
      for (const [k, s] of [here, next].entries()) {
        const v = ((here.distance + k * track.spacing) / track.length) * pairs
        // Flush with the road at the line, then a ramp up to a flat top.
        for (const [out, height] of [
          [0, 0.004],
          [0.25, LIFT.kerb],
          [KERB_WIDTH, LIFT.kerb + 0.015],
        ] as const) {
          const lateral = side * (s.width + out)
          positions.push(
            s.x + Math.cos(s.heading) * lateral,
            s.y + height,
            s.z - Math.sin(s.heading) * lateral,
          )
          uvs.push(v, 0.5)
        }
      }
      for (const step of [0, 1]) {
        const [a, b, c, d] = [base + step, base + step + 1, base + step + 3, base + step + 4]
        if (side > 0) indices.push(a, c, b, b, c, d)
        else indices.push(a, b, c, c, b, d)
      }
    }
  }

  const red = new THREE.Color(COLOURS.kerbRed)
  const white = new THREE.Color(COLOURS.kerbWhite)
  const texels = [red, white].flatMap((c) => [c.r * 255, c.g * 255, c.b * 255, 255])
  const map = new THREE.DataTexture(new Uint8Array(texels), 2, 1)
  map.wrapS = THREE.RepeatWrapping
  map.needsUpdate = true

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, roughness: 0.55 }))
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
