/**
 * What makes the bodywork sit together: dirt-dark crevices, woven carbon, and the
 * circuit's lamps sliding over the paint.
 *
 * A renderer lights every surface as if nothing else were near it. On a car, where
 * everything is a hand's width from something else, that is what gives the game
 * away: the inside of a wheel is as bright as the top of the nose. How enclosed each
 * point is gets worked out once, when the car is built, and stored on the mesh.
 */

import * as THREE from 'three'
import { LAMP_GLSL } from './lampLight'

/** Size of one cell of the grid the car is measured in, m. */
const CELL = 0.035
/** Wide enough for the widest car, 2.134m over its tyres. */
const HALF_WIDTH = 1.12
const HEIGHT = 1.1
const HALF_LENGTH = 2.9
const NX = Math.ceil((HALF_WIDTH * 2) / CELL)
const NY = Math.ceil(HEIGHT / CELL)
const NZ = Math.ceil((HALF_LENGTH * 2) / CELL)

/** Directions spread evenly over a sphere. */
const RAYS = Array.from({ length: 26 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 26
  const r = Math.sqrt(1 - y * y)
  return [Math.cos(i * 2.39996) * r, y, Math.sin(i * 2.39996) * r] as const
})
const STEPS = 8

/** Which cells of the grid have a surface in them. */
function fill(solids: THREE.BufferGeometry[]): Uint8Array {
  const cells = new Uint8Array(NX * NY * NZ)
  const [a, b, c, p] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
    THREE.Vector3,
  ]
  for (const solid of solids) {
    const position = solid.getAttribute('position')
    const index = solid.getIndex()
    const count = index ? index.count : position.count
    const corner = (i: number): number => (index ? index.getX(i) : i)
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(position, corner(i))
      b.fromBufferAttribute(position, corner(i + 1)).sub(a)
      c.fromBufferAttribute(position, corner(i + 2)).sub(a)
      const across = Math.max(1, Math.ceil(Math.max(b.length(), c.length()) / (CELL * 0.7)))
      for (let u = 0; u <= across; u++) {
        for (let v = 0; v <= across - u; v++) {
          p.copy(a)
            .addScaledVector(b, u / across)
            .addScaledVector(c, v / across)
          const x = Math.floor((p.x + HALF_WIDTH) / CELL)
          const y = Math.floor(p.y / CELL)
          const z = Math.floor((p.z + HALF_LENGTH) / CELL)
          if (x < 0 || y < 0 || z < 0 || x >= NX || y >= NY || z >= NZ) continue
          cells[(z * NY + y) * NX + x] = 1
        }
      }
    }
  }
  return cells
}

/**
 * Store how open to the sky each vertex of `surfaces` is, 1 being wide open.
 *
 * @param solids Everything that can be in the way, in the car's axes.
 */
export function bakeOcclusion(
  surfaces: THREE.BufferGeometry[],
  solids: THREE.BufferGeometry[],
): void {
  const cells = fill(solids)
  for (const surface of surfaces) {
    const position = surface.getAttribute('position')
    const normal = surface.getAttribute('normal')
    const open = new Float32Array(position.count)
    // Merged parts repeat each corner for every triangle that meets there.
    const known = new Map<number, number>()
    for (let i = 0; i < position.count; i++) {
      const [nx, ny, nz] = [normal.getX(i), normal.getY(i), normal.getZ(i)]
      let key = 0
      for (const at of [position.getX(i), position.getY(i), position.getZ(i)]) {
        key = key * 1300 + Math.round(at * 200) + 650
      }
      for (const way of [nx, ny, nz]) key = key * 33 + Math.round(way * 16) + 16
      const before = known.get(key)
      if (before !== undefined) {
        open[i] = before
        continue
      }
      // Off the surface first, or it finds itself.
      const x = position.getX(i) + nx * CELL * 1.6
      const y = position.getY(i) + ny * CELL * 1.6
      const z = position.getZ(i) + nz * CELL * 1.6
      let seen = 0
      let total = 0
      for (const [dx, dy, dz] of RAYS) {
        const facing = dx * nx + dy * ny + dz * nz
        if (facing < 0.12) continue
        total += facing
        let clear = 1
        for (let step = 1; step <= STEPS; step++) {
          const reach = step * CELL * 1.25
          const py = y + dy * reach
          const cx = Math.floor((x + dx * reach + HALF_WIDTH) / CELL)
          const cy = Math.floor(py / CELL)
          const cz = Math.floor((z + dz * reach + HALF_LENGTH) / CELL)
          const inside = cx >= 0 && cy >= 0 && cz >= 0 && cx < NX && cy < NY && cz < NZ
          if (py < 0 || (inside && cells[(cz * NY + cy) * NX + cx])) {
            // Something close shuts out more than something far.
            clear = (step - 1) / STEPS
            break
          }
        }
        seen += facing * clear
      }
      open[i] = total > 0 ? 0.1 + 0.9 * (seen / total) ** 1.25 : 1
      known.set(key, open[i]!)
    }
    surface.setAttribute('occlusion', new THREE.BufferAttribute(open, 1))
  }
}

/** Where the car is on the road, for finding the lamps. Shared by every material. */
export interface RoadFrame {
  /** The car, x and z, then how far round the lap it is, m. */
  at: { value: THREE.Vector3 }
  /** The car's distance right of the centreline, then the lamps'. */
  across: { value: THREE.Vector2 }
  /** The road's direction, as cosine and sine. */
  way: { value: THREE.Vector2 }
  /** How far each wheel has moved from where it was built, in the body's axes, m. */
  travel: { value: THREE.Vector3[] }
}

