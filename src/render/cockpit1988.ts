/**
 * What the 1988 driver has in front of them: a round suede wheel, two dials behind it,
 * and a gear lever by the right knee.
 *
 * The rev counter and boost gauge are the instruments. Boost is what the driver is
 * really waiting for out of a slow corner, so it is a needle and not a number. The
 * small display over them, with the gear and speed, is there for the player: the real
 * car left the gear to the driver's memory.
 */

import * as THREE from 'three'
import type { Car } from '../core/world'
import { approach } from './carMotion'
import type { Cockpit } from './cockpit'
import { addGlove, createArms, shadedInto } from './driver'
import { merged, panel, plate, strut } from './shapes'

/** Wheel hub, in the car's axes, and how far back its face leans. */
const HUB = new THREE.Vector3(0, 0.515, 0.47)
const RAKE = 0.3
const RIM = 0.13
/** Radians the wheel turns at full lock. */
const TURN = 1.15
/** The gloves are shaped round a grip this far from the hub. */
const GLOVE_GRIP = 0.138
/** From the middle of a grip to the wrist, on the right. */
const WRIST = new THREE.Vector3(0.036, -0.031, -0.055)
const ELBOW = new THREE.Vector3(0.205, 0.41, 0.0)
/** The knob on the gear lever. */
const KNOB = new THREE.Vector3(0.205, 0.468, 0.37)
/** 1/s: how fast the hand goes to the lever, and comes back. */
const GRAB = { out: 22, back: 11 }

const GLOVES = { main: 0x7c0a10, dark: 0x6b080d, light: 0x8c0810, cuff: 0x15151a }

const SUEDE = 0x232326
const ALLOY = 0x0f1012

/** The dials and the display, on one sheet. */
const SHEET = { width: 1024, height: 640 }
const DISPLAY = { top: 0, height: 170 }
const DIALS = {
  revs: { x: 330, y: 410, radius: 205, most: 14 },
  boost: { x: 765, y: 430, radius: 170, most: 3 },
} as const
/** Absolute pressure at full boost, bar: the 1988 limit. */
const FULL_BOOST = 2.5
/** Where the needle stops, clockwise from the bottom, radians. */
const SWEEP = { from: 0.8, to: Math.PI * 2 - 0.8 }
/** The dials redraw this often, Hz. Uploading a texture every frame is not free. */
const REFRESH = 30

/** Radians clockwise from the bottom of the dial. */
const needleAt = (value: number, most: number): number =>
  SWEEP.from + (SWEEP.to - SWEEP.from) * Math.min(Math.max(value / most, 0), 1)

function wheelGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = shadedInto(parts)
  add(new THREE.TorusGeometry(RIM, 0.0155, 12, 48), SUEDE)
  // Three flat spokes, and the boss they meet at.
  for (const angle of [0, Math.PI, -Math.PI / 2]) {
    const spoke = new THREE.BoxGeometry(RIM - 0.02, 0.03, 0.005)
    spoke.translate((RIM + 0.02) / 2, 0, 0.004)
    add(spoke.rotateZ(angle), ALLOY)
  }
  add(new THREE.CylinderGeometry(0.034, 0.034, 0.014, 24).rotateX(Math.PI / 2), ALLOY)
  for (let i = 0; i < 6; i++) {
    const bolt = new THREE.CylinderGeometry(0.0032, 0.0032, 0.004, 6).rotateX(Math.PI / 2)
    const at = (i / 6) * Math.PI * 2
    add(bolt.translate(Math.cos(at) * 0.025, Math.sin(at) * 0.025, -0.009), 0x9a9da3)
  }
  // Two buttons under the thumbs.
  for (const [x, colour] of [
    [-0.062, 0xa01410],
    [0.062, 0x1d8a78],
  ] as const) {
    const button = new THREE.CylinderGeometry(0.0065, 0.0065, 0.014, 12).rotateX(Math.PI / 2)
    add(button.translate(x, 0.004, -0.006), colour)
  }
  const left: THREE.BufferGeometry[] = []
  addGlove(shadedInto(left), -1, GLOVES)
  for (const part of left) parts.push(part.translate(GLOVE_GRIP - RIM, 0, 0))
  return merged(parts)
}

/** The right hand, about the point it grips, so it can let go of the wheel. */
function rightHand(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  addGlove(shadedInto(parts), 1, GLOVES)
  return merged(parts).translate(-GLOVE_GRIP, 0, 0)
}

