/**
 * The floodlights.
 *
 * Singapore's are not street lamps. A temporary aluminium truss runs beside the road
 * for the whole lap, ten metres up, with a projector every four metres turned in and
 * down at the track: one side only, cold white, and aimed so that nothing shines
 * straight into a visor. From the car it is a ladder of light that draws the next
 * corner before the road does.
 *
 * The pits have a second run, over the pit wall. The spacing, height, side and colour
 * are the published ones; where each leg stands is not published and is a guess.
 */

import * as THREE from 'three'
import { barrierLateral, outerLateral } from '../track/layout'
import type { TrackData, TrackSample } from '../track/spline'
import { paintTexture } from './canvas'
import { LAMP_REACH, LAMP_SPACING, MAST_SPACING } from './lampLight'
import { inPieces, limited } from './pieces'
import { offsetPoint, wallAt } from './trackside'

/** Middle of the truss, m above the road. */
const HEIGHT = 10.9
/** Half the width of the truss, m. */
const HALF = 0.26
/** How far the projectors are turned in from straight down, radians. */
const TILT = 0.62

/** Where a building crosses the road there is no room for the truss, m from the line. */
export const UNLIT: readonly (readonly [from: number, to: number])[] = [
  [1235, 1264],
  [1367, 1422],
]

/** One metre of truss seen from the side: two chords and the diagonals between them. */
const latticeTexture = (): THREE.CanvasTexture | null => {
  const texture = paintTexture(128, 128, (g) => {
    g.clearRect(0, 0, 128, 128)
    g.strokeStyle = '#a9aeb3'
    g.lineWidth = 9
    g.beginPath()
    g.moveTo(-4, 10)
    g.lineTo(64, 118)
    g.lineTo(132, 10)
    g.stroke()
    g.fillStyle = '#d3d8dc'
    g.fillRect(0, 0, 128, 17)
    g.fillStyle = '#8f959a'
    g.fillRect(0, 111, 128, 17)
  })
  if (texture) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/** The four sides of a square tube, with one repeat of the lattice to a metre along. */
function tube(
  corners: (end: 0 | 1, k: number) => readonly [number, number, number],
  metres: number,
  positions: number[],
  uvs: number[],
): void {
  for (let k = 0; k < 4; k++) {
    const [a, b, c, d] = [corners(0, k), corners(0, k + 1), corners(1, k), corners(1, k + 1)]
    positions.push(...a, ...b, ...c, ...c, ...b, ...d)
    uvs.push(0, 0, 0, 1, metres, 0, metres, 0, 0, 1, metres, 1)
  }
}

const around = (k: number): [number, number] => [
  k % 4 === 0 || k % 4 === 3 ? -HALF : HALF,
  k % 4 < 2 ? -HALF : HALF,
]

export function buildLamps(
  track: TrackData,
  clearance: (x: number, z: number) => number,
): THREE.Object3D[] {
  const masts: THREE.Matrix4[] = []
  const hung: THREE.Matrix4[] = []
  const heads: number[] = []
  const trussAt: number[] = []
  const trussUv: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  const one = new THREE.Vector3(1, 1, 1)
  const every = Math.round(MAST_SPACING / LAMP_SPACING)
  const { samples } = track
  const count = Math.round(track.length / LAMP_SPACING)
  const sampleOf = (i: number): TrackSample =>
    samples[Math.round(((i % count) * track.length) / count / track.spacing) % samples.length]!
  const dark = (s: TrackSample): boolean =>
    UNLIT.some(([from, to]) => s.distance >= from && s.distance <= to)

  /** Which wall the truss stands behind: the right, unless another road is there. */
  const sideAt = (sample: TrackSample): number => {
    for (const side of [1, -1]) {
      const [x, z] = offsetPoint(sample, wallAt(sample, side) + side * 1.1)
      const uneven = Math.abs(outerLateral(sample, -1) - outerLateral(sample, 1))
      if (clearance(x, z) >= -uneven - 0.5) return side
    }
    return 0
  }

  const hang = (i: number, side: number, face: number, nextFace: number | null): void => {
    const sample = sampleOf(i)
    if (dark(sample)) return
    const turn = new THREE.Quaternion().setFromAxisAngle(
      up,
      sample.heading + (side > 0 ? 0 : Math.PI),
    )
    const place = (lateral: number): THREE.Matrix4 => {
      const [x, z] = offsetPoint(sample, lateral)
      return new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), turn, one)
    }
    const lamp = place(face - side * LAMP_REACH)
    hung.push(lamp)
    heads.push(lamp.elements[12]!, HEIGHT - 0.6, lamp.elements[14]!)
    if (i % every === 0) masts.push(place(face + side * 1.1))
    const next = sampleOf(i + 1)
    if (nextFace === null || dark(next)) return
    tube(
      (end, k) => {
        const [out, y] = around(k)
        const lateral = (end ? nextFace : face) - side * LAMP_REACH + out
        const [x, z] = offsetPoint(end ? next : sample, lateral)
        return [x, HEIGHT + y, z]
      },
      LAMP_SPACING,
      trussAt,
      trussUv,
    )
  }

  for (let i = 0; i < count; i++) {
    const sample = sampleOf(i)
    const next = sampleOf(i + 1)
    const side = sideAt(sample)
    if (side) {
      hang(i, side, wallAt(sample, side), sideAt(next) === side ? wallAt(next, side) : null)
    }
    const pit = (s: TrackSample): number => -barrierLateral(s.width, s.wallLeft) - 0.6
    if (sample.pit?.walled) hang(i, -1, pit(sample), next.pit?.walled ? pit(next) : null)
  }

  const lattice = new THREE.MeshStandardMaterial({
    map: latticeTexture(),
    // Thinned by the smoothing samples, so it stays a lattice and not a flicker.
    alphaToCoverage: true,
    alphaTest: 0.2,
    roughness: 0.45,
    metalness: 0.4,
    emissive: 0x24272b,
    side: THREE.DoubleSide,
  })
  // In stretches, so the far side of the lap is not drawn. Six corners to a face, four
  // faces to a length.
  const stretch = 120 * 24
  const trusses: THREE.Mesh[] = []
  for (let from = 0; from < trussAt.length / 3; from += stretch) {
    const geometry = new THREE.BufferGeometry()
    const [at, uv] = [
      trussAt.slice(from * 3, (from + stretch) * 3),
      trussUv.slice(from * 2, (from + stretch) * 2),
    ]
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geometry.computeVertexNormals()
    const truss = new THREE.Mesh(geometry, lattice)
    truss.name = 'lampTruss'
    trusses.push(limited(truss, 450))
  }

  // A leg of the same truss, with an arm of it out to the run over the road.
  const legAt: number[] = []
  const legUv: number[] = []
  const reach = 1.1 + LAMP_REACH
  tube((end, k) => [around(k)[0], end * (HEIGHT + HALF), around(k)[1]], HEIGHT + HALF, legAt, legUv)
  tube((end, k) => [end * -reach, HEIGHT + around(k)[1], around(k)[0]], reach, legAt, legUv)
  const structure = new THREE.InstancedMesh(
    new THREE.BufferGeometry()
      .setAttribute('position', new THREE.Float32BufferAttribute(legAt, 3))
      .setAttribute('uv', new THREE.Float32BufferAttribute(legUv, 2)),
    lattice,
    masts.length,
  )
  structure.geometry.computeVertexNormals()

  /** Hung under the truss and turned in at the road. */
  const aimed = (part: THREE.BufferGeometry): THREE.BufferGeometry =>
    part.rotateZ(-TILT).translate(-0.05, HEIGHT - 0.62, 0)
  const housings = new THREE.InstancedMesh(
    aimed(new THREE.BoxGeometry(0.62, 0.2, 0.74)),
    new THREE.MeshStandardMaterial({ color: 0x33373b, roughness: 0.5, metalness: 0.3 }),
    hung.length,
  )
  // Brighter than white on purpose: past 1.0 is what the bloom picks up.
  const glow = new THREE.MeshBasicMaterial({ color: 0xf2f7ff, fog: false })
  glow.color.multiplyScalar(8)
  // Without its top, which is inside the housing.
  const lens = new THREE.BoxGeometry(0.52, 0.07, 0.64).translate(0, -0.12, 0)
  const faces = Array.from(lens.getIndex()!.array)
  faces.splice(12, 6)
  lens.setIndex(faces)
  const lights = new THREE.InstancedMesh(aimed(lens), glow, hung.length)
  masts.forEach((matrix, i) => structure.setMatrixAt(i, matrix))
  hung.forEach((matrix, i) => {
    housings.setMatrixAt(i, matrix)
    lights.setMatrixAt(i, matrix)
  })
  structure.name = 'lampMasts'
  housings.name = 'lampHousings'
  lights.name = 'lamps'
  for (const mesh of [structure, lights]) mesh.frustumCulled = false

  const flare = paintTexture(64, 64, (g) => {
    const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    fade.addColorStop(0, 'rgba(240,246,255,0.9)')
    fade.addColorStop(0.25, 'rgba(225,236,255,0.2)')
    fade.addColorStop(1, 'rgba(210,225,255,0)')
    g.fillStyle = fade
    g.fillRect(0, 0, 64, 64)
  })
  const halos = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(heads, 3)),
    new THREE.PointsMaterial({
      map: flare,
      size: 2.2,
      transparent: true,
      opacity: 0.3,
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
  return [...trusses, structure, ...inPieces(housings, { range: 150 }), lights, halos]
}