export const createRoadFrame = (): RoadFrame => ({
  at: { value: new THREE.Vector3() },
  across: { value: new THREE.Vector2(0, 6) },
  way: { value: new THREE.Vector2(1, 0) },
  travel: { value: Array.from({ length: 4 }, () => new THREE.Vector3()) },
})

/** Teach a material about the three things above. Needs `bakeOcclusion` first. */
export function shadeBodywork(
  material: THREE.MeshStandardMaterial,
  road: RoadFrame,
  { polish, weave = false, hangs = false }: { polish: number; weave?: boolean; hangs?: boolean },
): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      roadAt: road.at,
      roadAcross: road.across,
      roadWay: road.way,
      travel: road.travel,
    })
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float occlusion;
        ${hangs ? 'attribute vec2 hang; uniform vec3 travel[4];' : ''}
        varying float vOpen;
        varying vec3 vPlace;
        varying vec3 vBody;
        varying vec3 vFacing;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        ${hangs ? 'transformed += travel[int(hang.x + 0.5)] * hang.y;' : ''}
        vOpen = occlusion;
        vBody = position;
        vFacing = normal;
        vPlace = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying float vOpen;
        varying vec3 vPlace;
        varying vec3 vBody;
        varying vec3 vFacing;
        uniform vec3 roadAt;
        uniform vec2 roadAcross;
        uniform vec2 roadWay;
        ${LAMP_GLSL}
        `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        diffuseColor.rgb *= vOpen;
        ${
          weave
            ? /* glsl */ `
        {
          // Two by two twill, laid flat on whichever way the surface faces.
          vec3 n = abs(vFacing);
          vec2 cloth = (n.y > n.x && n.y > n.z ? vBody.xz : n.x > n.z ? vBody.zy : vBody.xy) / 0.0045;
          vec2 tow = floor(cloth);
          float over = step(2.0, mod(tow.x + tow.y, 4.0));
          float fade = 1.0 - smoothstep(0.25, 0.8, max(fwidth(cloth.x), fwidth(cloth.y)));
          diffuseColor.rgb *= mix(1.0, 0.45 + 1.25 * over, fade);
        }`
            : ''
        }
        `,
      )
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        #include <aomap_fragment>
        reflectedLight.indirectSpecular *= vOpen;
        reflectedLight.directSpecular *= vOpen;
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= vOpen;
          clearcoatSpecularDirect *= vOpen;
        #endif
        `,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          // The scene is drawn mirrored in x; the road's axes are not.
          vec3 n = inverseTransformDirection(normal, viewMatrix);
          vec3 eye = normalize(cameraPosition - vPlace);
          vec2 cs = roadWay;
          vec2 off = vec2(-vPlace.x, vPlace.z) - roadAt.xy;
          vec3 roadNormal = vec3(-n.x * cs.x - n.z * cs.y, n.y, -n.x * cs.y + n.z * cs.x);
          vec3 roadEye = vec3(-eye.x * cs.x - eye.z * cs.y, eye.y, -eye.x * cs.y + eye.z * cs.x);
          vec3 p = vec3(
            roadAcross.x + off.x * cs.x - off.y * cs.y,
            vPlace.y,
            roadAt.z + off.x * cs.y + off.y * cs.x);
          outgoingLight += LAMP_COLOUR * vOpen * ${polish.toFixed(2)}
            * lampMirror(p, normalize(roadNormal), roadEye, roadAcross.y);
          outgoingLight += LAMP_COLOUR * diffuseColor.rgb * 0.55
            * lampPool(p, normalize(roadNormal), roadAcross.y);
        }
        #include <opaque_fragment>
        `,
      )
  }
  // Two materials of one kind with different text would otherwise share a program.
  material.customProgramCacheKey = () => `bodywork ${polish} ${weave} ${hangs}`
}

/** Where a car keeps the light off the road, in its own axes. Right side only: it mirrors. */
export interface ContactShadow {
  /** Size of the whole patch, m. */
  width: number
  length: number
  /** Rounded boxes, fading to nothing over `soft` metres. The darkest one wins. */
  patches: {
    dark: number
    x: number
    z: number
    halfWidth: number
    halfLength: number
    soft: number
  }[]
}

/** The soft dark patch a floodlit car sits in: light from every side, but not under it. */
export function contactShadow({ width, length, patches }: ContactShadow): THREE.Mesh {
  const size = { x: 64, z: 160 }
  const data = new Uint8Array(size.x * size.z * 4)
  for (let j = 0; j < size.z; j++) {
    for (let i = 0; i < size.x; i++) {
      const x = Math.abs(((i + 0.5) / size.x - 0.5) * width)
      const z = ((j + 0.5) / size.z - 0.5) * length
      let dark = 0
      for (const patch of patches) {
        const dx = Math.max(Math.abs(x - patch.x) - patch.halfWidth, 0)
        const dz = Math.max(Math.abs(z - patch.z) - patch.halfLength, 0)
        const near = Math.max(0, 1 - Math.hypot(dx, dz) / patch.soft)
        dark = Math.max(dark, patch.dark * (near * near))
      }
      data[(j * size.x + i) * 4 + 3] = Math.round(dark * 235)
    }
  }
  const map = new THREE.DataTexture(data, size.x, size.z)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, length).rotateX(-Math.PI / 2).rotateY(Math.PI),
    new THREE.MeshBasicMaterial({
      map,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    }),
  )
  mesh.position.y = 0.014
  mesh.name = 'contactShadow'
  return mesh
}
