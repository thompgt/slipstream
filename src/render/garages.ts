/**
 * The garages, as rooms.
 *
 * Fifty-eight bays, each with a floor, walls, a ceiling with lights in it, a car, tyres
 * and people. Driving past, the pillars slide across what is inside, which is the whole
 * difference between a garage and a picture of one. Only the back wall is painted.
 *
 * Everything stays behind the line of the doors: that line is the wall the car hits.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MARINA_BAY_GARAGES } from '../track/circuits/marinaBay'
import { barrierLateral, outerLateral } from '../track/layout'
import type { TrackData, TrackSample } from '../track/spline'
import { dressed, lathe, linear, painted, standing, type Rgb, type Standing } from './people'
import { sampleAt } from './paint'
import { inPieces } from './pieces'
import { random } from './random'
import { offsetPoint } from './trackside'

const BAY = 6
const DEEP = 7.5
/** Height of the door, and of the balcony above it, m. */
const DOOR = 3.75
export const TEAMS = [0xb3161c, 0x17469e, 0xd9d7d0, 0x0f7f6c] as const

const BLACK: Rgb = [0.012, 0.012, 0.014]
const WHITE: Rgb = [1, 1, 1]

/** A car on its stands, nose to the lane (+z). The body is the instance's colour. */
function parkedCar(): THREE.BufferGeometry {
  const box = (
    size: Rgb,
    at: Rgb,
    colour: Rgb,
    part = 0,
    /** Narrower and lower at the front, by these factors. */
    taper: readonly [number, number] = [1, 1],
  ): THREE.BufferGeometry => {
    const shape = new THREE.BoxGeometry(...size).toNonIndexed()
    const p = shape.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) > 0) p.setXY(i, p.getX(i) * taper[0], p.getY(i) * taper[1])
    }
    shape.computeVertexNormals()
    return dressed(shape.translate(...at), colour, { part })
  }
  const wheels = [
    [-0.78, 1.65, 0.28],
    [0.78, 1.65, 0.28],
    [-0.76, -1.75, 0.38],
    [0.76, -1.75, 0.38],
  ].flatMap(([x, z, wide]) => [
    dressed(
      new THREE.CylinderGeometry(0.35, 0.35, wide, 11)
        .rotateZ(Math.PI / 2)
        .translate(x!, 0.42, z!)
        .toNonIndexed(),
      BLACK,
    ),
    dressed(
      new THREE.CylinderGeometry(0.2, 0.2, wide! + 0.02, 6)
        .rotateZ(Math.PI / 2)
        .translate(x!, 0.42, z!)
        .toNonIndexed(),
      [0.12, 0.12, 0.13],
    ),
  ])
  return mergeGeometries([
    box([1.5, 0.05, 3.6], [0, 0.13, -0.3], BLACK),
    box([0.62, 0.42, 2.1], [0, 0.5, 0.45], WHITE, 1, [0.7, 0.85]),
    box([0.42, 0.34, 1.35], [0, 0.42, 2.1], WHITE, 1, [0.5, 0.45]),
    box([1.35, 0.36, 1.7], [0, 0.4, -0.7], WHITE, 1, [0.95, 1]),
    box([0.4, 0.62, 2], [0, 0.72, -1.05], WHITE, 1, [1, 1.1]),
    box([1.85, 0.04, 0.42], [0, 0.2, 2.75], WHITE, 1),
    box([0.03, 0.2, 0.5], [-0.92, 0.26, 2.72], BLACK),
    box([0.03, 0.2, 0.5], [0.92, 0.26, 2.72], BLACK),
    box([1, 0.05, 0.3], [0, 0.95, -2.45], WHITE, 1),
    box([0.03, 0.5, 0.42], [-0.5, 0.75, -2.45], BLACK),
    box([0.03, 0.5, 0.42], [0.5, 0.75, -2.45], BLACK),
    // The halo, and a head-rest behind it.
    dressed(
      new THREE.TorusGeometry(0.29, 0.03, 4, 10, Math.PI)
        .rotateX(Math.PI / 2)
        .translate(0, 0.96, 0.2)
        .toNonIndexed(),
      BLACK,
    ),
    ...wheels,
  ])
}

