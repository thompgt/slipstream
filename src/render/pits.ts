/**
 * The pit complex and what crosses the road beside it.
 *
 * The long building with its rolled roof, the garages lit like shop windows, the
 * teams' stands on the pit wall, the gantries, and the expressway that goes over
 * the end of the straight. These are the shapes that say which circuit this is, so
 * they are built as shapes and not as boxes with windows on.
 *
 * The building's place and length, and the expressway's line, are from
 * OpenStreetMap (ODbL). Heights and the section of the roof are from photographs.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { MARINA_BAY_GARAGES, marinaBayPlace } from '../track/circuits/marinaBay'
import { barrierLateral, outerLateral } from '../track/layout'
import type { LonLat } from '../track/survey'
import type { TrackData, TrackSample } from '../track/spline'
import { paintTexture } from './canvas'
import { sampleAt } from './paint'
import { random } from './random'

/** Metres one repeat of the garage and hospitality textures covers: four garages. */
const TILE = 24
/** Height of the garages, the balcony on top of them, and the glass above that, m. */
const GARAGE = 4.8
const GLASS = 12.4

const point = (s: TrackSample, lateral: number): [number, number] => [
  s.x + Math.cos(s.heading) * lateral,
  s.z - Math.sin(s.heading) * lateral,
]

/** A cross-section, metres right of the centreline and up, carried along the road. */
type Section = readonly (readonly [lateral: number, y: number])[]

/**
 * Sweep a section along the lap. Its faces look to the left of the direction the
 * section is listed in, seen from behind.
 */
