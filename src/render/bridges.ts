/**
 * The river and the three bridges at its mouth.
 *
 * The lap goes out over Anderson Bridge (1910: riveted steel ribs, light hoops over the
 * road, a stone gateway at either end) and back over the Esplanade Bridge, a wide flat
 * road between flower boxes, with the white Jubilee footbridge curving alongside.
 *
 * Where they and the banks are is from OpenStreetMap contributors (ODbL). The number of
 * hoops and the shape of the ribs follow photographs; their heights are estimates.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { TrackData } from '../track/spline'
import { paintTexture } from './canvas'
import { floodlit, roadLight } from './floodlit'
import { sampleAt } from './paint'
import { inPieces, limited } from './pieces'
import { random } from './random'
import { offsetPoint, wallAt } from './trackside'
import { LAMP, Uplit, tone, wash, type Point, type Tone } from './uplit'

/** The mouth of the river, joining the end of the bay's shoreline to its start. */
export const RIVER: readonly { x: number; z: number }[] = [
  [-1139, -416],
  [-1136, -397],
  [-1149, -382],
  [-1190, -370],
  [-1231, -358],
  [-1234, -300],
  [-1261, -328],
  [-1277, -349],
  [-1295, -361],
  [-1321, -378],
  [-1371, -427],
  [-1400, -454],
  [-1507, -491],
  [-1456, -392],
  [-1408, -361],
  [-1365, -331],
  [-1342, -311],
  [-1328, -297],
  [-1313, -265],
  [-1301, -262],
  [-1257, -202],
  [-1253, -194],
  [-1230, -166],
  [-1214, -155],
  [-1169, -151],
  [-1123, -135],
  [-1110, -141],
].map(([x, z]) => ({ x: x!, z: z! }))

const ANDERSON = { from: 2782, to: 2850 } as const
const ESPLANADE = { from: 2962, to: 3240 } as const

/** A square bar from one point to another. */
function bar(a: Point, b: Point, wide: number, high = wide): THREE.BufferGeometry {
  const [from, to] = [new THREE.Vector3(...a), new THREE.Vector3(...b)]
  const long = from.distanceTo(to)
  const part = new THREE.BoxGeometry(wide, high, long)
  const place = new THREE.Matrix4().lookAt(to, from, new THREE.Vector3(0, 1, 0))
  place.setPosition(from.add(to).multiplyScalar(0.5))
  return part.applyMatrix4(place)
}

/** A point beside the road, `at` metres from the line, between samples as well as on them. */
function beside(track: TrackData, at: number, lateral: number, y: number): Point {
  const base = Math.floor(at / track.spacing) * track.spacing
  const t = (at - base) / track.spacing
  const [ax, az] = offsetPoint(sampleAt(track, base), lateral)
  const [bx, bz] = offsetPoint(sampleAt(track, base + track.spacing), lateral)
  return [ax + (bx - ax) * t, y, az + (bz - az) * t]
}