/** Four tyres lying in a stack, with the compound's colour round the top sidewall. */
function tyreStack(): THREE.BufferGeometry {
  const rings = [0, 1, 2, 3].flatMap((i) => {
    const y = i * 0.32
    return [
      [y + 0.01, 0, 0.29, 0.29],
      [y + 0.07, 0, 0.36, 0.36],
      [y + 0.25, 0, 0.36, 0.36],
      [y + 0.31, 0, 0.29, 0.29],
    ] as const
  })
  const flat = (y: number, inner: number, outer: number): THREE.BufferGeometry =>
    lathe(
      [
        [y, 0, outer, outer],
        [y + 0.004, 0, inner, inner],
      ],
      12,
    )
  return mergeGeometries([
    dressed(lathe(rings, 12), BLACK),
    dressed(flat(1.272, 0.2, 0.29), BLACK),
    dressed(flat(1.278, 0.23, 0.27), WHITE, { part: 1 }),
    dressed(flat(1.2, 0, 0.21), [0.1, 0.1, 0.11]),
  ])
}

export function buildGarages(track: TrackData): THREE.Object3D[] {
  const [from, to] = MARINA_BAY_GARAGES
  const face = (s: TrackSample): number => -outerLateral(s, -1)
  const dice = random(0x6a7a)
  const room: THREE.BufferGeometry[] = []
  const lamps: THREE.BufferGeometry[] = []
  const crew: Standing[] = []
  const cars: Standing[] = []
  const tyres: Standing[] = []

  const put = (part: THREE.BufferGeometry, s: TrackSample, colour?: Rgb): THREE.BufferGeometry => {
    const placed = part.rotateY(s.heading).translate(s.x, 0, s.z)
    if (colour) dressed(placed, colour)
    return placed
  }
  const bays = Math.floor((to - from) / BAY)
  for (let bay = 0; bay < bays; bay++) {
    const start = sampleAt(track, from + bay * BAY)
    const s = sampleAt(track, from + (bay + 0.5) * BAY)
    const team = TEAMS[bay % 4]!
    const f = face(s)
    const slab = (size: Rgb, lateral: number, y: number, z: number, colour: Rgb, at = s): void => {
      room.push(put(new THREE.BoxGeometry(...size).translate(lateral, y, z), at, colour))
    }
    const middle = f - DEEP / 2
    slab([DEEP, 0.04, BAY + 0.1], middle, 0, 0, [0.2, 0.205, 0.21])
    slab([DEEP, 0.1, BAY + 0.1], middle, DOOR + 0.05, 0, [0.42, 0.43, 0.43])
    // The wall to the next team, white with their colour along the foot of it.
    slab([DEEP - 0.2, DOOR, 0.12], middle - 0.1, DOOR / 2, 0, [0.6, 0.61, 0.6], start)
    slab([DEEP - 0.3, 0.9, 0.16], middle - 0.15, 0.45, 0, linear(team), start)
    // Pillar and header, and the door rolled up under it.
    slab([0.5, DOOR, 0.55], f - 0.26, DOOR / 2, 0, [0.5, 0.52, 0.51], start)
    slab([0.4, 1.15, BAY + 0.1], f - 0.21, DOOR + 0.52, 0, [0.3, 0.32, 0.31])
    slab([0.34, 0.34, BAY - 0.6], f - 0.55, DOOR - 0.18, 0, [0.16, 0.17, 0.175])
    // Tool cabinets down one side, a bench of screens at the back.
    slab([2.6, 0.95, 0.5], f - 4.6, 0.48, BAY / 2 - 0.45, linear(team))
    slab([0.6, 0.9, 3.2], f - DEEP + 0.5, 0.45, 0.2, [0.05, 0.055, 0.06])
    for (const z of [-0.9, 0.2, 1.3]) {
      slab([0.05, 0.42, 0.8], f - DEEP + 0.62, 1.25, z, [0.35, 0.6, 0.95])
    }
    // The boom over the working lane that the air lines hang from.
    slab([3.4, 0.09, 0.12], f + 1.5, 3.55, -1.4, [0.28, 0.29, 0.3])
    slab([0.05, 0.7, 0.05], f + 2.9, 3.2, -1.4, [0.8, 0.45, 0.05])
    for (const out of [1.6, 3.7, 5.8]) {
      lamps.push(put(new THREE.BoxGeometry(0.14, 0.05, 3.6).translate(f - out, DOOR - 0.04, 0), s))
    }

    const light = (way: number, strength: number): [number, number, number] => [
      Math.cos(s.heading) * way,
      -Math.sin(s.heading) * way,
      strength,
    ]
    const stand = (
      list: Standing[],
      out: number,
      along: number,
      heading: number,
      shirt: number,
      strength = 0.85,
    ): void => {
      const [x, z] = offsetPoint(s, f - out)
      list.push({
        x: x + Math.sin(s.heading) * along,
        y: 0.02,
        z: z + Math.cos(s.heading) * along,
        heading: s.heading + heading,
        shirt,
        light: light(1, strength),
      })
    }
    const out = Math.PI / 2
    const home = bay % 5 !== 2
    if (home) stand(cars, 3.7, -0.35, out, team)
    const people = home ? 3 : 4
    for (let i = 0; i < people; i++) {
      const beside = i % 2 ? 1.55 : -1.95
      stand(
        crew,
        0.85 + dice() * 4.6,
        home ? beside + dice() * 0.35 : (dice() - 0.5) * 3.6,
        out + (dice() - 0.5) * 2.4,
        dice() < 0.75 ? team : 0x2a2e36,
      )
    }
    stand(tyres, 0.95, 2.05, 0, [0xc01818, 0xd9b51c, 0xd8d8d4][bay % 3]!)
  }

  // On the pit wall: engineers at their screens, looking across the road.
  for (let i = 0, at = -170; at <= 140; at += 28, i++) {
    const s = sampleAt(track, at)
    const back = -(barrierLateral(s.width, s.wallLeft) + 0.95)
    for (const along of [-2.2, -0.75, 0.7, 2.1]) {
      const [x, z] = offsetPoint(s, back - 0.2)
      crew.push({
        x: x + Math.sin(s.heading) * along,
        y: 1.21,
        z: z + Math.cos(s.heading) * along,
        heading: s.heading + Math.PI / 2 + (dice() - 0.5) * 0.6,
        shirt: TEAMS[i % 4]!,
        light: [Math.cos(s.heading), -Math.sin(s.heading), 0.95],
      })
    }
  }

  const inside = new THREE.Mesh(
    mergeGeometries(room),
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
      emissive: 0xffffff,
      emissiveIntensity: 0.52,
    }),
  )
  // Lit by its own strips and not by the scene, so it glows by its own colour.
  inside.material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb; diffuseColor.rgb *= 0.25;',
    )
  }
  inside.name = 'garageRooms'
  const glow = new THREE.MeshBasicMaterial({ color: 0xf6faff })
  glow.color.multiplyScalar(2.6)
  const strips = new THREE.Mesh(mergeGeometries(lamps), glow)
  strips.name = 'garageLamps'

  return [
    inside,
    strips,
    ...inPieces(painted('crew', standing(), crew, true), { square: 60, range: 85 }),
    ...inPieces(painted('parkedCars', parkedCar(), cars), { square: 60, range: 85 }),
    ...inPieces(painted('tyreStacks', tyreStack(), tyres), { square: 60, range: 70 }),
  ]
}
