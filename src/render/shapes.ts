/**
 * The shapes a car is made of: lofts, aerofoils, struts and plates.
 *
 * Bodywork is lofted, not assembled from primitives: a series of cross-sections
 * along the car, skinned. It is roughly how the real thing is designed, and the
 * only cheap way to get a nose that tapers and a waist that pulls in. Each section
 * is a superellipse, so one exponent runs from round nose to flat floor.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// --- lofting -----------------------------------------------------------------

/**
 * One cross-section of the bodywork, in the plane at `z`.
 *
 * Described by a box and a roundness rather than by a list of points, because
 * every shape on a racing car is somewhere on the line between an ellipse and a
 * rectangle, and interpolating a single exponent between sections is what makes
 * the nose blend smoothly into the tub.
 */
export interface Section {
  z: number
  /** Lateral centre. Non-zero only for the sidepods, which are built off-axis. */
  centreX?: number
  halfWidth: number
  /** Lower and upper surface heights, m. */
  bottom: number
  top: number
  /**
   * 2 is a true ellipse; 8 is very nearly a rounded rectangle. The nose is
   * round, the floor is flat, the sidepod is in between.
   */
  squareness: number
  /**
   * How far the bottom is pulled in towards the middle of the car, m. This is a
   * sidepod's undercut. Only for sections off the centreline.
   */
  tuck?: number
}

const RADIAL = 32

/**
 * Skin a series of sections into a closed shell.
 *
 * Sections must run front to back (decreasing z). Both ends are capped, so the
 * result is watertight and can cast a shadow without light leaking through it.
 *
 * The winding is the part worth being careful about: get it backwards and every
 * face is back-facing, which does not error — the bodywork simply turns
 * inside-out and you see the inside of the far side of the car. `carMesh.test.ts`
 * asserts the normals point away from the body's axis for exactly this reason,
 * which is also why this is exported: winding is worth checking against a shell
 * whose axis is known, rather than against merged bodywork made of four parts
 * that each have a different one.
 *
 * @param ring Corners round each section. Fewer will do for something the size of a hand.
 */
