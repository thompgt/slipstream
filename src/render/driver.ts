/**
 * The driver's arms, whichever cockpit they are in: red sleeves, and gloves shaped to
 * close round a rim.
 */

import * as THREE from 'three'
import { paintTexture } from './canvas'
import { random } from './random'
import { strut, tinted } from './shapes'

type Add = (geometry: THREE.BufferGeometry, colour: number) => void

/** Collect parts of one colour each, for a material that reads it from the vertices. */
export function shadedInto(parts: THREE.BufferGeometry[]): Add {
  return (geometry, colour) => {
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
}

export interface GloveColours {
  main: number
  dark: number
  light: number
  cuff: number
}

/**
 * A palm, four fingers over the grip and a thumb along the face, holding a rim about
 * 0.138m out from the hub on the given side.
 */
export function addGlove(add: Add, side: -1 | 1, colours: GloveColours): void {
  const palm = new THREE.SphereGeometry(0.036, 16, 12)
  palm.scale(0.72, 1.12, 0.8)
  palm.translate(side * 0.152, 0, -0.006)
  add(palm, colours.main)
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
    add(new THREE.TubeGeometry(finger, 8, 0.0098, 8, false), i % 2 ? colours.main : colours.dark)
  }
  add(strut([side * 0.15, 0.022, -0.026], [side * 0.112, 0.036, -0.021], 0.0098), colours.light)
  const tip = new THREE.SphereGeometry(0.0098, 10, 8)
  tip.translate(side * 0.112, 0.036, -0.021)
  add(tip, colours.light)
  // Cuff.
  add(strut([side * 0.158, -0.012, -0.018], [side * 0.176, -0.036, -0.06], 0.029), colours.cuff)
}

export interface Arms {
  meshes: THREE.Mesh[]
  /** Join the elbow on this side to a wrist. */
  reach: (side: -1 | 1, wrist: THREE.Vector3) => void
  dispose: () => void
}

/** Forearms join a moving hand to a still elbow, so they are posed each frame. */
export function createArms(elbow: THREE.Vector3): Arms {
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
  const meshes = [-1, 1].map((side) => {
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
    mesh.position.set(side * elbow.x, elbow.y, elbow.z)
    return mesh
  })

  const forward = new THREE.Vector3(0, 0, 1)
  const along = new THREE.Vector3()
  return {
    meshes,
    reach(side, wrist) {
      const mesh = meshes[side < 0 ? 0 : 1]!
      along.copy(wrist).sub(mesh.position)
      mesh.scale.z = along.length()
      mesh.quaternion.setFromUnitVectors(forward, along.normalize())
    },
    dispose() {
      cloth?.dispose()
      sleeve.dispose()
    },
  }
}