function anderson(track: TrackData): THREE.Mesh {
  const out = new Uplit()
  const steel = tone(0xe2e7ea, LAMP.white)
  const stone = tone(0xd6d2c6, LAMP.white)
  const { from, to } = ANDERSON
  const span = to - from
  // Washed from the deck, and lit by the lamps over the road as well.
  const light = wash(0.4, 7, 0.55, 0.2)
  const low = 0.7
  const top = (t: number): number => 3 + 3.7 * Math.sin(t * Math.PI) ** 0.8
  const ribs = [-8.5, 8.5, 22]
  const panels = 15
  for (const lateral of ribs) {
    const point = (k: number, y: number): Point =>
      beside(track, from + (k / panels) * span, lateral, y)
    for (let k = 0; k < panels; k++) {
      const [a, b] = [top(k / panels), top((k + 1) / panels)]
      out.add(bar(point(k, a), point(k + 1, b), 0.85, 0.3), steel, light)
      out.add(bar(point(k, a - 0.28), point(k + 1, b - 0.28), 0.12, 0.34), steel, light)
      out.add(bar(point(k, low), point(k + 1, low), 0.8, 0.5), steel, light)
      // A pair of plates to every member, which is what makes it look riveted together.
      for (const side of [-0.27, 0.27]) {
        const shifted = (p: Point): Point => {
          const s = sampleAt(track, from + (k / panels) * span)
          return [p[0] + Math.cos(s.heading) * side, p[1], p[2] - Math.sin(s.heading) * side]
        }
        out.add(bar(shifted(point(k, low)), shifted(point(k, a)), 0.09, 0.34), steel, light)
        const falling = k < panels / 2
        out.add(
          bar(
            shifted(point(k, falling ? a : low)),
            shifted(point(k + 1, falling ? low : b)),
            0.09,
            0.28,
          ),
          steel,
          light,
        )
      }
    }
    // The ends are boxed in with plate.
    for (const k of [0, panels - 1.3]) {
      out.add(bar(point(k, 1.85), point(k + 1.3, 1.95), 0.8, 2.3), steel, light)
    }
  }

  // Two hoops side by side, laced together, and joined along the crown.
  const crowns: Point[] = []
  for (let i = 0; i < 6; i++) {
    const t = 0.16 + (i / 5) * 0.68
    const at = from + t * span
    const foot = top(t)
    const arch = (u: number, along: number): Point =>
      beside(track, at + along, -8.5 + u * 17, foot + 2.7 * Math.sin(u * Math.PI) ** 0.75)
    const steps = 12
    for (let k = 0; k < steps; k++) {
      const [u, v] = [k / steps, (k + 1) / steps]
      for (const along of [-0.34, 0.34])
        out.add(bar(arch(u, along), arch(v, along), 0.1, 0.17), steel, () => 0.55)
      out.add(bar(arch(u, -0.34), arch(v, 0.34), 0.05), steel, () => 0.42)
    }
    crowns.push(arch(0.5, 0))
  }
  for (let i = 1; i < crowns.length; i++)
    out.add(bar(crowns[i - 1]!, crowns[i]!, 0.1), steel, () => 0.45)

  // The deck, the other carriageway and the footways on the outside.
  const slab = (a: number, b: number, y: number, colour: Tone, l: number): void => {
    for (let k = 0; k < panels; k++) {
      const [s, e] = [from + (k / panels) * span, from + ((k + 1) / panels) * span]
      out.quad(
        beside(track, s, a, y),
        beside(track, e, a, y),
        beside(track, s, b, y),
        beside(track, e, b, y),
        colour,
        l,
      )
    }
  }
  const paving = tone(0x6a6863, LAMP.white)
  slab(-13, -7, -0.05, paving, 0.4)
  slab(7, 26, -0.05, paving, 0.4)
  for (const lateral of [-13, 26]) {
    for (let k = 0; k < panels; k++) {
      const [s, e] = [from + (k / panels) * span, from + ((k + 1) / panels) * span]
      out.add(
        bar(beside(track, s, lateral, 1.1), beside(track, e, lateral, 1.1), 0.12),
        steel,
        () => 0.5,
      )
      out.add(
        bar(beside(track, s, lateral, 0.1), beside(track, e, lateral, 1.1), 0.06),
        steel,
        () => 0.42,
      )
      out.add(
        bar(beside(track, s, lateral, 1.1), beside(track, e, lateral, 0.1), 0.06),
        steel,
        () => 0.42,
      )
      // Blue light along the edge, over the water.
      out.add(
        bar(beside(track, s, lateral, -0.02), beside(track, e, lateral, -0.02), 0.2, 0.12),
        [0.12, 0.3, 1],
        () => 1.2,
      )
    }
  }

  // Gateways: a pier either side of each footway and an arch between them.
  for (const at of [from - 3.2, to + 3.2]) {
    const s = sampleAt(track, at)
    const block = (lateral: number, y: number, w: number, h: number, d: number, l = 1): void => {
      const [x, z] = offsetPoint(s, lateral)
      out.add(
        new THREE.BoxGeometry(w, h, d).rotateY(s.heading).translate(x, y + h / 2, z),
        stone,
        (up, normal) => l * wash(0, 6, 0.6, 0.16)(up, normal),
      )
    }
    // The nearest stand clear of the wall, which is still closing in as the bridge starts.
    const [left, right] = [Math.min(-9.3, wallAt(s, -1) - 1.7), Math.max(9.3, wallAt(s, 1) + 1.7)]
    for (const lateral of [left, -13.9, right, 22.4, 26.8]) {
      block(lateral, 0, 2.5, 0.8, 2.9)
      // Courses of rusticated stone, a shadow between each and the next.
      for (let k = 0; k < 7; k++) block(lateral, 0.8 + k * 0.8, 2, 0.72, 2.4)
      for (let k = 0; k < 7; k++) block(lateral, 1.5 + k * 0.8, 1.86, 0.1, 2.26, 0.35)
      block(lateral, 6.4, 2.5, 0.35, 2.9, 1.5)
      block(lateral, 6.75, 1.9, 0.9, 2.3, 1.2)
      block(lateral, 7.65, 2.7, 0.3, 3.1, 1.6)
      block(lateral, 7.95, 1.5, 0.6, 1.9, 1.2)
    }
    for (const middle of [-11.6, 24.6]) {
      block(middle, 5.1, 2.8, 1.7, 1.9)
      block(middle, 6.8, 3, 0.3, 2.4, 1.5)
    }
  }
  return limited(out.mesh('andersonBridge'), 900)
}