export function loft(sections: Section[], ring = RADIAL): THREE.BufferGeometry {
  const count = sections.length
  // One extra column repeating the seam, so the u coordinate can run 0..1
  // without the last quad mapping backwards across the whole texture.
  const columns = ring + 1
  const shellVertices = count * columns
  // Two cap centres, plus a ring of rim vertices for each so the caps can carry
  // their own flat normals instead of averaging into the shell.
  const vertexCount = shellVertices + 2 * (ring + 1)

  const positions = new Float32Array(vertexCount * 3)
  const uvs = new Float32Array(vertexCount * 2)
  const indices: number[] = []

  const point = (section: Section, k: number): [number, number] => {
    const theta = (k % ring) * ((Math.PI * 2) / ring)
    const cx = section.centreX ?? 0
    const cy = (section.bottom + section.top) / 2
    const halfHeight = (section.top - section.bottom) / 2
    const exponent = 2 / section.squareness

    const cos = Math.cos(theta)
    const sin = Math.sin(theta)
    // Eased in below the waist, so there is no crease where it starts.
    const tuck = Math.sign(cx) * (section.tuck ?? 0) * Math.max(-sin, 0) ** 1.4
    return [
      cx - tuck + section.halfWidth * Math.sign(cos) * Math.abs(cos) ** exponent,
      cy + halfHeight * Math.sign(sin) * Math.abs(sin) ** exponent,
    ]
  }

  for (let i = 0; i < count; i++) {
    const section = sections[i]!
    for (let k = 0; k < columns; k++) {
      const [x, y] = point(section, k)
      const v = (i * columns + k) * 3
      positions[v] = x
      positions[v + 1] = y
      positions[v + 2] = section.z
      uvs[(i * columns + k) * 2] = k / ring
      uvs[(i * columns + k) * 2 + 1] = i / (count - 1)
    }
  }

  // Shell quads. `a`->`b` runs backwards along the car and `a`->`c` runs around
  // the section, and that order is what puts the normal on the outside.
  for (let i = 0; i < count - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * columns + k
      const b = (i + 1) * columns + k
      const c = i * columns + k + 1
      const d = (i + 1) * columns + k + 1
      indices.push(a, b, c, c, b, d)
    }
  }

  // Caps: a fan around a centre vertex at each end.
  const capStart = shellVertices
  const front = sections[0]!
  const back = sections[count - 1]!

  for (const [capIndex, section] of [front, back].entries()) {
    const base = capStart + capIndex * (ring + 1)
    const centreY = (section.bottom + section.top) / 2
    positions[base * 3] = section.centreX ?? 0
    positions[base * 3 + 1] = centreY
    positions[base * 3 + 2] = section.z
    uvs[base * 2] = 0.5
    uvs[base * 2 + 1] = 0.5

    for (let k = 0; k < ring; k++) {
      const [x, y] = point(section, k)
      const v = base + 1 + k
      positions[v * 3] = x
      positions[v * 3 + 1] = y
      positions[v * 3 + 2] = section.z
      uvs[v * 2] = 0.5 + Math.cos((k / ring) * Math.PI * 2) * 0.5
      uvs[v * 2 + 1] = 0.5 + Math.sin((k / ring) * Math.PI * 2) * 0.5
    }

    for (let k = 0; k < ring; k++) {
      const here = base + 1 + k
      const next = base + 1 + ((k + 1) % ring)
      // Front cap faces +z, back cap faces -z, so they wind opposite ways.
      if (capIndex === 0) indices.push(base, here, next)
      else indices.push(base, next, here)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * Fill in between sections with a curve, so a handful of numbers gives bodywork
 * that catches the light as one surface instead of a row of facets.
 */
export function smooth(sections: Section[], steps = 5): Section[] {
  const curve = (a: number, b: number, c: number, d: number, t: number): number =>
    b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  const out: Section[] = []
  for (let i = 0; i < sections.length - 1; i++) {
    const p1 = sections[i]!
    const p2 = sections[i + 1]!
    const p0 = sections[i - 1] ?? p1
    const p3 = sections[i + 2] ?? p2
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const at = (get: (s: Section) => number): number =>
        curve(get(p0), get(p1), get(p2), get(p3), t)
      out.push({
        // Linear in z: a curve through uneven spacing can double back on itself.
        z: p1.z + (p2.z - p1.z) * t,
        centreX: at((s) => s.centreX ?? 0),
        halfWidth: Math.max(
          at((s) => s.halfWidth),
          0.004,
        ),
        bottom: at((s) => s.bottom),
        top: at((s) => s.top),
        squareness: at((s) => s.squareness),
        tuck: at((s) => s.tuck ?? 0),
      })
    }
  }
  out.push(sections[sections.length - 1]!)
  return out
}

/** The same shape on the other side of the car, still facing outwards. */
export function mirrored(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const copy = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  copy.scale(-1, 1, 1)
  // Mirroring turns every face inside out; swapping two corners turns it back.
  for (const name of Object.keys(copy.attributes)) {
    const attribute = copy.getAttribute(name) as THREE.BufferAttribute
    const { array, itemSize } = attribute
    for (let i = 0; i < attribute.count; i += 3) {
      for (let k = 0; k < itemSize; k++) {
        const b = (i + 1) * itemSize + k
        const c = (i + 2) * itemSize + k
        const held = array[b]!
        array[b] = array[c]!
        array[c] = held
      }
    }
  }
  return copy
}

/** Give a whole part one colour, for materials that read it from the vertices. */
export function tinted(geometry: THREE.BufferGeometry, colour: number): THREE.BufferGeometry {
  const c = new THREE.Color(colour)
  const count = geometry.getAttribute('position').count
  const colours = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) colours.set([c.r, c.g, c.b], i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry
}

/**
 * Merge parts into one geometry. Loud on failure: `mergeGeometries` signals a
 * mismatch by returning null, and the part it drops is simply missing.
 */
export function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((part) => {
    // Material groups would survive the merge and split it into draw calls again.
    part.clearGroups()
    // Lofts are indexed and extrusions are not, and the merge refuses to mix.
    return part.index ? part.toNonIndexed() : part
  })
  const geometry = mergeGeometries(flat, false)
  if (!geometry) throw new Error('merged: the parts do not have the same attributes')
  for (const part of [...parts, ...flat]) part.dispose()
  return geometry
}

