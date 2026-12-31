/**
 * The grandstands and the people in them.
 *
 * There are thirty thousand seats round the lap, and thirty thousand solid figures is
 * several times the whole triangle budget. So the stands nearest the camera are filled
 * with real figures, who shift about and throw their arms up, and the rest with a
 * picture of the same people in the same seats and shirts. Both are made from one
 * seating plan, which is what lets a stand change from one to the other unnoticed.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { TrackData } from '../track/spline'
import { paintTexture } from './canvas'
import { floodlit, roadLight } from './floodlit'
import { clock, linear, sitting } from './people'
import { inPieces } from './pieces'
import { random } from './random'
import { offsetPoint } from './trackside'

const LENGTH = 12
const DEPTH = 14
const RISE = 9.5
const ROWS = 12
const SEATS = 24
/** Top of the lowest step, m. */
const FLOOR = 2.25
/** Rows in the picture: a power of two, of which the first twelve are used. */
const PLAN_ROWS = 16

/** Most stands that are full of solid people at once, and how near they must be, m. */
const SOLID = 5
const NEAR = 46

const SPANS: readonly (readonly [from: number, to: number, side: number])[] = [
  [4735, 236, 1],
  [256, 340, 1],
  [412, 484, 1],
  [2170, 2430, -1],
  [4350, 4530, 1],
  [1710, 1840, 1],
  [3540, 3680, 1],
  // Empress, on the lawn before the bridge.
  [2694, 2748, 1],
]

interface Seat {
  /** Off the middle of the seat, m. */
  shuffle: number
  shirt: string
  skin: string
  hair: string
  /** 0 to 1: how easily this one is brought to their feet. */
  keen: number
}

/** Who sits where. Null is an empty seat. */
function seatingPlan(): (Seat | null)[][] {
  const dice = random(0xc0de)
  return Array.from({ length: PLAN_ROWS }, () =>
    Array.from({ length: SEATS }, () => {
      const [shuffle, tone, taken, shirt, skin, cap, keen] = Array.from({ length: 7 }, dice) as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ]
      if (taken < 0.08) return null
      const light = 0.7 + tone * 0.45
      const rgb = (r: number, g: number, b: number, by = light): string =>
        `rgb(${[r, g, b].map((v) => Math.min(255, Math.round(v * by))).join()})`
      return {
        shuffle: (shuffle - 0.5) * 0.09,
        // A Ferrari crowd, mostly.
        shirt:
          shirt < 0.34
            ? rgb(170, 34, 28)
            : shirt < 0.6
              ? rgb(196, 194, 188)
              : shirt < 0.78
                ? rgb(40, 46, 60)
                : shirt < 0.88
                  ? rgb(190, 112, 48)
                  : rgb(74, 104, 126),
        skin: rgb(186, 136, 106, 0.55 + skin * 0.5),
        hair: cap < 0.34 ? rgb(150, 26, 26) : cap < 0.44 ? rgb(220, 218, 210) : rgb(34, 27, 23),
        keen,
      }
    }),
  )
}

const rowAt = (row: number): readonly [out: number, y: number] => [
  ((row + 0.5) / ROWS) * DEPTH,
  FLOOR + (row / ROWS) * RISE,
]

/** The steps, the backs of the seats, and the wall and rail round them. */
function terrace(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const deep = DEPTH / ROWS
  for (let row = 0; row < ROWS; row++) {
    const [out, y] = rowAt(row)
    const plane = (wide: number): THREE.BufferGeometry =>
      new THREE.PlaneGeometry(LENGTH, wide).rotateZ(0)
    // The tread, then the riser in front of it.
    parts.push(
      plane(deep)
        .rotateX(-Math.PI / 2)
        .rotateY(-Math.PI / 2)
        .translate(out, y, 0),
    )
    parts.push(
      plane(RISE / ROWS)
        .rotateY(-Math.PI / 2)
        .translate(out - deep / 2, y - RISE / ROWS / 2, 0),
    )
    // A row of seat backs, tipped a little.
    parts.push(
      plane(0.4)
        .rotateX(-0.2)
        .rotateY(-Math.PI / 2)
        .translate(out + 0.24, y + 0.34, 0),
    )
  }
  const paint = (part: THREE.BufferGeometry, hex: number, power = 1): THREE.BufferGeometry => {
    const [r, g, b] = linear(hex).map((v) => v * power) as [number, number, number]
    const count = part.getAttribute('position').count
    const colours = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) colours.set([r, g, b], i * 3)
    part.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    return part
  }
  return mergeGeometries([
    ...parts.map((part, i) => paint(part, [0x6a6d70, 0x35383b, 0x2f4f80][i % 3]!)),
    paint(new THREE.BoxGeometry(0.3, 2.6, LENGTH).translate(0, 1.3, 0), 0x74787d),
    // The rail along the front has a strip of light under it, brighter than white.
    paint(new THREE.BoxGeometry(0.1, 0.07, LENGTH).translate(-0.05, 3.2, 0), 0xdfeaff, 3.2),
    paint(new THREE.BoxGeometry(0.12, 1.1, LENGTH).translate(DEPTH + 0.2, RISE + 3, 0), 0x74787d),
    // Scaffold legs under the back, and a stair at the end of each length.
    ...[-LENGTH / 2, 0].map((z) =>
      paint(
        new THREE.BoxGeometry(0.16, RISE + 3, 0.16).translate(DEPTH + 0.2, (RISE + 3) / 2, z),
        0x8d9297,
      ),
    ),
  ])
}