/** Two curved ramps of a footbridge, in the line it is mapped on. */
function jubilee(track: TrackData): THREE.Mesh {
  const out = new Uplit()
  const white = tone(0xe8ecee, LAMP.white)
  const course = (
    [
      [2998, 47],
      [3015, 38],
      [3035, 31],
      [3061, 24],
      [3083, 20],
      [3103, 18],
      [3123, 18],
      [3157, 23],
      [3179, 29],
      [3199, 37],
      [3213, 44],
    ] as const
  ).map(([at, lateral]) => new THREE.Vector3(...beside(track, at, lateral, 1.2)))
  const curve = new THREE.CatmullRomCurve3(course)
  const steps = 40
  const points = curve.getSpacedPoints(steps)
  for (let i = 0; i < steps; i++) {
    const [a, b] = [points[i]!, points[i + 1]!]
    const rise = (k: number): number => 0.9 * Math.sin((k / steps) * Math.PI)
    const lift = (p: THREE.Vector3, k: number, y: number, side: number): Point => {
      const way = b.clone().sub(a).normalize()
      return [p.x + way.z * side, p.y + rise(k) + y, p.z - way.x * side]
    }
    out.add(bar(lift(a, i, 0, 0), lift(b, i + 1, 0, 0), 6, 0.7), white, (_, n) =>
      n.y < -0.5 ? 0.5 : 0.26,
    )
    for (const side of [-3, 3]) {
      out.add(bar(lift(a, i, 1.4, side), lift(b, i + 1, 1.4, side), 0.1), white, () => 0.7)
      out.add(bar(lift(a, i, 0.3, side), lift(a, i, 1.4, side), 0.06), white, () => 0.5)
      out.add(
        bar(lift(a, i, -0.2, side * 1.03), lift(b, i + 1, -0.2, side * 1.03), 0.1, 0.12),
        [1, 0.86, 0.62],
        () => 1.3,
      )
    }
  }
  return limited(out.mesh('jubileeBridge'), 700)
}

/** Small leaves, and clusters of paper bracts among them. */
const flowerTexture = (): THREE.CanvasTexture | null =>
  paintTexture(512, 256, (g) => {
    const dice = random(0xb0b0)
    g.clearRect(0, 0, 512, 256)
    const spray = (count: number, wide: number, fill: () => string): void => {
      for (let i = 0; i < count; i++) {
        const angle = dice() * Math.PI * 2
        const out = dice() ** 0.6
        g.save()
        g.translate(256 + Math.cos(angle) * out * 236, 140 + Math.sin(angle) * out * 108)
        g.rotate(dice() * Math.PI * 2)
        g.fillStyle = fill()
        g.beginPath()
        g.ellipse(0, 0, wide, wide * 0.5, 0, 0, Math.PI * 2)
        g.fill()
        g.restore()
      }
    }
    spray(1500, 7, () => {
      const by = 0.4 + dice() * 0.7
      return `rgb(${62 * by},${98 * by},${44 * by})`
    })
    spray(420, 6, () => {
      const by = 0.6 + dice() * 0.5
      return `rgb(${196 * by},${52 * by},${112 * by})`
    })
  })