/**
 * A flat rectangle that reads the right way round from outside the car.
 *
 * `right` and `up` are half-extents as the person reading it sees them, in the
 * simulation's axes. The renderer mirrors those axes once, which is why the face
 * points along `up` x `right` and not the other way.
 */
export function panel(
  centre: [number, number, number],
  right: [number, number, number],
  up: [number, number, number],
  cells: [number, number] = [1, 1],
): THREE.BufferGeometry {
  const [columns, rows] = cells
  const geometry = new THREE.PlaneGeometry(2, 2, columns, rows)
  const position = geometry.getAttribute('position')
  const u = new THREE.Vector3(...right)
  const v = new THREE.Vector3(...up)
  const n = v.clone().cross(u).normalize()
  const normal = geometry.getAttribute('normal')
  const p = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    const a = position.getX(i)
    const b = position.getY(i)
    p.set(...centre)
      .addScaledVector(u, a)
      .addScaledVector(v, b)
    position.setXYZ(i, p.x, p.y, p.z)
    normal.setXYZ(i, n.x, n.y, n.z)
  }
  const index = geometry.getIndex()!
  for (let i = 0; i < index.count; i += 3) {
    const b = index.getX(i + 1)
    index.setX(i + 1, index.getX(i + 2))
    index.setX(i + 2, b)
  }
  return geometry
}

// --- aerofoils ---------------------------------------------------------------

/** A wing's section at one point across the car. */
export interface Station {
  x: number
  /** The leading edge. */
  y: number
  z: number
  chord: number
  /** Radians, trailing edge up. These make downforce, so it is always up. */
  angle: number
}

/**
 * A wing element, skinned from sections across the span.
 *
 * One aerofoil pulled straight across is a plank. Real elements sweep back, twist and
 * droop from the middle to the tip, and that curve catching the light is what the
 * eye reads as a wing.
 */
