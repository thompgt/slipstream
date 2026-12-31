/**
 * What the 2026 driver has in front of them: a wheel with the dash on it, and hands.
 *
 * The dash is the instrument panel of the game, not decoration. From inside the
 * helmet it is where gear, speed, charge and wing mode are read, so it is drawn
 * live from the car's state.
 */

import * as THREE from 'three'
import { BATTERY_CAPACITY, type Car } from '../core/world'
import { addGlove, createArms, shadedInto } from './driver'
import { merged, panel, plate } from './shapes'

/** Wheel hub, in the car's axes, and how far back its face leans. */
const HUB = new THREE.Vector3(0, 0.555, 0.5)
const RAKE = 0.34
/** Radians the wheel turns at full lock. A real one goes further, but past this the
 * upper arm crosses the road from where the camera sits. */
const TURN = 1.15
/** Where each hand holds it, from the hub. */
const GRIP = new THREE.Vector3(0.132, 0.004, -0.02)
const ELBOW = new THREE.Vector3(0.215, 0.43, 0.02)

const SCREEN = { width: 512, height: 320 }
/** The dash redraws this often, Hz. Uploading a texture every frame is not free. */
const REFRESH = 20

const CARBON = 0x141518
const GLOVES = { main: 0x7c0a10, dark: 0x6b080d, light: 0x8c0810, cuff: 0x15151a }

export interface Cockpit {
  group: THREE.Group
  update: (car: Car, dt: number) => void
  dispose: () => void
}

function wheelGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = shadedInto(parts)
  // Face, then the two rims a hand closes round, thicker at the thumb.
  add(plate(0.2, 0.125, 0.022, [0, 0.004, 0.004]), CARBON)
  add(plate(0.15, 0.03, 0.02, [0, 0.076, 0.004]), CARBON)
  add(plate(0.13, 0.03, 0.02, [0, -0.07, 0.004]), CARBON)
  for (const side of [-1, 1]) {
    const grip = new THREE.CatmullRomCurve3(
      [
        [0.075, 0.082, 0.003],
        [0.122, 0.07, -0.002],
        [0.138, 0.02, -0.004],
        [0.134, -0.04, -0.002],
        [0.105, -0.075, 0.002],
        [0.06, -0.078, 0.004],
      ].map(([x, y, z]) => new THREE.Vector3(side * x!, y, z)),
    )
    add(new THREE.TubeGeometry(grip, 24, 0.0145, 10, false), 0x1d1e21)
    // Shift paddles, behind the face.
    add(plate(0.07, 0.045, 0.004, [side * 0.085, 0.022, 0.032]), 0x2b2d31)
  }

  // Buttons and rotaries. Colours pick them apart at a glance; that is their job.
  const button = (x: number, y: number, radius: number, colour: number): void => {
    const cap = new THREE.CylinderGeometry(radius, radius * 1.1, 0.012, 14)
    cap.rotateX(Math.PI / 2)
    cap.translate(x, y, -0.012)
    add(cap, colour)
  }
  const colours = [0x1a4f8f, 0xa37d08, 0x18703a, 0x93301c]
  for (const [i, colour] of colours.entries()) {
    button(-0.091, 0.052 - i * 0.024, 0.0062, colour)
    button(0.091, 0.052 - i * 0.024, 0.0062, colours[3 - i]!)
  }
  button(-0.05, -0.046, 0.0125, 0x2c2f36)
  button(0, -0.05, 0.0125, 0x7a1018)
  button(0.05, -0.046, 0.0125, 0x2c2f36)
  for (const x of [-0.05, 0, 0.05]) {
    add(plate(0.003, 0.012, 0.004, [x, -0.043, -0.019]), 0xe8e6e0)
  }

  addGlove(add, -1, GLOVES)
  addGlove(add, 1, GLOVES)
  return merged(parts)
}