function sweep(
  track: TrackData,
  from: number,
  to: number,
  section: (s: TrackSample) => Section,
  /** One texture repeat, m, along. Across is 0 to 1 over the whole section. */
  tile = TILE,
): THREE.BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const steps = Math.max(1, Math.round((to - from) / 6))
  for (let i = 0; i <= steps; i++) {
    const at = from + ((to - from) * i) / steps
    const s = sampleAt(track, at)
    const row = section(s)
    const total = row.reduce((sum, p, k) => (k ? sum + span(row[k - 1]!, p) : 0), 0)
    let run = 0
    row.forEach((p, k) => {
      if (k) run += span(row[k - 1]!, p)
      const [x, z] = point(s, p[0])
      positions.push(x, p[1], z)
      uvs.push((at - from) / tile, run / total)
      if (i === steps || k === row.length - 1) return
      const a = i * row.length + k
      const b = a + row.length
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    })
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const span = (a: readonly [number, number], b: readonly [number, number]): number =>
  Math.hypot(a[0] - b[0], a[1] - b[1])

/** Four garages with their doors up. Invented teams: no real one's colours or name. */
const garageTexture = (): THREE.CanvasTexture | null => {
  const texture = paintTexture(2048, 410, (g) => {
    const dice = random(0x9a2a)
    const m = 2048 / TILE
    const top = 410 - 3.7 * m
    ;['#b3161c', '#17469e', '#d9d7d0', '#0f7f6c'].forEach((team, i) => {
      const x = i * 6 * m
      // The back wall, brightest under its strip lights.
      const wall = g.createLinearGradient(0, top, 0, 410)
      wall.addColorStop(0, '#f4f5f2')
      wall.addColorStop(0.7, '#b9bbb9')
      wall.addColorStop(1, '#85878a')
      g.fillStyle = wall
      g.fillRect(x, 0, 6 * m, 410)
      g.fillStyle = team
      g.fillRect(x + 0.6 * m, top + 0.75 * m, 4.8 * m, 1.1 * m)
      g.fillStyle = 'rgba(255,255,255,0.9)'
      g.font = `800 ${0.62 * m}px "Arial Narrow", Arial, sans-serif`
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      if (i === 2) g.fillStyle = '#17191d'
      g.fillText(`${i * 11 + 5}`, x + 3 * m, top + 1.32 * m)
      // Benches, cabinets and screens along the back.
      for (let k = 0; k < 7; k++) {
        const tall = (0.8 + dice() * 0.9) * m
        g.fillStyle =
          k % 3 === 1 ? team : `rgb(${40 + dice() * 50},${44 + dice() * 50},${50 + dice() * 50})`
        g.fillRect(x + (0.6 + k * 0.7) * m, 410 - 0.45 * m - tall, 0.62 * m, tall)
        if (dice() < 0.5) continue
        g.fillStyle = '#a9d4ff'
        g.fillRect(x + (0.68 + k * 0.7) * m, 400 - 0.4 * m - tall, 0.44 * m, 0.27 * m)
      }
      // Floor, and the crew standing on it.
      g.fillStyle = '#6d7073'
      g.fillRect(x, 410 - 0.45 * m, 6 * m, 0.45 * m)
      for (let k = 0; k < 5; k++) {
        const cx = x + (0.9 + dice() * 4.2) * m
        const foot = 410 - (0.05 + dice() * 0.25) * m
        g.fillStyle = dice() < 0.6 ? team : '#22252b'
        g.fillRect(cx - 0.2 * m, foot - 1.45 * m, 0.4 * m, 0.8 * m)
        g.fillStyle = '#1b1d22'
        g.fillRect(cx - 0.17 * m, foot - 0.7 * m, 0.34 * m, 0.7 * m)
        g.fillStyle = '#c89a78'
        g.beginPath()
        g.arc(cx, foot - 1.6 * m, 0.13 * m, 0, 7)
        g.fill()
      }
      // Strip lights.
      g.fillStyle = '#ffffff'
      for (const k of [1, 2.55, 4.1]) g.fillRect(x + k * m, top + 0.2 * m, 0.95 * m, 0.12 * m)
      // The frame round the opening, and the header with the rolled-up door in it.
      g.fillStyle = '#8f9493'
      g.fillRect(x, 0, 6 * m, top)
      g.fillStyle = '#25292d'
      g.fillRect(x, top - 0.12 * m, 6 * m, 0.12 * m)
      g.fillStyle = '#b4b8b6'
      g.fillRect(x - 0.35 * m, 0, 0.7 * m, 410)
      g.fillRect(x + 5.65 * m, 0, 0.35 * m, 410)
      g.fillStyle = '#4c5153'
      g.fillRect(x + 0.35 * m, 0, 0.05 * m, 410)
      g.fillRect(x + 5.6 * m, 0, 0.05 * m, 410)
    })
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** The end wall: cladding, a slot of window, and light washing up it from the paddock. */
const endTexture = (): THREE.CanvasTexture | null => {
  const texture = paintTexture(1024, 768, (g) => {
    const wash = g.createLinearGradient(0, 0, 0, 768)
    wash.addColorStop(0, '#2c3a35')
    wash.addColorStop(0.55, '#4d6158')
    wash.addColorStop(1, '#93a598')
    g.fillStyle = wash
    g.fillRect(0, 0, 1024, 768)
    for (let x = 0; x < 1024; x += 64) {
      g.fillStyle = 'rgba(8,14,12,0.4)'
      g.fillRect(x, 0, 2, 768)
      g.fillStyle = 'rgba(255,255,255,0.07)'
      g.fillRect(x + 2, 0, 2, 768)
    }
    g.fillStyle = 'rgba(8,14,12,0.35)'
    for (let y = 0; y < 768; y += 128) g.fillRect(0, y, 1024, 2)
    // Counted back from the lane: the wall runs from 1024 (the lane) down to 0.
    g.fillStyle = '#151a1b'
    g.fillRect(300, 250, 560, 74)
    g.fillStyle = '#e9d9ae'
    for (let i = 0; i < 9; i++) if (i % 4 !== 2) g.fillRect(306 + i * 62, 256, 54, 62)
    g.fillStyle = '#2a302f'
    for (const x of [360, 700]) g.fillRect(x, 640, 70, 128)
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** Two floors of hospitality behind raked glass, with the guests at it. */
const hospitalityTexture = (): THREE.CanvasTexture | null => {
  const texture = paintTexture(2048, 640, (g) => {
    const dice = random(0x71c3)
    const m = 2048 / TILE
    for (const [y, high] of [
      [0, 320],
      [320, 320],
    ] as const) {
      const room = g.createLinearGradient(0, y, 0, y + high)
      room.addColorStop(0, '#8d8a7c')
      room.addColorStop(0.16, '#c9c2ac')
      room.addColorStop(0.75, '#6f6a5e')
      room.addColorStop(1, '#2c2d2c')
      g.fillStyle = room
      g.fillRect(0, y, 2048, high)
      // Downlights in rows, running back into the room.
      g.fillStyle = '#fffbe9'
      for (let x = 20; x < 2048; x += 64) {
        g.fillRect(x, y + 34, 22, 6)
        g.fillRect(x + 32, y + 52, 14, 4)
      }
      for (let i = 0; i < 74; i++) {
        const x = dice() * 2048
        const tall = 92 + dice() * 26
        const shirt = dice()
        g.fillStyle =
          shirt < 0.35 ? '#e6e3da' : shirt < 0.55 ? '#a3221f' : shirt < 0.8 ? '#23272f' : '#38567f'
        g.beginPath()
        g.ellipse(x, y + high - 30, 17, tall - 30, 0, Math.PI, 0)
        g.fill()
        g.fillStyle = dice() < 0.5 ? '#c39572' : '#8a5f45'
        g.beginPath()
        g.arc(x, y + high - tall - 8, 10, 0, 7)
        g.fill()
      }
      // Balustrade, then the slab.
      g.fillStyle = 'rgba(150,190,178,0.35)'
      g.fillRect(0, y + high - 84, 2048, 56)
      g.fillStyle = '#cdd3cf'
      g.fillRect(0, y + high - 88, 2048, 6)
      g.fillStyle = '#7d8683'
      g.fillRect(0, y + high - 28, 2048, 28)
    }
    // Mullions, every 1.5m, and a heavier one every 6m.
    for (let i = 0; i < 16; i++) {
      const wide = i % 4 ? 7 : 20
      g.fillStyle = i % 4 ? '#5d6b66' : '#aeb7b2'
      g.fillRect(i * 1.5 * m - wide / 2, 0, wide, 640)
    }
    g.fillStyle = '#aeb7b2'
    g.fillRect(2048 - 10, 0, 10, 640)
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

/** A run of advertising for something that does not exist. */
export const bannerTexture = (
  words: string,
  back: string,
  ink: string,
  repeat = 2,
): THREE.CanvasTexture | null => {
  const texture = paintTexture(2048, 128, (g) => {
    g.fillStyle = back
    g.fillRect(0, 0, 2048, 128)
    g.font = '800 84px "Arial Narrow", Arial, sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (let i = 0; i < repeat; i++) {
      const x = ((i + 0.5) * 2048) / repeat
      g.fillStyle = ink
      g.fillText(words, x, 68)
      const half = g.measureText(words).width / 2
      g.fillStyle = '#e8b416'
      for (const side of [-1, 1]) {
        g.beginPath()
        g.moveTo(x + side * (half + 40) - 16, 98)
        g.lineTo(x + side * (half + 40) + 4, 30)
        g.lineTo(x + side * (half + 40) + 24, 30)
        g.lineTo(x + side * (half + 40) + 4, 98)
        g.fill()
      }
    }
  })
  if (texture) texture.wrapS = THREE.RepeatWrapping
  return texture
}

const BLUE = '#12358f'

function buildPitBuilding(track: TrackData): THREE.Object3D[] {
  const [from, to] = MARINA_BAY_GARAGES
  const face = (s: TrackSample): number => -outerLateral(s, -1)
  const glowing = (map: THREE.Texture | null, strength: number): THREE.MeshBasicMaterial => {
    const material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
    material.color.multiplyScalar(strength)
    return material
  }
  const add = (
    name: string,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = name
    return mesh
  }

  const garages = sweep(track, from, to, (s) => [
    [face(s), 0],
    [face(s), GARAGE],
  ])
  // The balcony's edge, which is where the sign is.
  const sign = sweep(track, from, to, (s) => [
    [face(s) + 1.9, GARAGE - 0.05],
    [face(s) + 1.9, GARAGE + 1.05],
  ])
  // The glass leans out over the lane, as it does on the real one.
  const glass = sweep(track, from + 2, to - 2, (s) => [
    [face(s) + 0.2, GARAGE + 0.6],
    [face(s) + 2.4, GLASS],
  ])

  /** Underside of the eaves, round the nose of the roof, and away over the back. */
  const roofline = (s: TrackSample): Section => {
    const f = face(s)
    return [
      [f + 2, GLASS - 0.1],
      [f + 5.2, GLASS + 0.7],
      [f + 5.6, GLASS + 1.4],
      [f + 5.1, GLASS + 2.3],
      [f + 3.4, GLASS + 3.3],
      [f + 0.4, GLASS + 4.1],
      [f - 5, GLASS + 4.5],
      [f - 13, GLASS + 3.9],
      [f - 20, GLASS + 1.6],
      [f - 22, GLASS - 1.5],
      [f - 22.5, 0],
    ]
  }
  // Two ends and three links between, so it is a row of roofs and not one long pipe.
  const shell: THREE.BufferGeometry[] = []
  const ends: THREE.BufferGeometry[] = []
  const cut = (to - from) / 3
  for (let i = 0; i < 3; i++) {
    const [a, b] = [from - 3 + i * cut + (i ? 4 : 0), from + 3 + (i + 1) * cut - (i < 2 ? 4 : 0)]
    shell.push(sweep(track, a, b, roofline))
    for (const end of [a, b]) {
      const s = sampleAt(track, end)
      const shape = new THREE.Shape(
        [[face(s) + 0.2, 0] as const, [face(s) + 0.2, GARAGE] as const, ...roofline(s)].map(
          ([lateral, y]) => new THREE.Vector2(lateral, y),
        ),
      )
      const cap = new THREE.ShapeGeometry(shape)
      const at = cap.getAttribute('position')
      const uv = cap.getAttribute('uv')
      for (let k = 0; k < uv.count; k++) uv.setXY(k, (at.getX(k) - face(s)) / 24, at.getY(k) / 18)
      cap.rotateY(s.heading).translate(s.x, 0, s.z)
      ends.push(cap)
    }
  }
  shell.push(
    // The balcony itself, and the block behind everything.
    sweep(track, from, to, (s) => [
      [face(s), GARAGE - 0.05],
      [face(s) + 1.9, GARAGE - 0.05],
    ]),
    sweep(track, from, to, (s) => [
      [face(s) + 1.9, GARAGE + 1.05],
      [face(s), GARAGE + 1.05],
    ]),
    sweep(track, from, to, (s) => [
      [face(s) - 1, GLASS + 1.6],
      [face(s) - 19, GLASS + 1.4],
    ]),
  )

  const strip = new THREE.MeshBasicMaterial({ color: 0xfff6e6, side: THREE.DoubleSide })
  strip.color.multiplyScalar(5)
  // A lamp every 3m under the eaves, which from the straight is a dotted line.
  const eaves: THREE.BufferGeometry[] = []
  for (let at = from; at <= to; at += 3) {
    const s = sampleAt(track, at)
    const [x, z] = point(s, face(s) + 4.7)
    eaves.push(
      new THREE.PlaneGeometry(0.5, 1.1)
        .rotateX(Math.PI / 2)
        .rotateY(s.heading)
        .translate(x, GLASS + 0.46, z),
    )
  }

  return [
    add('garages', garages, glowing(garageTexture(), 0.62)),
    add('pitSign', sign, glowing(bannerTexture('SLIPSTREAM', '#d9a514', '#14161a', 3), 0.8)),
    add('hospitality', glass, glowing(hospitalityTexture(), 0.5)),
    add(
      'pitRoof',
      mergeGeometries(shell),
      new THREE.MeshStandardMaterial({
        color: 0x6f7d76,
        roughness: 0.42,
        metalness: 0.35,
        side: THREE.DoubleSide,
        emissive: 0x141a18,
      }),
    ),
    add('pitEnds', mergeGeometries(ends), glowing(endTexture(), 0.55)),
    add('eaves', mergeGeometries(eaves), strip),
  ]
}

/** Where each team's engineers sit, on top of the pit wall. */
function buildPitStands(track: TrackData): THREE.Mesh {
  const parts: THREE.BufferGeometry[] = []
  const box = (
    size: [number, number, number],
    at: [number, number, number],
    s: TrackSample,
    hex: number,
  ): void => {
    const part = new THREE.BoxGeometry(...size).translate(...at).toNonIndexed()
    const colour = new THREE.Color(hex)
    const count = part.getAttribute('position').count
    const colours = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) colours.set([colour.r, colour.g, colour.b], i * 3)
    part.setAttribute('color', new THREE.BufferAttribute(colours, 3))
    parts.push(part.rotateY(s.heading).translate(s.x, 0, s.z))
  }
  const teams = [0xa81a1e, 0x1b458f, 0xc9c8c2, 0x127565]
  for (let i = 0, at = -170; at <= 140; at += 28, i++) {
    const s = sampleAt(track, at)
    const back = -(barrierLateral(s.width, s.wallLeft) + 0.95)
    box([1.15, 0.12, 6.2], [back, 1.15, 0], s, 0x33363a)
    box([0.14, 1, 6.2], [back + 0.5, 1.7, 0], s, teams[i % 4]!)
    box([1.5, 0.1, 6.6], [back - 0.05, 3.15, 0], s, 0xd0d0cb)
    for (const z of [-3, 0, 3]) box([0.08, 2, 0.08], [back - 0.5, 2.15, z], s, 0x808488)
    // A row of screens, the only things on it that make their own light.
    for (const z of [-2.2, -1.1, 0, 1.1, 2.2])
      box([0.05, 0.4, 0.9], [back + 0.4, 2.45, z], s, 0x5aa9ff)
  }
  const mesh = new THREE.Mesh(
    mergeGeometries(parts),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }),
  )
  mesh.name = 'pitStands'
  mesh.receiveShadow = true
  return mesh
}

/** Trusses across the road, with a banner on each. The one at the line has the lights. */
function buildGantries(track: TrackData): THREE.Object3D[] {
  const steel: THREE.BufferGeometry[] = []
  const banners: THREE.BufferGeometry[] = []
  const lights: THREE.BufferGeometry[] = []
  for (const at of [-168, 1, 214, 606]) {
    const s = sampleAt(track, at)
    const left = -(barrierLateral(s.width, s.wallLeft) + 0.6)
    const right = barrierLateral(s.width, s.wallRight) + 0.8
    const wide = right - left
    const middle = (left + right) / 2
    const put = (part: THREE.BufferGeometry): THREE.BufferGeometry =>
      part.rotateY(s.heading).translate(s.x, 0, s.z)
    for (const lateral of [left, right]) {
      for (const z of [-0.45, 0.45]) {
        steel.push(put(new THREE.BoxGeometry(0.16, 8.3, 0.16).translate(lateral, 4.15, z)))
      }
    }
    for (const y of [6.7, 8.2]) {
      for (const z of [-0.45, 0.45]) {
        steel.push(put(new THREE.BoxGeometry(wide, 0.12, 0.12).translate(middle, y, z)))
      }
    }
    for (const face of [-1, 1]) {
      const banner = new THREE.PlaneGeometry(wide - 0.5, 1.5)
      // Built facing +z. The scene is mirrored once at its root, so u runs backwards
      // here to read forwards there.
      const uv = banner.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
      if (face < 0) banner.rotateY(Math.PI)
      banners.push(put(banner.translate(middle, 7.45, face * 0.54)))
    }
    if (at !== 1) continue
    for (let i = 0; i < 5; i++) {
      for (const y of [5.75, 6.25]) {
        lights.push(
          put(
            new THREE.CylinderGeometry(0.17, 0.17, 0.1, 12)
              .rotateX(Math.PI / 2)
              .translate((i - 2) * 0.62, y, -0.62),
          ),
        )
      }
    }
    steel.push(put(new THREE.BoxGeometry(3.3, 1.15, 0.2).translate(0, 6, -0.45)))
  }
  const banner = new THREE.MeshBasicMaterial({
    map: bannerTexture('SLIPSTREAM', BLUE, '#f2f1ec'),
    side: THREE.FrontSide,
  })
  banner.color.multiplyScalar(0.85)
  const red = new THREE.MeshBasicMaterial({ color: 0xff1408 })
  red.color.multiplyScalar(3)
  const named = (name: string, mesh: THREE.Mesh): THREE.Mesh => {
    mesh.name = name
    return mesh
  }
  return [
    named(
      'gantries',
      new THREE.Mesh(
        mergeGeometries(steel),
        new THREE.MeshStandardMaterial({ color: 0x5f6468, roughness: 0.5, metalness: 0.5 }),
      ),
    ),
    named('gantryBanners', new THREE.Mesh(mergeGeometries(banners), banner)),
    named('startLights', new THREE.Mesh(mergeGeometries(lights), red)),
  ]
}

/** The East Coast Parkway, east to west, where it rides over the circuit. */
const EXPRESSWAY: readonly LonLat[] = [
  [103.8744, 1.29605],
  [103.87033, 1.29519],
  [103.86595, 1.29425],
  [103.86421, 1.29387],
  [103.86369, 1.29376],
  [103.86344, 1.29367],
  [103.86299, 1.29345],
  [103.86262, 1.29318],
  [103.86229, 1.29283],
  [103.86205, 1.2925],
  [103.86188, 1.2921],
  [103.86178, 1.2916],
  [103.86171, 1.2906],
  [103.8617, 1.289],
  [103.8617, 1.2872],
]
const DECK = { half: 15, underside: 12, depth: 2.4 } as const

export const expresswayPath = (): THREE.Vector3[] => {
  const curve = new THREE.CatmullRomCurve3(
    EXPRESSWAY.map((at) => {
      const { x, z } = marinaBayPlace(at)
      return new THREE.Vector3(x, 0, z)
    }),
  )
  return curve.getSpacedPoints(90)
}

/** @param clearance How far a point is outside the circuit: piers stand clear of it. */
function buildExpressway(clearance: (x: number, z: number) => number): THREE.Object3D[] {
  const path = expresswayPath()
  const { half, underside, depth } = DECK
  // Tapered soffit, edge beam, parapet, road.
  const girders = [-0.8, -0.4, 0, 0.4, 0.8].flatMap((at) => [
    [at * half + 1.1, underside + 1.3] as const,
    [at * half + 0.6, underside] as const,
    [at * half - 0.6, underside] as const,
    [at * half - 1.1, underside + 1.3] as const,
  ])
  const section = [
    [-half, underside + 1.3],
    [-half, underside + depth + 1],
    [-half + 0.3, underside + depth + 1],
    [-half + 0.3, underside + depth],
    [half - 0.3, underside + depth],
    [half - 0.3, underside + depth + 1],
    [half, underside + depth + 1],
    [half, underside + 1.3],
    ...girders.reverse().map(([across, y]) => [across, y] as const),
    [-half, underside + 1.3],
  ] as const
  const parts: THREE.BufferGeometry[] = []
  const lamps: number[] = []
  const positions: number[] = []
  const indices: number[] = []
  path.forEach((at, i) => {
    const way = path[Math.min(i + 1, path.length - 1)]!.clone().sub(path[Math.max(i - 1, 0)]!)
    way.normalize()
    // Each strip has its own two rows of vertices, so the edges stay edges.
    for (let k = 0; k + 1 < section.length; k++) {
      for (const [across, y] of [section[k]!, section[k + 1]!]) {
        positions.push(at.x + way.z * across, y, at.z - way.x * across)
      }
      if (i + 1 === path.length) continue
      const a = (i * (section.length - 1) + k) * 2
      const b = a + (section.length - 1) * 2
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
    if (i % 2 === 0) lamps.push(at.x, underside + depth + 9, at.z)
    // Piers: two legs opening towards the deck, wherever there is room for them.
    if (i % 3 !== 0 || clearance(at.x, at.z) < 9) return
    for (const side of [-1, 1]) {
      const foot = new THREE.Vector3(at.x + way.z * side * 2.2, 0, at.z - way.x * side * 2.2)
      const head = new THREE.Vector3(
        at.x + way.z * side * 8.5,
        underside + 0.7,
        at.z - way.x * side * 8.5,
      )
      const leg = head.clone().sub(foot)
      parts.push(
        new THREE.CylinderGeometry(1.15, 0.9, leg.length(), 4, 1, true)
          .applyQuaternion(
            new THREE.Quaternion().setFromUnitVectors(
              new THREE.Vector3(0, 1, 0),
              leg.clone().normalize(),
            ),
          )
          .translate((foot.x + head.x) / 2, (foot.y + head.y) / 2, (foot.z + head.z) / 2),
      )
    }
  })
  const deck = new THREE.BufferGeometry()
  deck.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  deck.setIndex(indices)
  deck.computeVertexNormals()
  for (const part of parts) part.deleteAttribute('uv')
  const mesh = new THREE.Mesh(
    mergeGeometries([deck, ...parts]),
    new THREE.MeshStandardMaterial({
      color: 0x8b877e,
      roughness: 0.9,
      side: THREE.DoubleSide,
      // The circuit lights it from underneath.
      emissive: 0x3b3833,
    }),
  )
  mesh.name = 'expressway'
  const lights = new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lamps, 3)),
    new THREE.PointsMaterial({ color: 0xffb45e, size: 1.5, fog: false }),
  )
  lights.material.color.multiplyScalar(3)
  lights.name = 'expresswayLamps'
  return [mesh, lights]
}

export function buildPits(
  track: TrackData,
  clearance: (x: number, z: number) => number,
): THREE.Object3D[] {
  return [
    ...buildPitBuilding(track),
    buildPitStands(track),
    ...buildGantries(track),
    ...buildExpressway(clearance),
  ]
}
