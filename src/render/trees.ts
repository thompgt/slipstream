/**
 * Rain trees, which are what Singapore plants beside its roads.
 *
 * A short trunk, limbs that fork low and reach a long way, and a broad crown in
 * several separate heads. At the race they are lit from one place only, the
 * floodlights across the fence, so the side facing the road is bright green, the top
 * and the back fade into the night, and the next row back is nearly black. The scene's
 * key light knows none of that, so the leaves carry their own light.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { TrackData } from '../track/spline'
import { paintTexture } from './canvas'
import { floodlit, roadLight } from './floodlit'
import { inPieces } from './pieces'
import { random } from './random'
import { offsetPoint, wallAt } from './trackside'

/** Planted as avenues, both sides and evenly, m from the line. */
const AVENUES: readonly (readonly [from: number, to: number, side?: number])[] = [
  [500, 760],
  [905, 1640],
  // Round the memorial park and the cathedral, down Connaught Drive to the river, and
  // along the park by the water.
  [1716, 1856, 1],
  [1924, 2030],
  [2110, 2284, 1],
  [2484, 2682, -1],
  [2690, 2768],
  [3250, 3440],
]

/** Nothing planted here: forecourts, and the view of the Padang. */
const OPEN: readonly (readonly [from: number, to: number, side: number])[] = [
  [2286, 2520, 1],
  [2130, 2484, -1],
  [2850, 2990, 1],
]
const covers = (
  ranges: readonly (readonly [from: number, to: number, side?: number])[],
  at: number,
  side: number,
): boolean => ranges.some(([a, b, only]) => at >= a && at <= b && (only ?? side) === side)

/** The heads of the crown: middle and radius, m. */
const HEADS: readonly (readonly [x: number, y: number, z: number, r: number])[] = [
  [0.2, 9.9, -0.2, 3],
  [3.7, 8.5, 0.7, 2.5],
  [1.3, 8.1, 3.8, 2.6],
  [-2.9, 8.8, 2.7, 2.5],
  [-3.8, 8, -1.2, 2.4],
  [-0.9, 8.6, -3.9, 2.6],
  [2.9, 7.9, -3.1, 2.3],
]
const CARDS = 7

/** A spray of leaves, several to a card. */
const leafTexture = (): THREE.CanvasTexture | null =>
  paintTexture(512, 512, (g) => {
    const dice = random(0x1eaf)
    g.clearRect(0, 0, 512, 512)
    g.scale(2, 2)
    for (let i = 0; i < 1700; i++) {
      // Denser in the middle, so the edge of a card is a ragged one.
      const angle = dice() * Math.PI * 2
      const out = 116 * dice() ** 0.62
      g.save()
      g.translate(128 + Math.cos(angle) * out, 128 + Math.sin(angle) * out)
      g.rotate(dice() * Math.PI * 2)
      const tone = 0.5 + dice() * 0.75
      const dry = dice() * 26
      g.fillStyle = `rgb(${(72 + dry) * tone},${96 * tone},${44 * tone})`
      g.beginPath()
      g.ellipse(0, 0, 4.4, 1.9, 0, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
  })

/** A trunk that forks low, and a limb out to every head of the crown. */
function branches(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const limb = (from: THREE.Vector3, to: THREE.Vector3, thick: number, thin: number): void => {
    const along = to.clone().sub(from)
    const sides = thick > 0.25 ? 7 : 3
    const part = new THREE.CylinderGeometry(thin, thick, along.length(), sides, 1, true)
    part.applyQuaternion(
      new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        along.clone().normalize(),
      ),
    )
    const middle = from.clone().add(to).multiplyScalar(0.5)
    parts.push(part.translate(middle.x, middle.y, middle.z))
  }
  const fork = new THREE.Vector3(0.12, 3.5, 0.05)
  limb(new THREE.Vector3(0, -0.2, 0), fork, 0.42, 0.29)
  for (const [x, y, z] of HEADS) {
    if (y < 8.2) {
      limb(fork, new THREE.Vector3(x, y - 0.2, z), 0.17, 0.05)
      continue
    }
    // Out first and then up, which is the shape of the tree.
    const elbow = new THREE.Vector3(x * 0.5, 3.5 + (y - 3.5) * 0.52, z * 0.5)
    limb(fork, elbow, 0.19, 0.11)
    limb(elbow, new THREE.Vector3(x, y - 0.2, z), 0.11, 0.04)
  }
  return mergeGeometries(parts)
}

/**
 * The crown: cards of leaves over the outside of each head. Their normals point out
 * of the head and not out of the card, so it is lit as one soft mass.
 */
function foliage(): THREE.BufferGeometry {
  const dice = random(0x7ee5)
  const parts: THREE.BufferGeometry[] = []
  const out = new THREE.Vector3()
  for (const [x, y, z, r] of HEADS) {
    for (let i = 0; i < CARDS; i++) {
      const rise = 1 - (1.55 * (i + 0.5)) / CARDS
      const angle = i * 2.39996 + x
      const flat = Math.sqrt(Math.max(0, 1 - rise * rise))
      out.set(Math.cos(angle) * flat, rise, Math.sin(angle) * flat)
      const size = r * (1.2 + dice() * 0.35)
      const card = new THREE.PlaneGeometry(size, size)
      card.rotateZ(dice() * Math.PI * 2)
      // Laid roughly on the surface of the head, but never quite flat to it.
      const lean = out
        .clone()
        .add(new THREE.Vector3(dice() - 0.5, dice() - 0.3, dice() - 0.5).multiplyScalar(0.9))
        .normalize()
      card.applyQuaternion(
        new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), lean),
      )
      const middle = [x + out.x * r * 0.62, y + out.y * r * 0.5, z + out.z * r * 0.62] as const
      card.translate(...middle)
      const position = card.getAttribute('position')
      const normal = card.getAttribute('normal')
      const colours = new Float32Array(position.count * 3)
      for (let v = 0; v < position.count; v++) {
        const [px, py, pz] = [position.getX(v), position.getY(v), position.getZ(v)]
        const n = new THREE.Vector3(px - x, py - y, pz - z).normalize()
        n.add(new THREE.Vector3(px, (py - 6.5) * 0.8, pz).normalize().multiplyScalar(0.7))
        n.normalize()
        normal.setXYZ(v, n.x, n.y, n.z)
        // Darker towards the middle of the tree, where leaves shade leaves.
        const deep = Math.min(1, Math.hypot(px, (py - 7) * 1.3, pz) / 5.2)
        const light = 0.2 + 0.8 * deep * deep
        colours.set([light, light, light], v * 3)
      }
      card.setAttribute('color', new THREE.BufferAttribute(colours, 3))
      parts.push(card)
    }
  }
  return mergeGeometries(parts)
}

