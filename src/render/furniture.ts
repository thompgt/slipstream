/**
 * What stands along the wall: energy-absorbing blocks where a car would arrive, light
 * panels, and the marshals who work them.
 *
 * The blocks are built into the line of the wall and not in front of it, so that what a
 * car hits is still, to a hand's width, what it sees. Where the panels and posts stand is a guess
 * spaced like the real ones; nothing published says.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MARINA_BAY_CORNERS } from '../track/circuits/marinaBay'
import type { TrackData } from '../track/spline'
import { paintTexture } from './canvas'
import { roadLight } from './floodlit'
import { dressed, painted, standing, type Rgb, type Standing } from './people'
import { sampleAt } from './paint'
import { inPieces } from './pieces'
import { offsetPoint, wallAt } from './trackside'

const BLOCK = 1.5
/** Least run-off that has a wall worth softening, m. */
const SOFT = 4

/** One block, its front at x -0.17, facing -x: a panel with ribs and rounded shoulders. */
function softBlock(): THREE.BufferGeometry {
  const white: Rgb = [1, 1, 1]
  const profile = (
    [
      [-0.1, 0],
      [-0.17, 0.08],
      [-0.17, 0.52],
      [-0.11, 0.56],
      [-0.11, 0.62],
      [-0.17, 0.66],
      [-0.17, 1.1],
      [-0.1, 1.2],
      [0.45, 1.2],
    ] as const
  ).map(([x, y]) => [x, y] as const)
  const half = BLOCK / 2 - 0.02
  const positions: number[] = []
  for (let k = 1; k < profile.length; k++) {
    const [[x0, y0], [x1, y1]] = [profile[k - 1]!, profile[k]!]
    positions.push(x0, y0, -half, x0, y0, half, x1, y1, -half)
    positions.push(x1, y1, -half, x0, y0, half, x1, y1, half)
  }
  const front = new THREE.BufferGeometry()
  front.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  front.computeVertexNormals()
  // Lit as if it bulged: a cushion, and not a crate.
  const normal = front.getAttribute('normal')
  const bulge = new THREE.Vector3()
  for (let i = 0; i < normal.count; i++) {
    bulge.fromBufferAttribute(normal, i)
    bulge.z += Math.sign(positions[i * 3 + 2]!) * 0.7
    bulge.y += (positions[i * 3 + 1]! - 0.6) * 0.6
    normal.setXYZ(i, ...bulge.normalize().toArray())
  }
  // The strap that ties it to the next.
  const strap = new THREE.PlaneGeometry(BLOCK, 0.1)
    .toNonIndexed()
    .rotateY(-Math.PI / 2)
    .translate(-0.19, 0.3, 0)
  return mergeGeometries([dressed(front, white, { part: 1 }), dressed(strap, [0.02, 0.02, 0.025])])
}

/** The face of a light panel: diodes on a black board, each a hot dot in its own glow. */
const diodeTexture = (): THREE.CanvasTexture | null =>
  paintTexture(448, 320, (g) => {
    g.fillStyle = '#040605'
    g.fillRect(0, 0, 448, 320)
    for (let y = 10; y < 320; y += 20) {
      for (let x = 10; x < 448; x += 20) {
        const dot = g.createRadialGradient(x, y, 1, x, y, 10)
        dot.addColorStop(0, '#ffffff')
        dot.addColorStop(0.45, '#d0d0d0')
        dot.addColorStop(1, 'rgba(40,40,40,0)')
        g.fillStyle = dot
        g.fillRect(x - 10, y - 10, 20, 20)
      }
    }
  })

/** Metres from the line, along the wall, of every light panel. */
const PANELS = [
  60, 236, 380, 505, 690, 860, 1010, 1190, 1400, 1560, 1700, 1880, 2090, 2300, 2500, 2700, 2930,
  3180, 3410, 3560, 3800, 4040, 4260, 4480, 4640, 4800,
]

export function buildFurniture(track: TrackData): THREE.Object3D[] {
  const blocks: Standing[] = []
  for (const corner of MARINA_BAY_CORNERS) {
    if (corner.runoff < SOFT) continue
    const side = -corner.side
    let last: [number, number] | null = null
    for (let at = corner.from - 6; at < corner.to + 14; at += 0.05) {
      // Between samples, or the blocks step where the wall curves.
      const here = Math.floor(at / track.spacing) * track.spacing
      const t = (at - here) / track.spacing
      const [a, b] = [sampleAt(track, here), sampleAt(track, here + track.spacing)]
      // The pit lane goes through here instead.
      if (side < 0 && (a.pit || b.pit)) continue
      const [ax, az] = offsetPoint(a, wallAt(a, side))
      const [bx, bz] = offsetPoint(b, wallAt(b, side))
      const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t]
      if (last && Math.hypot(x - last[0], z - last[1]) < BLOCK) continue
      last = [x, z]
      const along = Math.atan2(bx - ax, bz - az)
      const colour = [0x1c3f9a, 0x1c3f9a, 0xd4d6d6, 0xd4d6d6][blocks.length % 4]!
      blocks.push({
        x,
        y: 0,
        z,
        heading: along + (side > 0 ? 0 : Math.PI),
        shirt: colour,
        light: roadLight(a.heading, side, 1.05),
      })
    }
  }

  const steel: THREE.BufferGeometry[] = []
  const faces: THREE.BufferGeometry[] = []
  const marshals: Standing[] = []
  PANELS.forEach((at, i) => {
    const s = sampleAt(track, at)
    // The lamps' legs are on the right, so these go on the left.
    const side = s.pit ? 1 : -1
    const lateral = wallAt(s, side) + side * 0.18
    const put = (part: THREE.BufferGeometry): THREE.BufferGeometry =>
      part.rotateY(s.heading).translate(s.x, 0, s.z)
    steel.push(
      put(new THREE.BoxGeometry(1, 0.74, 0.14).translate(lateral, 2.35, 0)),
      put(new THREE.BoxGeometry(0.07, 2, 0.07).translate(lateral, 1.4, 0.1)),
      put(new THREE.BoxGeometry(1.06, 0.05, 0.36).translate(lateral, 2.75, -0.12)),
    )
    // Facing the cars that are coming.
    faces.push(
      put(new THREE.PlaneGeometry(0.92, 0.66).rotateY(Math.PI).translate(lateral, 2.35, -0.075)),
    )
    for (const step of i % 2 ? [1.1] : [0.9, 2.1]) {
      const [x, z] = offsetPoint(s, wallAt(s, side) + side * 1.15)
      marshals.push({
        x: x + Math.sin(s.heading) * step,
        y: -0.1,
        z: z + Math.cos(s.heading) * step,
        // Towards the road, and turned to watch what is coming.
        heading: s.heading - side * (Math.PI / 2 + 0.5),
        shirt: 0xe0560c,
        light: roadLight(s.heading, side, 1),
      })
    }
  })
  const cases = new THREE.Mesh(
    mergeGeometries(steel),
    new THREE.MeshStandardMaterial({ color: 0x1a1c1f, roughness: 0.6 }),
  )
  cases.name = 'lightPanels'
  const green = new THREE.MeshBasicMaterial({ map: diodeTexture(), color: 0x18d060 })
  // Bright enough to spill: the face is mostly the dark between the diodes.
  green.color.multiplyScalar(5)
  const diodes = new THREE.Mesh(mergeGeometries(faces), green)
  diodes.name = 'lightPanelFaces'

  return [
    ...inPieces(painted('softBlocks', softBlock(), blocks), { range: 420 }),
    ...inPieces(painted('marshals', standing(), marshals, true), { range: 260 }),
    cases,
    diodes,
  ]
}
