/**
 * The drivers' helmets, seen from outside.
 *
 * The designs are drawn from descriptions and photographs of the real ones rather than
 * copied from them, and carry none of their sponsors.
 */

import * as THREE from 'three'
import { paintTexture } from './canvas'
import { CARS } from '../core/cars'

const HELMET = { red: '#c5060f', white: '#efece5', blue: '#8fc9ec' } as const

const WIDTH = 1024
const HEIGHT = 512

/**
 * A design wrapped round a sphere: u runs once around the head, v from crown to chin.
 * u = 0.25 is the face (+z) and u = 0 is the wearer's left.
 */
export interface HelmetDesign {
  draw: () => THREE.CanvasTexture | null
  /** Its main colour, for when there is no canvas to draw on. */
  base: number
}

/** 2026: red above, white below, baby blue between, and 16 on each side. */
export const LECLERC: HelmetDesign = { draw: drawLeclerc, base: 0xc5060f }

/** 1988: yellow, with a green and a blue band round it, each edged in white. */
export const SENNA: HelmetDesign = { draw: drawSenna, base: 0xf2c500 }

function drawSenna(): THREE.CanvasTexture | null {
  return paintTexture(WIDTH, HEIGHT, (g) => {
    g.fillStyle = '#f0c808'
    g.fillRect(0, 0, WIDTH, HEIGHT)
    // Each band starts beside the visor and climbs a little towards the back.
    const band = (colour: string, from: number, to: number): void => {
      g.fillStyle = colour
      g.beginPath()
      const climb = (u: number): number => 0.05 * (0.5 - 0.5 * Math.cos((u - 0.25) * Math.PI * 2))
      for (let i = 0; i <= 64; i++) g.lineTo((i / 64) * WIDTH, HEIGHT * (from - climb(i / 64)))
      for (let i = 64; i >= 0; i--) g.lineTo((i / 64) * WIDTH, HEIGHT * (to - climb(i / 64)))
      g.fill()
    }
    band('#efece5', 0.325, 0.475)
    band('#0c5a34', 0.34, 0.46)
    band('#efece5', 0.585, 0.735)
    band('#12327e', 0.6, 0.72)
  })
}

function drawLeclerc(): THREE.CanvasTexture | null {
  return paintTexture(WIDTH, HEIGHT, (g) => {
    g.fillStyle = HELMET.red
    g.fillRect(0, 0, WIDTH, HEIGHT)

    // The lower half sweeps up towards the back of the head.
    const sweep = (offset: number): void => {
      g.beginPath()
      g.moveTo(0, HEIGHT)
      for (let i = 0; i <= 64; i++) {
        const u = i / 64
        const back = 0.5 - 0.5 * Math.cos((u - 0.25) * Math.PI * 2)
        g.lineTo(u * WIDTH, HEIGHT * (0.62 - 0.14 * back) + offset)
      }
      g.lineTo(WIDTH, HEIGHT)
      g.closePath()
      g.fill()
    }
    g.fillStyle = HELMET.white
    sweep(-26)
    g.fillStyle = HELMET.blue
    sweep(-16)
    g.fillStyle = HELMET.white
    sweep(4)

    // A blue and white stripe over the crown, front to back.
    for (const u of [0.25, 0.75]) {
      g.fillStyle = HELMET.white
      g.fillRect(u * WIDTH - 34, 0, 68, HEIGHT * 0.36)
      g.fillStyle = HELMET.blue
      g.fillRect(u * WIDTH - 20, 0, 40, HEIGHT * 0.36)
    }

    g.textAlign = 'center'
    g.textBaseline = 'middle'
    // On a sphere the whole pattern is mirrored once by the renderer, so the
    // letters are drawn backwards here to come out forwards.
    for (const u of [0.02, 0.48]) {
      g.save()
      g.translate(u * WIDTH, HEIGHT * 0.66)
      g.scale(SPHERE_READS_FORWARD ? 1 : -1, 1)
      g.font = 'italic 900 92px Arial, sans-serif'
      g.fillStyle = HELMET.red
      g.fillText(CARS['ferrari-2026'].number, 0, 0)
      g.restore()
    }
  })
}

/** Three.js spheres read left to right from outside; the renderer mirrors them. */
const SPHERE_READS_FORWARD = false

export interface Helmet {
  mesh: THREE.Group
  dispose: () => void
}

export function buildHelmet(design: HelmetDesign): Helmet {
  const map = design.draw()
  const shell = new THREE.MeshPhysicalMaterial({
    map,
    // Plain without the texture, which only happens in tests.
    color: map ? 0xffffff : design.base,
    roughness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  })
  const visorMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x0a0f18,
    roughness: 0.06,
    metalness: 0.5,
    clearcoat: 1,
  })

  // Longer front to back than it is wide, and drawn in towards the chin.
  const shape = (geometry: THREE.BufferGeometry): THREE.BufferGeometry => {
    const position = geometry.getAttribute('position')
    for (let i = 0; i < position.count; i++) {
      const y = position.getY(i)
      const z = position.getZ(i)
      const low = Math.max(-y / 0.135, 0)
      position.setXYZ(
        i,
        position.getX(i) * (0.94 - low * 0.16),
        y * 1.02,
        z * (1.1 - low * 0.1) + (z > 0 ? low * 0.02 : 0),
      )
    }
    geometry.computeVertexNormals()
    return geometry
  }
  const mesh = new THREE.Group()
  mesh.add(new THREE.Mesh(shape(new THREE.SphereGeometry(0.135, 40, 26)), shell))
  // A band round the front, standing just proud of the shell.
  const visor = shape(
    new THREE.SphereGeometry(0.1375, 28, 8, Math.PI * 0.12, Math.PI * 0.76, 1.22, 0.52),
  )
  mesh.add(new THREE.Mesh(visor, visorMaterial))

  return {
    mesh,
    dispose() {
      map?.dispose()
      shell.dispose()
      visorMaterial.dispose()
    },
  }
}