export function foil(stations: Station[], thickness = 0.09, camber = 0.09): THREE.BufferGeometry {
  const steps = 7
  // Once round the section: along the top to the trailing edge, and back below.
  const outline: [along: number, up: number][] = []
  const at = (t: number, side: number): [number, number] => {
    const half = (thickness * Math.sin(Math.PI * t ** 0.62) * (1 - t * 0.82)) / 2
    return [t, -camber * 4 * t * (1 - t) + side * (half + 0.004)]
  }
  for (let i = 0; i <= steps; i++) outline.push(at((i / steps) ** 1.4, 1))
  for (let i = steps; i >= 0; i--) outline.push(at((i / steps) ** 1.4, -1))

  const ring = outline.length
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (const s of stations) {
    const [cos, sin] = [Math.cos(s.angle), Math.sin(s.angle)]
    for (const [along, up] of outline) {
      positions.push(
        s.x,
        s.y + (along * sin + up * cos) * s.chord,
        s.z - (along * cos - up * sin) * s.chord,
      )
      uvs.push(s.x, along)
    }
  }
  for (let i = 0; i < stations.length - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const [a, b] = [i * ring + k, i * ring + ((k + 1) % ring)]
      indices.push(a, a + ring, b, b, a + ring, b + ring)
    }
  }
  // The two ends, each with its own corners so it keeps its own edge.
  for (const end of [0, stations.length - 1]) {
    const base = positions.length / 3
    for (let k = 0; k < ring; k++) {
      const from = (end * ring + k) * 3
      positions.push(positions[from]!, positions[from + 1]!, positions[from + 2]!)
      uvs.push(0, 0)
    }
    for (let k = 1; k < ring - 1; k++) {
      if (end === 0) indices.push(base, base + k, base + k + 1)
      else indices.push(base, base + k + 1, base + k)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/** Stations put between the ones given, on a curve through them: a wing without facets. */
export function fair(stations: Station[]): Station[] {
  return stations.flatMap((b, i) => {
    const c = stations[i + 1]
    if (!c) return [b]
    const a = stations[i - 1] ?? b
    const d = stations[i + 2] ?? c
    const between = (get: (s: Station) => number): number =>
      (9 * (get(b) + get(c)) - get(a) - get(d)) / 16
    return [
      b,
      {
        x: (b.x + c.x) / 2,
        y: between((s) => s.y),
        z: between((s) => s.z),
        chord: between((s) => s.chord),
        angle: between((s) => s.angle),
      },
    ]
  })
}

/** Half a wing's stations, from the middle out, completed to the other side. */
export const symmetric = (half: Station[]): Station[] => [
  ...half
    .filter((s) => s.x > 0)
    .map((s) => ({ ...s, x: -s.x }))
    .reverse(),
  ...half,
]

/**
 * A flat shape seen from the side of the car, z and height, given a thickness and set
 * at `x`. Endplates and fins.
 */
export function cutout(
  outline: THREE.Shape,
  thickness: number,
  x: number,
  bend: (z: number, y: number) => number = () => 0,
): THREE.BufferGeometry {
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 6,
  })
  // Drawn along x; the car runs along z.
  geometry.translate(0, 0, -thickness / 2).rotateY(-Math.PI / 2)
  const position = geometry.getAttribute('position')
  for (let i = 0; i < position.count; i++) {
    position.setX(i, position.getX(i) + x + bend(position.getZ(i), position.getY(i)))
  }
  geometry.computeVertexNormals()
  return geometry
}

// --- small parts -------------------------------------------------------------

/** A cylinder between two points — suspension links, pylons, roll bars. */
export function strut(
  from: [number, number, number],
  to: [number, number, number],
  radius: number,
): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const length = a.distanceTo(b)
  const geometry = new THREE.CylinderGeometry(radius, radius, length, 8, 1)
  // Cylinders are born along +y; point this one down the a->b axis.
  const orientation = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    b.clone().sub(a).normalize(),
  )
  geometry.applyQuaternion(orientation)
  geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return geometry
}

/**
 * A suspension leg: a flattened tube, thin from ahead and deep from the side. Round
 * ones are what make a model kit look like a model kit.
 */
export function blade(
  from: [number, number, number],
  to: [number, number, number],
  chord: number,
  thickness = chord * 0.3,
): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from)
  const b = new THREE.Vector3(...to)
  const geometry = new THREE.CylinderGeometry(0.5, 0.5, a.distanceTo(b), 8, 1, true)
  geometry.scale(thickness, 1, chord)
  const along = b.clone().sub(a).normalize()
  const across = along
    .clone()
    .cross(new THREE.Vector3(0, 0, 1))
    .normalize()
  const back = across.clone().cross(along)
  geometry.applyMatrix4(new THREE.Matrix4().makeBasis(across, along, back))
  geometry.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2)
  return geometry
}

/**
 * A box, optionally cambered, placed at `position`.
 *
 * `roll` is applied *before* the translation, and that ordering is the whole
 * reason it is a parameter rather than something the caller does afterwards.
 * `BufferGeometry.rotateZ` turns the geometry about the world origin, not about
 * itself — so rotating an already-placed endplate swings it bodily outward on a
 * 1m lever arm. It pushed the car 34mm over the regulation width and put the
 * bottom corner 20mm under the road, both of which `carMesh.test.ts` caught.
 */
export const plate = (
  width: number,
  height: number,
  depth: number,
  position: [number, number, number],
  roll = 0,
): THREE.BufferGeometry => {
  const geometry = new THREE.BoxGeometry(width, height, depth)
  if (roll !== 0) geometry.rotateZ(roll)
  geometry.translate(...position)
  return geometry
}