/** Everything in there that does not move. */
function dashGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const add = shadedInto(parts)
  // The binnacle, its hood, and the panels either side.
  add(plate(0.25, 0.19, 0.03, [0, 0.585, 0.589]), 0x141416)
  add(plate(0.2, 0.008, 0.07, [0, 0.683, 0.556]), 0x1a1a1d)
  for (const side of [-1, 1]) {
    add(plate(0.008, 0.045, 0.07, [side * 0.1, 0.661, 0.556]), 0x1a1a1d)
    add(plate(0.1, 0.12, 0.02, [side * 0.17, 0.5, 0.57]), 0x101012)
  }
  // Switches and knobs: brake balance, boost, ignition, pumps.
  for (const [x, y, radius, colour] of [
    [-0.155, 0.535, 0.011, 0x8c1c14],
    [-0.185, 0.505, 0.009, 0x1d8a78],
    [-0.15, 0.49, 0.008, 0x3a3c41],
    [0.155, 0.535, 0.011, 0x3a3c41],
    [0.185, 0.505, 0.009, 0xb08a14],
    [0.15, 0.49, 0.008, 0x3a3c41],
  ] as const) {
    const knob = new THREE.CylinderGeometry(radius, radius, 0.022, 14).rotateX(Math.PI / 2)
    add(knob.translate(x, y, 0.55), colour)
  }
  // The column, and the gear lever on its rod.
  add(strut([0, 0.518, 0.482], [0, 0.46, 0.66], 0.016), 0x2a2b2e)
  add(strut([0.215, 0.36, 0.35], [KNOB.x, KNOB.y, KNOB.z], 0.006), 0xa9acb2)
  add(new THREE.SphereGeometry(0.018, 14, 10).translate(KNOB.x, KNOB.y, KNOB.z), 0x0d0d0f)
  add(strut([0.235, 0.36, -0.1], [0.215, 0.36, 0.35], 0.008), 0x6d7076)
  return merged(parts)
}

/** The two faces the sheet goes on: the display over the rim, the dials through it. */
function faceGeometry(): THREE.BufferGeometry {
  const face = (y: number, half: [number, number], top: number, height: number) => {
    const geometry = panel([0, y, 0.571], [half[0], 0, 0], [0, half[1], 0])
    const uv = geometry.getAttribute('uv')
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, 1 - (top + (1 - uv.getY(i)) * height) / SHEET.height)
    }
    return geometry
  }
  return merged([
    face(0.661, [0.092, 0.0153], DISPLAY.top, DISPLAY.height),
    face(0.551, [0.11, 0.0505], DISPLAY.height, SHEET.height - DISPLAY.height),
  ])
}

const FONT = '"Arial Narrow", Arial, sans-serif'

/** The parts of the dials that never change, drawn once. */
function drawFaces(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#0b0b0c'
  g.fillRect(0, 0, SHEET.width, SHEET.height)
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  for (const [name, dial] of Object.entries(DIALS)) {
    const { x, y, radius, most } = dial
    const revs = name === 'revs'
    g.beginPath()
    g.arc(x, y, radius, 0, Math.PI * 2)
    g.fillStyle = '#060607'
    g.fill()
    g.lineWidth = 9
    g.strokeStyle = '#4a4c50'
    g.stroke()
    const step = revs ? 1 : 0.25
    for (let value = 0; value <= most; value += step) {
      const at = needleAt(value, most)
      const [dx, dy] = [-Math.sin(at), Math.cos(at)]
      const long = revs ? value % 2 === 0 : value % 1 === 0
      const over = revs ? value >= 13 : value > FULL_BOOST
      g.strokeStyle = over ? '#ff3a22' : '#e7c51e'
      g.lineWidth = long ? 9 : 5
      g.beginPath()
      g.moveTo(x + dx * (radius - 14), y + dy * (radius - 14))
      g.lineTo(x + dx * (radius - (long ? 46 : 34)), y + dy * (radius - (long ? 46 : 34)))
      g.stroke()
      if (!long) continue
      g.fillStyle = over ? '#ff3a22' : '#f2d437'
      g.font = `700 ${revs ? 46 : 50}px ${FONT}`
      g.fillText(`${value}`, x + dx * (radius - 78), y + dy * (radius - 78))
    }
    g.fillStyle = '#b9a02a'
    g.font = `700 26px ${FONT}`
    g.fillText(revs ? 'RPM x1000' : 'BAR', x, y + radius * 0.62)
  }
}

function drawNeedle(
  g: CanvasRenderingContext2D,
  dial: (typeof DIALS)[keyof typeof DIALS],
  value: number,
): void {
  const at = needleAt(value, dial.most)
  g.save()
  g.translate(dial.x, dial.y)
  g.rotate(at)
  g.fillStyle = '#ff5a1f'
  g.beginPath()
  g.moveTo(-9, -34)
  g.lineTo(9, -34)
  g.lineTo(3, dial.radius - 30)
  g.lineTo(-3, dial.radius - 30)
  g.fill()
  g.beginPath()
  g.arc(0, 0, 21, 0, Math.PI * 2)
  g.fillStyle = '#2b2c30'
  g.fill()
  g.restore()
}