/** The screen itself. Split out from the mesh so it reads as a layout. */
function drawDash(g: CanvasRenderingContext2D, car: Car, blink: boolean): void {
  const { width, height } = SCREEN
  const kph = Math.round(car.telemetry.speed * 3.6)
  g.fillStyle = '#04060a'
  g.fillRect(0, 0, width, height)

  // Shift lights: green, red, blue, and all of them flashing at the top.
  const lit = Math.max(0, Math.min(15, Math.round(((car.rpm - 9200) / 3000) * 15)))
  const over = car.rpm > 12250
  for (let i = 0; i < 15; i++) {
    const colour = i < 5 ? '#18e04a' : i < 10 ? '#ff2a1c' : '#3f7dff'
    g.fillStyle = (over ? blink : i < lit) ? (over ? '#6a9bff' : colour) : '#15181f'
    g.beginPath()
    g.arc(30 + i * 32.3, 24, 11, 0, Math.PI * 2)
    g.fill()
  }

  g.textBaseline = 'alphabetic'
  const write = (text: string, x: number, y: number, size: number, colour: string): void => {
    g.font = `700 ${size}px "Arial Narrow", Arial, sans-serif`
    g.fillStyle = colour
    g.fillText(text, x, y)
  }
  g.textAlign = 'center'
  const refused = car.shiftRefused > 0
  write(`${car.gear}`, 256, 208, 178, refused ? '#ff3b2f' : '#ffffff')
  g.textAlign = 'left'
  write(`${kph}`, 18, 122, 76, '#ffffff')
  write('KM/H', 20, 150, 22, '#8c95a5')
  g.textAlign = 'right'
  write(`${(car.rpm / 1000).toFixed(1)}`, 494, 122, 64, '#ffffff')
  write('RPM', 494, 150, 22, '#8c95a5')

  // Wing mode: what is available, and what is happening.
  const open = car.wings > 0.5
  g.fillStyle = open ? '#18e04a' : car.wingsAllowed ? '#0d3a1b' : '#161a22'
  g.fillRect(18, 170, 128, 44)
  g.textAlign = 'center'
  write(
    open ? 'STRAIGHT' : car.wingsAllowed ? 'READY' : 'CORNER',
    82,
    201,
    25,
    open ? '#031007' : '#c9d2de',
  )

  const deploying = car.electricPower > 1000
  const harvesting = car.electricPower < -1000
  g.fillStyle = car.input.boost ? '#ffb400' : '#161a22'
  g.fillRect(366, 170, 128, 44)
  write(
    car.input.boost ? 'BOOST' : harvesting ? 'CHARGE' : deploying ? 'DEPLOY' : 'COAST',
    430,
    201,
    25,
    car.input.boost ? '#1a1000' : '#c9d2de',
  )

  const charge = car.battery / BATTERY_CAPACITY
  g.fillStyle = '#161a22'
  g.fillRect(18, 240, 476, 44)
  g.fillStyle = harvesting ? '#35c3ff' : charge < 0.15 ? '#ff3b2f' : '#ffd21f'
  g.fillRect(18, 240, 476 * charge, 44)
  g.textAlign = 'left'
  write(`BATTERY ${Math.round(charge * 100)}%`, 28, 272, 28, charge > 0.42 ? '#10131a' : '#ffffff')
  g.textAlign = 'right'
  const aids = `${car.assists.automaticGears ? 'AUTO' : 'MANUAL'}${car.assists.tractionControl ? '  TC' : ''}${car.assists.antiLock ? '  ABS' : ''}`
  write(aids, 494, 311, 20, '#8c95a5')
}

export function buildCockpit(): Cockpit {
  const group = new THREE.Group()

  const wheelMount = new THREE.Group()
  wheelMount.position.copy(HUB)
  // Leaning back, so the face looks up at the driver's eyes.
  wheelMount.rotation.x = RAKE
  const wheel = new THREE.Group()
  wheelMount.add(wheel)
  group.add(wheelMount)

  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 })
  wheel.add(new THREE.Mesh(wheelGeometry(), trim))

  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas')
  const g = canvas?.getContext('2d') ?? null
  let texture: THREE.CanvasTexture | null = null
  if (canvas) {
    canvas.width = SCREEN.width
    canvas.height = SCREEN.height
    texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
  }
  // Unlit: a screen makes its own light.
  const glass = new THREE.MeshBasicMaterial({ map: texture, color: texture ? 0xffffff : 0x05070b })
  wheel.add(new THREE.Mesh(panel([0, 0.022, -0.0085], [0.07, 0, 0], [0, 0.0437, 0]), glass))

  const arms = createArms(ELBOW)
  group.add(...arms.meshes)

  const hand = new THREE.Vector3()
  const forward = new THREE.Vector3(0, 0, 1)
  let turned = 0
  let since = Infinity
  let clock = 0

  const pose = (): void => {
    wheel.rotation.z = turned
    for (const side of [-1, 1] as const) {
      hand.set(side * (GRIP.x + 0.042), GRIP.y - 0.035, GRIP.z - 0.035)
      hand.applyAxisAngle(forward, turned)
      hand.applyEuler(wheelMount.rotation).add(HUB)
      arms.reach(side, hand)
    }
  }
  pose()

  return {
    group,
    update(car, dt) {
      clock += dt
      since += dt
      // Clockwise to the driver, who looks along +z with +x to their right.
      turned = -car.input.steer * TURN
      pose()
      if (g && texture && since > 1 / REFRESH) {
        since = 0
        drawDash(g, car, Math.floor(clock * 14) % 2 === 0)
        texture.needsUpdate = true
      }
    },
    dispose() {
      texture?.dispose()
      trim.dispose()
      glass.dispose()
      arms.dispose()
    },
  }
}