/** Every seat's picture, for the stands too far off to need more. */
function picture(plan: (Seat | null)[][]): THREE.CanvasTexture | null {
  const texture = paintTexture(1024, 1024, (g) => {
    const [seat, row] = [1024 / SEATS, 1024 / PLAN_ROWS]
    g.clearRect(0, 0, 1024, 1024)
    plan.forEach((people, r) => {
      const foot = (r + 1) * row
      people.forEach((who, k) => {
        if (!who) return
        const x = (k + 0.5 + who.shuffle * 2) * seat
        // 1.15m of picture to a row, 0.5m to a seat.
        const [w, h] = [seat / 0.5, row / 1.15]
        const oval = (y: number, wide: number, high: number, fill: string, half = false): void => {
          g.fillStyle = fill
          g.beginPath()
          g.ellipse(x, foot - y * h, wide * w, high * h, 0, half ? Math.PI : 0, Math.PI * 2)
          g.fill()
        }
        g.fillStyle = '#23262e'
        g.fillRect(x - 0.18 * w, foot - 0.2 * h, 0.36 * w, 0.2 * h)
        g.fillStyle = who.shirt
        g.fillRect(x - 0.2 * w, foot - 0.48 * h, 0.4 * w, 0.36 * h)
        oval(0.48, 0.22, 0.1, who.shirt, true)
        oval(0.68, 0.09, 0.12, who.skin)
        oval(0.74, 0.1, 0.1, who.hair, true)
      })
    })
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** One length of stand, full of solid people. */
function solidCrowd(plan: (Seat | null)[][]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let row = 0; row < ROWS; row++) {
    const [out, y] = rowAt(row)
    plan[row]!.forEach((who, k) => {
      if (!who) return
      const person = sitting({
        shirt: linear(who.shirt),
        skin: linear(who.skin),
        hair: linear(who.hair),
      })
      const z = -LENGTH / 2 + (k + 0.5) * (LENGTH / SEATS) + who.shuffle
      const count = person.getAttribute('position').count
      const seat = new Float32Array(count * 2)
      for (let i = 0; i < count; i++) seat.set([k, who.keen], i * 2)
      person.setAttribute('seat', new THREE.BufferAttribute(seat, 2))
      person.deleteAttribute('part')
      parts.push(person.translate(out + 0.1, y + 0.02, z))
    })
  }
  return mergeGeometries(parts)
}

export interface Stands {
  objects: THREE.Object3D[]
  /** Where each length of stand is, for keeping trees off it. */
  middles: THREE.Vector3[]
  /** Fill the stands nearest to here with solid people. */
  update: (x: number, z: number) => void
}

export function buildStands(track: TrackData, clearance: (x: number, z: number) => number): Stands {
  const matrices: THREE.Matrix4[] = []
  const light: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  for (const [from, to, side] of SPANS) {
    const span = (to - from + track.length) % track.length
    for (let d = 0; d < span; d += LENGTH) {
      const index = Math.round((((from + d) % track.length) / track.length) * track.samples.length)
      const sample = track.samples[index % track.samples.length]!
      const lateral = sample.width + (side < 0 ? sample.wallLeft : sample.wallRight) + 2.6
      const [backX, backZ] = offsetPoint(sample, side * (lateral + DEPTH))
      if (clearance(backX, backZ) < DEPTH) continue
      const [x, z] = offsetPoint(sample, side * lateral)
      const turn = new THREE.Quaternion().setFromAxisAngle(
        up,
        sample.heading + (side < 0 ? Math.PI : 0),
      )
      matrices.push(
        new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), turn, new THREE.Vector3(1, 1, 1)),
      )
      light.push(...roadLight(sample.heading, side, 0.95))
    }
  }

  const plan = seatingPlan()
  const count = matrices.length
  // Each length starts at a different seat, or the same faces sit every 12m.
  const shifts = matrices.map((_, i) => Math.floor(((i * 0.618) % 1) * SEATS))

  const steps = terrace()
  steps.setAttribute('toRoad', new THREE.InstancedBufferAttribute(new Float32Array(light), 3))
  const frame = new THREE.InstancedMesh(
    steps,
    floodlit({ side: THREE.DoubleSide }, { up: 0.6, fade: 9 }),
    count,
  )
  matrices.forEach((matrix, i) => frame.setMatrixAt(i, matrix))
  frame.name = 'stands'

  const cards = mergeGeometries(
    Array.from({ length: ROWS }, (_, row) => {
      const [out, y] = rowAt(row)
      const quad = new THREE.PlaneGeometry(LENGTH, 1.15)
      const uv = quad.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (row + 1 - uv.getY(i)) / PLAN_ROWS)
      return quad
        .rotateX(-0.12)
        .rotateY(-Math.PI / 2)
        .translate(out, y + 0.58, 0)
    }),
  )
  cards.setAttribute(
    'color',
    new THREE.BufferAttribute(
      new Float32Array(cards.getAttribute('position').count * 3).fill(0.92),
      3,
    ),
  )
  cards.setAttribute('toRoad', new THREE.InstancedBufferAttribute(new Float32Array(light), 3))
  cards.setAttribute('shift', new THREE.InstancedBufferAttribute(new Float32Array(shifts), 1))
  const far = new THREE.InstancedMesh(
    cards,
    floodlit(
      { map: picture(plan), alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide },
      {
        up: 0.6,
        fade: 9,
        move: {
          declare: `attribute float shift;`,
          uniforms: {},
          run: `vMapUv.x += shift / ${SEATS}.0;`,
        },
      },
    ),
    count,
  )
  matrices.forEach((matrix, i) => far.setMatrixAt(i, matrix))
  far.name = 'crowd'
  far.frustumCulled = false

  const people = solidCrowd(plan)
  const nearLight = new THREE.InstancedBufferAttribute(new Float32Array(SOLID * 3), 3)
  const nearShift = new THREE.InstancedBufferAttribute(new Float32Array(SOLID), 1)
  people.setAttribute('toRoad', nearLight)
  people.setAttribute('shift', nearShift)
  const near = new THREE.InstancedMesh(
    people,
    floodlit(
      { side: THREE.FrontSide },
      {
        up: 0.6,
        fade: 9,
        move: {
          declare: `attribute float shift; attribute vec2 seat; attribute float wave; uniform float clock;`,
          uniforms: { clock },
          run: /* glsl */ `
            transformed.z += (mod(seat.x - shift, ${SEATS}.0) - seat.x) * ${(LENGTH / SEATS).toFixed(3)};
            {
              float own = seat.y * 40.0 + shift + instanceMatrix[3].x;
              // Mostly still. Now and then somebody throws both arms up.
              float cheer = smoothstep(0.72, 0.95, sin(clock * (0.35 + seat.y * 0.4) + own)) * step(0.45, seat.y);
              transformed.y += wave * cheer * (0.72 + 0.09 * sin(clock * 9.0 + own));
              transformed.x += wave * cheer * 0.2;
              transformed.y += 0.05 * cheer * abs(sin(clock * 5.0 + own));
              transformed.x += 0.012 * sin(clock * 0.8 + own);
            }`,
        },
      },
    ),
    SOLID,
  )
  near.name = 'solidCrowd'
  near.count = 0
  near.frustumCulled = false

  const nowhere = new THREE.Matrix4().makeScale(0, 0, 0)
  const middles = matrices.map((matrix) => new THREE.Vector3(5, 0, 0).applyMatrix4(matrix))
  let shown = ''
  return {
    objects: [...inPieces(frame, { range: 700 }), far, near],
    middles,
    update(x, z) {
      const chosen = middles
        .map((middle, i) => [Math.hypot(middle.x - x, middle.z - z), i] as const)
        .filter(([away]) => away < NEAR)
        .sort((a, b) => a[0] - b[0])
        .slice(0, SOLID)
        .map(([, i]) => i)
        .sort((a, b) => a - b)
      const key = chosen.join()
      if (key === shown) return
      for (const i of shown ? shown.split(',').map(Number) : []) far.setMatrixAt(i, matrices[i]!)
      shown = key
      chosen.forEach((i, slot) => {
        far.setMatrixAt(i, nowhere)
        near.setMatrixAt(slot, matrices[i]!)
        nearLight.setXYZ(slot, light[i * 3]!, light[i * 3 + 1]!, light[i * 3 + 2]!)
        nearShift.setX(slot, shifts[i]!)
      })
      near.count = chosen.length
      for (const changed of [far.instanceMatrix, near.instanceMatrix, nearLight, nearShift]) {
        changed.needsUpdate = true
      }
    },
  }
}
