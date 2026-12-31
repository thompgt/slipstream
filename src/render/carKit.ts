/**
 * What every car is built out of, and what a car has to supply to be built.
 *
 * A car is a `CarModel`: its dimensions, its shapes, its colours, and where its
 * cameras are. `carMesh.ts` turns one into something drawable. Whatever two cars would
 * otherwise both write out is here instead.
 */

import * as THREE from 'three'
import type { CameraRig } from './cameras'
import type { ContactShadow } from './carShade'
import type { Cockpit } from './cockpit'
import type { Helmet } from './helmet'
import { loft, panel, type Station } from './shapes'
import type { TyreStyle } from './tyres'

/** Metres, with z = 0 somewhere near the driver and +z forward. */
export interface CarDimensions {
  length: number
  width: number
  /** To the tallest point. */
  height: number
  wheelbase: number
  /** z of the front and rear axle lines. Their gap is the wheelbase. */
  frontAxle: number
  rearAxle: number
  /** z of the front wing's leading edge, and of the rear wing's trailing edge. */
  noseTip: number
  tail: number
  /** Wheel centres, x. Half the track. */
  frontWheel: number
  rearWheel: number
  rimRadius: number
  frontTyreRadius: number
  rearTyreRadius: number
  frontTyreWidth: number
  rearTyreWidth: number
}

/** A wing element that moves, about its hinge. */
export interface Flap {
  hinge: [number, number, number]
  elements: Station[][]
  /** Radians it turns between closed and open. */
  travel: number
}

/** The spokes of a wheel, both faces. */
export interface RimStyle {
  spokes: number
  /** Width of one spoke, m. */
  spokeWidth: number
  /** Radians the second of each pair leans towards the first. 0 spaces them evenly. */
  pairing: number
  /** The nut in the middle. */
  nut: number
}

type Colour = readonly [number, number, number]

export interface CarModel {
  dimensions: CarDimensions
  /** The driver's eyes, in the car's axes. */
  eye: { readonly x: number; readonly y: number; readonly z: number }
  /** The cameras bolted to this car. The chase camera follows any of them. */
  onboard: { tcam: CameraRig; cockpit: CameraRig }
  /** The strip along the top of the visor, and the line under it. Linear RGB. */
  visor: { band: Colour; line: Colour }
  contact: ContactShadow
  tyre: TyreStyle
  rim: RimStyle
  /** Everything that never moves, sorted by what it is made of. */
  bodywork: (bucket: Bucket) => void
  livery: () => THREE.CanvasTexture | null
  /**
   * Where each point of the paint is on the livery. Null projects it from the side:
   * across is tail to nose and up is height. Three corners to a triangle, unshared.
   */
  wrap: ((paint: THREE.BufferGeometry) => void) | null
  /** One sheet of lettering, `LETTERING` in size, and the labels cut from it. */
  lettering: () => THREE.CanvasTexture | null
  labels: (paint: THREE.Mesh) => THREE.BufferGeometry[]
  flaps: Flap[]
  /** The red light at the back. */
  rainLight: () => THREE.BufferGeometry
  /** A tinted windscreen, for the cars that have one. */
  screen: (() => THREE.BufferGeometry) | null
  /** The halo's front leg, for the cars that have one. */
  pillar: (() => THREE.BufferGeometry) | null
  cockpit: () => Cockpit
  helmet: () => Helmet
  /** The middle of the driver's head. */
  head: [number, number, number]
}

export type MaterialName = 'paint' | 'carbon' | 'metal' | 'shadowed'
export type Bucket = Record<MaterialName, THREE.BufferGeometry[]>

/** Size of a sheet of lettering, in pixels. */
export const LETTERING = { width: 1024, height: 512 }

/** A hole: a short dark plug set just proud of the surface it is cut in. */
export const mouth = (z: number, x: number, half: number, low: number, high: number) =>
  loft(
    [
      { z: z + 0.006, centreX: x, halfWidth: half, bottom: low, top: high, squareness: 3.4 },
      { z: z - 0.05, centreX: x, halfWidth: half, bottom: low, top: high, squareness: 3.4 },
    ],
    20,
  )

/**
 * Hang a part between the car and a wheel. Its inner end stays on the body and its outer
 * end goes where the wheel goes, so an arm pivots and is not simply carried along.
 *
 * @param corner Front left, front right, rear left, rear right.
 * @param inner Distance from the middle of the car to the pivot, and `hub` to the wheel, m.
 */
export function hung(
  part: THREE.BufferGeometry,
  corner: number,
  inner: number,
  hub: number,
): THREE.BufferGeometry {
  const position = part.getAttribute('position')
  const hang = new Float32Array(position.count * 2)
  for (let i = 0; i < position.count; i++) {
    const out = (Math.abs(position.getX(i)) - inner) / (hub - inner)
    hang.set([corner, Math.min(Math.max(out, 0), 1)], i * 2)
  }
  part.setAttribute('hang', new THREE.BufferAttribute(hang, 2))
  return part
}

/** One cross-section of a wing, for `foil`. */
export const station = (
  x: number,
  y: number,
  z: number,
  chord: number,
  angle: number,
): Station => ({
  x,
  y,
  z,
  chord,
  angle,
})

/** The triangles of `surface` that `label` could land on. A ray tests every one. */
function nearby(surface: THREE.Mesh, label: THREE.BufferGeometry): THREE.Mesh {
  const reach = new THREE.Box3()
    .setFromBufferAttribute(label.getAttribute('position') as THREE.BufferAttribute)
    .expandByScalar(0.3)
  const position = surface.geometry.getAttribute('position') as THREE.BufferAttribute
  const triangle = new THREE.Triangle()
  const kept: number[] = []
  for (let i = 0; i < position.count; i += 3) {
    triangle.setFromAttributeAndIndices(position, i, i + 1, i + 2)
    if (reach.intersectsTriangle(triangle)) kept.push(i, i + 1, i + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setIndex(kept)
  return new THREE.Mesh(geometry, surface.material)
}

/**
 * Lay a label on the bodywork by dropping each point of it onto the surface.
 * A flat one floats off a curved sidepod at its ends and sinks in at its middle.
 */
export function label(
  sheet: readonly [number, number, number, number],
  surface: THREE.Mesh,
  ...where: Parameters<typeof panel>
): THREE.BufferGeometry {
  const geometry = panel(where[0], where[1], where[2], [10, 4])
  const uv = geometry.getAttribute('uv')
  const [left, top, width, height] = sheet
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      (left + uv.getX(i) * width) / LETTERING.width,
      1 - (top + (1 - uv.getY(i)) * height) / LETTERING.height,
    )
  }
  const position = geometry.getAttribute('position')
  const normal = geometry.getAttribute('normal')
  const target = nearby(surface, geometry)
  const ray = new THREE.Raycaster()
  const from = new THREE.Vector3()
  const out = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    out.fromBufferAttribute(normal, i)
    from.fromBufferAttribute(position, i).addScaledVector(out, 0.2)
    ray.set(from, out.clone().negate())
    ray.far = 0.45
    const hit = ray.intersectObject(target)[0]
    if (hit) from.copy(hit.point).addScaledVector(out, 0.003)
    else from.fromBufferAttribute(position, i)
    position.setXYZ(i, from.x, from.y, from.z)
  }
  return geometry
}