function drawDash(g: CanvasRenderingContext2D, faces: HTMLCanvasElement, car: Car): void {
  g.drawImage(faces, 0, 0)
  drawNeedle(g, DIALS.revs, car.rpm / 1000)
  // Off boost the manifold sits at the pressure of the air outside.
  drawNeedle(g, DIALS.boost, 1 + (FULL_BOOST - 1) * car.turboBoost)

  // The display: grey-green liquid crystal, which goes red-lit on a refused downshift.
  const refused = car.shiftRefused > 0
  g.fillStyle = refused ? '#c23a22' : '#8d9a78'
  g.fillRect(14, 14, SHEET.width - 28, DISPLAY.height - 28)
  g.fillStyle = '#12150d'
  g.textBaseline = 'middle'
  const y = DISPLAY.height / 2 + 6
  const write = (text: string, x: number, size: number, align: CanvasTextAlign): void => {
    g.font = `700 ${size}px ${FONT}`
    g.textAlign = align
    g.fillText(text, x, y)
  }
  write(`${Math.round(car.telemetry.speed * 3.6)}`, 250, 138, 'right')
  write('KM/H', 268, 48, 'left')
  write(`${car.gear}`, 520, 146, 'center')
  const aids = [
    car.assists.automaticGears ? 'AUTO' : 'MANUAL',
    car.assists.tractionControl ? 'TC' : '',
    car.assists.antiLock ? 'ABS' : '',
  ]
  write(aids.filter(Boolean).join('  '), 990, 52, 'right')
}

export function buildCockpit1988(): Cockpit {
  const group = new THREE.Group()
  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })

  const wheelMount = new THREE.Group()
  wheelMount.position.copy(HUB)
  wheelMount.rotation.x = RAKE
  const wheel = new THREE.Mesh(wheelGeometry(), trim)
  wheelMount.add(wheel)
  const right = new THREE.Mesh(rightHand(), trim)
  group.add(wheelMount, right, new THREE.Mesh(dashGeometry(), trim))

  const context = (): CanvasRenderingContext2D | null => {
    if (typeof document === 'undefined') return null
    const canvas = document.createElement('canvas')
    canvas.width = SHEET.width
    canvas.height = SHEET.height
    return canvas.getContext('2d')
  }
  const faces = context()
  if (faces) drawFaces(faces)
  const g = context()
  let texture: THREE.CanvasTexture | null = null
  if (g) {
    texture = new THREE.CanvasTexture(g.canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
  }
  // Unlit, as the 2026 screen is: these are lit from behind at night.
  const glass = new THREE.MeshBasicMaterial({ map: texture, color: texture ? 0xffffff : 0x05070b })
  group.add(new THREE.Mesh(faceGeometry(), glass))

  const arms = createArms(ELBOW)
  group.add(...arms.meshes)

  const mount = new THREE.Quaternion().setFromEuler(wheelMount.rotation)
  const forward = new THREE.Vector3(0, 0, 1)
  const turn = new THREE.Quaternion()
  const onWheel = new THREE.Quaternion()
  // Palm down over the knob.
  const onLever = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0, 1.1))
  const hold = new THREE.Vector3()
  const wrist = new THREE.Vector3()
  let turned = 0
  /** 0 with the right hand on the wheel, 1 with it on the lever. */
  let grabbed = 0
  let since = Infinity

  const pose = (): void => {
    wheel.rotation.z = turned
    turn.setFromAxisAngle(forward, turned)
    onWheel.copy(mount).multiply(turn)

    wrist
      .set(-RIM - WRIST.x, WRIST.y, WRIST.z)
      .applyQuaternion(onWheel)
      .add(HUB)
    arms.reach(-1, wrist)

    hold.set(RIM, 0, 0).applyQuaternion(onWheel).add(HUB)
    right.position.copy(hold).lerp(KNOB, grabbed)
    right.quaternion.copy(onWheel).slerp(onLever, grabbed)
    wrist.copy(WRIST).applyQuaternion(right.quaternion).add(right.position)
    arms.reach(1, wrist)
  }
  pose()

  return {
    group,
    update(car, dt) {
      since += dt
      // Clockwise to the driver, who looks along +z with +x to their right.
      turned = -car.input.steer * TURN
      const shifting = car.shiftTimer > 0
      grabbed = approach(grabbed, shifting ? 1 : 0, shifting ? GRAB.out : GRAB.back, dt)
      pose()
      if (g && faces && texture && since > 1 / REFRESH) {
        since = 0
        drawDash(g, faces.canvas, car)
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
