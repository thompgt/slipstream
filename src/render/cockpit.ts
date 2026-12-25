/**
 * What the driver has in front of them: a wheel with the dash on it, and hands.
 *
 * The dash is the instrument panel of the game, not decoration. From inside the
 * helmet it is where gear, speed, charge and wing mode are read, so it is drawn
 * live from the car's state.
 */

import * as THREE from 'three'
import { BATTERY_CAPACITY, type Car } from '../core/world'
import { paintTexture } from './canvas'
import { random } from './random'
import { merged, panel, plate, strut, tinted } from './shapes'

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
const GLOVE = 0x7c0a10

export interface Cockpit {
  group: THREE.Group
  update: (car: Car, dt: number) => void
  dispose: () => void
}

function wheelGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = (geometry: THREE.BufferGeometry, colour: number): void => {
    // Darker on whatever faces away from the driver and the sky, into the footwell.
    const part = tinted(geometry, colour)
    const normal = part.getAttribute('normal')
    const shades = part.getAttribute('color')
    for (let i = 0; i < normal.count; i++) {
      const open = Math.max(0, normal.getY(i) * 0.6 - normal.getZ(i) * 0.8)
      const light = 0.3 + 0.7 * open
      shades.setXYZ(i, shades.getX(i) * light, shades.getY(i) * light, shades.getZ(i) * light)
    }
    parts.push(part)
  }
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

  // Gloves: a palm, four fingers over the grip and a thumb along the face.
  for (const side of [-1, 1]) {
    const palm = new THREE.SphereGeometry(0.036, 16, 12)
    palm.scale(0.72, 1.12, 0.8)
    palm.translate(side * 0.152, 0, -0.006)
    add(palm, GLOVE)
    for (let i = 0; i < 4; i++) {
      const y = 0.032 - i * 0.0205
      const finger = new THREE.CatmullRomCurve3(
        [
          [0.158, y, 0.012],
          [0.142, y + 0.002, 0.027],
          [0.12, y + 0.003, 0.022],
          [0.112, y + 0.002, 0.008],
        ].map(([x, h, z]) => new THREE.Vector3(side * x!, h, z)),
      )
      add(new THREE.TubeGeometry(finger, 8, 0.0098, 8, false), i % 2 ? GLOVE : 0x6b080d)
    }
    add(strut([side * 0.15, 0.022, -0.026], [side * 0.112, 0.036, -0.021], 0.0098), 0x8c0810)
    const tip = new THREE.SphereGeometry(0.0098, 10, 8)
    tip.translate(side * 0.112, 0.036, -0.021)
    add(tip, 0x8c0810)
    // Cuff.
    add(strut([side * 0.158, -0.012, -0.018], [side * 0.176, -0.036, -0.06], 0.029), 0x15151a)
  }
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

  // Forearms join a moving hand to a still elbow, so they are posed each frame.
  const cloth = paintTexture(256, 256, (c) => {
    const dice = random(0x5e3a)
    c.fillStyle = '#6f0a10'
    c.fillRect(0, 0, 256, 256)
    // Knit, then the folds a sleeve falls into, then the seam and its stitching.
    for (let y = 0; y < 256; y += 3) {
      c.fillStyle = `rgba(0,0,0,${0.12 + dice() * 0.12})`
      c.fillRect(0, y, 256, 1)
    }
    for (let i = 0; i < 16; i++) {
      const y = dice() * 256
      const fold = c.createLinearGradient(0, y - 11, 0, y + 11)
      fold.addColorStop(0, 'rgba(0,0,0,0)')
      fold.addColorStop(0.45, 'rgba(0,0,0,0.42)')
      fold.addColorStop(0.6, 'rgba(255,150,140,0.12)')
      fold.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = fold
      c.save()
      c.translate(128, y)
      c.rotate((dice() - 0.5) * 0.5)
      c.translate(-128, -y)
      c.fillRect(dice() * 120 - 20, y - 11, 90 + dice() * 140, 22)
      c.restore()
    }
    c.fillStyle = 'rgba(0,0,0,0.5)'
    c.fillRect(126, 0, 2, 256)
    c.fillStyle = '#b9b5ac'
    c.fillRect(176, 0, 9, 256)
  })
  const sleeve = new THREE.MeshStandardMaterial({
    map: cloth,
    color: cloth ? 0xffffff : 0x6f0a10,
    roughness: 0.95,
    envMapIntensity: 0.4,
  })
  const arms = [-1, 1].map((side) => {
    const geometry = new THREE.CylinderGeometry(0.031, 0.047, 1, 14, 8, true)
    const position = geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
      const loose = 1 + 0.07 * Math.sin(y * 21 + x * 40) * Math.cos(z * 45 + y * 9)
      position.setXYZ(i, x * loose, y, z * loose)
    }
    geometry.computeVertexNormals()
    // Lying along +z from the origin, which is what `lookAt` aims.
    geometry.translate(0, 0.5, 0)
    geometry.rotateX(Math.PI / 2)
    const mesh = new THREE.Mesh(geometry, sleeve)
    mesh.position.set(side * ELBOW.x, ELBOW.y, ELBOW.z)
    group.add(mesh)
    return { side, mesh }
  })

  const hand = new THREE.Vector3()
  const forward = new THREE.Vector3(0, 0, 1)
  const reach = new THREE.Vector3()
  let turned = 0
  let since = Infinity
  let clock = 0

  const pose = (): void => {
    wheel.rotation.z = turned
    for (const { side, mesh } of arms) {
      hand.set(side * (GRIP.x + 0.042), GRIP.y - 0.035, GRIP.z - 0.035)
      hand.applyAxisAngle(forward, turned)
      hand.applyEuler(wheelMount.rotation).add(HUB)
      reach.copy(hand).sub(mesh.position)
      mesh.scale.z = reach.length()
      mesh.quaternion.setFromUnitVectors(forward, reach.normalize())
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
      cloth?.dispose()
      sleeve.dispose()
    },
  }
}