export function buildTrees(
  track: TrackData,
  clearance: (x: number, z: number) => number,
  allowed: (x: number, z: number) => boolean,
): THREE.InstancedMesh[] {
  const dice = random(0xb17e)
  const places: { x: number; z: number; scale: number; light: [number, number, number] }[] = []
  for (let i = 0; i < track.samples.length; i += 7) {
    const sample = track.samples[i]!
    for (const side of [-1, 1]) {
      const avenue = covers(AVENUES, sample.distance, side)
      const open = covers(OPEN, sample.distance, side)
      // Two deep, so the gaps between the near ones are filled by the far ones.
      for (const row of [6.8, 18]) {
        const chance = row > 7 ? (avenue ? 0.36 : 0.15) : avenue ? 0.93 : 0.36
        const [roll, wander, grown] = [dice(), dice(), dice()]
        if (roll > chance || open) continue
        const out = row + wander * (avenue && row < 7 ? 1.2 : 7)
        const [x, z] = offsetPoint(sample, wallAt(sample, side) + side * out)
        const clear = clearance(x, z)
        if (clear < 4.5 || !allowed(x, z)) continue
        const strength = 2.1 / (1 + (out / 11) ** 2)
        places.push({
          x,
          z,
          scale: avenue ? 0.98 + grown * 0.3 : 0.72 + grown * 0.5,
          light: roadLight(sample.heading, side, strength),
        })
      }
    }
  }

  const trunks = new THREE.InstancedMesh(branches(), floodlit({ color: 0x5d5044 }), places.length)
  const plain = new Float32Array(trunks.geometry.getAttribute('position').count * 3).fill(0.7)
  trunks.geometry.setAttribute('color', new THREE.BufferAttribute(plain, 3))
  const canopies = new THREE.InstancedMesh(
    foliage(),
    floodlit(
      {
        map: leafTexture(),
        // Thinned by the smoothing samples, not cut at a threshold, so a crown has a
        // ragged edge at any distance.
        alphaToCoverage: true,
        alphaTest: 0.12,
        side: THREE.DoubleSide,
      },
      { up: -0.25, fade: 2.6 },
    ),
    places.length,
  )
  const up = new THREE.Vector3(0, 1, 0)
  const light = new Float32Array(places.length * 3)
  const tint = new THREE.Color()
  places.forEach((tree, i) => {
    const tall = 0.92 + dice() * 0.18
    const matrix = new THREE.Matrix4().compose(
      new THREE.Vector3(tree.x, 0, tree.z),
      new THREE.Quaternion().setFromAxisAngle(up, dice() * Math.PI * 2),
      new THREE.Vector3(tree.scale, tree.scale * tall, tree.scale),
    )
    light.set(tree.light, i * 3)
    trunks.setMatrixAt(i, matrix)
    canopies.setMatrixAt(i, matrix)
    canopies.setColorAt(i, tint.setRGB(0.86 + dice() * 0.3, 0.9 + dice() * 0.2, 0.8 + dice() * 0.2))
  })
  trunks.name = 'treeTrunks'
  canopies.name = 'treeCanopies'
  for (const mesh of [trunks, canopies]) {
    mesh.geometry.setAttribute('toRoad', new THREE.InstancedBufferAttribute(light, 3))
  }
  return [...inPieces(trunks, { range: 220 }), ...inPieces(canopies, { range: 900 })]
}