/** The Esplanade Bridge: footways, balustrades, boxes of flowers, and tall lamps. */
function esplanadeBridge(track: TrackData): THREE.Object3D[] {
  const out = new Uplit()
  const { from, to } = ESPLANADE
  const pale = tone(0xc9c8c2, LAMP.white)
  const EDGE = 8.6
  for (let at = from; at < to; at += 6) {
    for (const side of [-1, 1]) {
      const lateral = (k: number): number => wallAt(sampleAt(track, k), side)
      const point = (k: number, o: number, y: number): Point =>
        beside(track, k, lateral(k) + side * o, y)
      out.add(bar(point(at, EDGE, 0.95), point(at + 6, EDGE, 0.95), 0.34, 0.16), pale, () => 0.5)
      out.add(bar(point(at, EDGE, 0.05), point(at + 6, EDGE, 0.05), 0.5, 0.2), pale, () => 0.42)
      for (let k = 0; k < 6; k += 1)
        out.add(bar(point(at + k, EDGE, 0.1), point(at + k, EDGE, 0.9), 0.16), pale, () => 0.4)
      // The box the flowers are in.
      out.add(bar(point(at, 1.7, 0.4), point(at + 5.8, 1.7, 0.4), 0.95, 0.8), pale, () => 0.5)
    }
  }
  const poles = tone(0xaeb4b8, LAMP.white)
  for (let at = from + 14; at < to; at += 38) {
    for (const side of [-1, 1]) {
      const foot = wallAt(sampleAt(track, at), side) + side * 5.6
      const curve = Array.from({ length: 9 }, (_, i) => {
        const t = i / 8
        return new THREE.Vector3(
          ...beside(track, at, foot - side * 3.6 * t ** 3, 9.6 * Math.sin((t * Math.PI) / 2)),
        )
      })
      out.add(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve), 10, 0.09, 5),
        poles,
        () => 0.5,
      )
      const [x, , z] = beside(track, at, foot - side * 3.9, 0)
      out.add(
        new THREE.BoxGeometry(1, 0.12, 0.34)
          .rotateY(sampleAt(track, at).heading)
          .translate(x, 9.55, z),
        [1, 0.86, 0.62],
        () => 1.6,
      )
    }
  }
  const structure = limited(out.mesh('esplanadeBridge'), 500)

  // Bougainvillea: crossed cards of leaves and bracts, spilling over the box.
  const dice = random(0xb0a6)
  const card = (turn: number, x: number): THREE.BufferGeometry =>
    new THREE.PlaneGeometry(2.3, 1.35).rotateY(turn).translate(x, 0, 0)
  const bush = mergeGeometries([
    card(Math.PI / 2, -0.3),
    card(Math.PI / 2, 0.25),
    card(0.7, 0),
    card(-0.7, 0),
  ])
  const shade = new Float32Array(bush.getAttribute('position').count * 3)
  for (let i = 0; i < shade.length; i += 3) {
    const by = bush.getAttribute('position').getY(i / 3) > 0 ? 1 : 0.45
    shade.set([by, by, by], i)
  }
  bush.setAttribute('color', new THREE.BufferAttribute(shade, 3))
  const places: THREE.Matrix4[] = []
  const light: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  for (let d = from; d < to; d += 1.5) {
    const s = sampleAt(track, d)
    for (const side of [-1, 1]) {
      const [x, , z] = beside(track, d, wallAt(s, side) + side * 1.7, 0)
      const size = 0.85 + dice() * 0.4
      places.push(
        new THREE.Matrix4().compose(
          new THREE.Vector3(x, 1.15, z),
          new THREE.Quaternion().setFromAxisAngle(up, s.heading + (dice() < 0.5 ? Math.PI : 0)),
          new THREE.Vector3(size, size * (0.9 + dice() * 0.6), size),
        ),
      )
      light.push(...roadLight(s.heading, side, 1.5))
    }
  }
  const flowers = new THREE.InstancedMesh(
    bush,
    floodlit(
      { map: flowerTexture(), alphaToCoverage: true, alphaTest: 0.15, side: THREE.DoubleSide },
      { up: 0.7 },
    ),
    places.length,
  )
  places.forEach((matrix, i) => flowers.setMatrixAt(i, matrix))
  bush.setAttribute('toRoad', new THREE.InstancedBufferAttribute(new Float32Array(light), 3))
  flowers.name = 'bougainvillea'
  return [structure, ...inPieces(flowers, { square: 90, range: 130 })]
}

export function buildBridges(track: TrackData): THREE.Object3D[] {
  return [anderson(track), jubilee(track), ...esplanadeBridge(track)]
}
