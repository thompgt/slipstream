/**
 * Turns a car's shapes into something the renderer can draw and move.
 *
 * Which car is the model's business: see `carKit.ts` for what one supplies, and
 * `cars/` for the cars themselves.
 *
 * Parts that share a material are merged into one mesh, because draw calls are the
 * budget that runs out first. What stays separate is what has to move: the wheels,
 * the flaps, and the driver.
 */

import * as THREE from 'three'
import type { Bucket, CarModel, Flap, MaterialName, RimStyle } from './carKit'
import {
  bakeOcclusion,
  contactShadow,
  createRoadFrame,
  shadeBodywork,
  type RoadFrame,
} from './carShade'
import type { Cockpit } from './cockpit'
import { foil, merged, tinted } from './shapes'
import { tyreGeometry, tyreRubber } from './tyres'

function createMaterials(road: RoadFrame, model: CarModel) {
  const lettered = model.lettering()
  const materials = {
    /** Glossy. Clearcoat is what separates painted bodywork from plastic. */
    paint: new THREE.MeshPhysicalMaterial({
      map: model.livery(),
      roughness: 0.46,
      metalness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
    }),
    /** Exposed weave: nearly black, but glossy enough to catch the lamps. */
    carbon: new THREE.MeshPhysicalMaterial({
      color: 0x0b0c0e,
      roughness: 0.48,
      metalness: 0,
      clearcoat: 0.8,
      clearcoatRoughness: 0.16,
      envMapIntensity: 0.6,
    }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb9bec6, roughness: 0.12, metalness: 1 }),
    /** Radiator mouths, cockpit interior: things light falls into. */
    shadowed: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.95 }),
    wheel: new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.38,
      metalness: 0.75,
    }),
    decal: new THREE.MeshStandardMaterial({
      map: lettered,
      transparent: true,
      // Without the sheet there is nothing to cut the letters out of.
      visible: lettered !== null,
      // Matt: glossy letters reflect the lamps, and black ones on white wash out.
      roughness: 0.8,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
    screen: new THREE.MeshPhysicalMaterial({
      color: 0x08090b,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      roughness: 0.05,
      clearcoat: 1,
      side: THREE.DoubleSide,
    }),
    light: new THREE.MeshStandardMaterial({
      color: 0x2a0204,
      emissive: 0xff1a12,
      emissiveIntensity: 0,
    }),
  }
  shadeBodywork(materials.paint, road, { polish: 3.6 })
  shadeBodywork(materials.carbon, road, { polish: 1.8, weave: true, hangs: true })
  shadeBodywork(materials.metal, road, { polish: 3 })
  shadeBodywork(materials.shadowed, road, { polish: 0, hangs: true })
  const heat = { value: new THREE.Vector2() }
  glowHot(materials.wheel, heat)
  return { materials, heat }
}

/**
 * Discs that glow. Each vertex says how much of the front and of the rear brakes' heat
 * it shows; carbon runs from dull red to near yellow as it gets hotter.
 */
function glowHot(material: THREE.MeshStandardMaterial, heat: { value: THREE.Vector2 }): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.heat = heat
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\n attribute vec2 hot; uniform vec2 heat; varying float vHeat;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vHeat = dot(hot, heat);')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n varying float vHeat;')
      .replace(
        '#include <emissivemap_fragment>',
        /* glsl */ `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += vHeat * vHeat
          * mix(vec3(1.4, 0.05, 0.004), vec3(5.5, 1.15, 0.12), smoothstep(0.35, 1.0, vHeat));
        `,
      )
  }
}

type Materials = ReturnType<typeof createMaterials>['materials']

// --- wheels ------------------------------------------------------------------

/** @param axle 0 for the front and 1 for the rear: whose brakes these are. */
function rimGeometry(
  r: number,
  width: number,
  style: RimStyle,
  axle: number,
): THREE.BufferGeometry {
  const half = width / 2
  const dark = 0x1b1c1f
  const parts: THREE.BufferGeometry[] = []
  const lathe = (
    points: [radius: number, x: number, heat?: number][],
    colour: number,
    around = 40,
  ): void => {
    const g = new THREE.LatheGeometry(
      points.map(([radius, x]) => new THREE.Vector2(radius, x)),
      around,
    )
    // One column of points after another, all the way round.
    const hot = new Float32Array((around + 1) * points.length * 2)
    for (let i = 0; i < hot.length / 2; i++) {
      hot[i * 2 + axle] = points[i % points.length]![2] ?? 0
    }
    g.setAttribute('hot', new THREE.BufferAttribute(hot, 2))
    g.rotateZ(Math.PI / 2)
    parts.push(tinted(g, colour))
  }
  // Both lips, and the dark drum that fills the middle.
  lathe(
    [
      [r * 0.9, -half + 0.05],
      [r, -half + 0.012],
      [r, half - 0.012],
      [r * 0.9, half - 0.05],
    ],
    0x3a3c41,
  )
  lathe(
    [
      [0.001, -half + 0.075],
      [r * 0.9, -half + 0.075],
      [r * 0.9, half - 0.075],
      [0.001, half - 0.075],
    ],
    0x0b0b0d,
    24,
  )
  for (const side of [-1, 1]) {
    // The brake disc in front of it, hottest where the pads run, on an aluminium bell.
    const face = side * (half - 0.068)
    const ring: [number, number, number][] = [
      [r * 0.4, face, 0.35],
      [r * 0.56, face, 1],
      [r * 0.74, face, 0.85],
    ]
    lathe(side > 0 ? ring.reverse() : ring, 0x24211f, 28)
    const bell: [number, number][] = [
      [0.001, side * (half - 0.05)],
      [r * 0.24, side * (half - 0.05)],
      [r * 0.4, face],
    ]
    lathe(side > 0 ? bell.reverse() : bell, 0x6d6f73, 16)
    for (let i = 0; i < style.spokes; i++) {
      const spoke = new THREE.BoxGeometry(0.022, r * 0.86, style.spokeWidth)
      spoke.translate(side * (half - 0.05), r * 0.52, 0)
      const lead = style.pairing && i % 2 ? style.pairing : 0
      const at = style.pairing ? i - (i % 2) : i
      spoke.rotateX((at / style.spokes) * Math.PI * 2 + lead)
      parts.push(tinted(spoke, dark))
    }
    const nut = new THREE.CylinderGeometry(0.03, 0.036, 0.05, 6)
    nut.rotateZ(Math.PI / 2)
    nut.translate(side * (half - 0.045), 0, 0)
    parts.push(tinted(nut, style.nut))
  }
  for (const part of parts) {
    if (part.hasAttribute('hot')) continue
    const cold = new Float32Array(part.getAttribute('position').count * 2)
    part.setAttribute('hot', new THREE.BufferAttribute(cold, 2))
  }
  return merged(parts)
}

/**
 * One wheel, as two nested groups: the outer steers and the inner spins. A single
 * object turned on both axes applies the second in the wrong frame and wobbles
 * like a supermarket trolley.
 */
function buildWheel(
  radius: number,
  width: number,
  rimRadius: number,
  rim: RimStyle,
  axle: number,
  materials: Materials,
  rubber: THREE.Material,
) {
  const steer = new THREE.Group()
  const spin = new THREE.Group()
  steer.add(spin)
  spin.add(
    new THREE.Mesh(tyreGeometry(radius, width, rimRadius), rubber),
    new THREE.Mesh(rimGeometry(rimRadius, width, rim, axle), materials.wheel),
  )
  return { steer, spin }
}

// --- the car -----------------------------------------------------------------

export interface CarMesh {
  /** Add this to the scene. Positioned and rotated by the renderer. */
  group: THREE.Group
  /**
   * Everything that is not a wheel, as one child.
   *
   * Pitch and roll are applied here rather than to `group`, so the body leans on
   * its suspension while the wheels stay flat on the road.
   */
  body: THREE.Group
  /** Front-left, front-right: these steer. */
  steering: THREE.Group[]
  /** All four spin groups, in the order FL, FR, RL, RR. */
  spinning: THREE.Group[]
  /** Steering wheel, dash and arms. */
  cockpit: Cockpit
  /** The driver's head. Hidden when the camera is inside it. */
  helmet: THREE.Object3D
  /**
   * See through the halo's pillar, on a car that has one. A driver's two eyes look round either side of it;
   * one camera cannot, and would lose the apex behind it.
   */
  fadePillar: (faded: boolean) => void
  /** Blurs the lettering on the tyres. */
  setTurning: (turning: boolean) => void
  /** Where the car is on the circuit, which is where its lamps are. */
  road: RoadFrame
  /** The dark under the car. Lies on the road, so add it beside `body`, unleaning. */
  contact: THREE.Mesh
  /** 0 is Corner Mode, 1 is flaps flat for the straight. */
  setWings: (open: number) => void
  /**
   * Put each wheel this far above flat road, m, in the order of `spinning`, and swing the
   * suspension to meet it. Call it once the body has its lean for the frame.
   */
  setRide: (heights: readonly number[]) => void
  /** Heat in the front and rear discs, 0..1. */
  setBrakes: (front: number, rear: number) => void
  /** The red light at the back, 0..1. It flashes while the car is harvesting. */
  setRainLight: (level: number) => void
  dispose: () => void
}

export function buildCarMesh(model: CarModel): CarMesh {
  const size = model.dimensions
  const road = createRoadFrame()
  const { materials, heat } = createMaterials(road, model)
  const rubber = tyreRubber(model.tyre)
  const group = new THREE.Group()
  const body = new THREE.Group()
  group.add(body)

  const bucket: Bucket = { paint: [], carbon: [], metal: [], shadowed: [] }
  model.bodywork(bucket)

  for (const name of Object.keys(bucket) as MaterialName[]) {
    if (name === 'carbon' || name === 'shadowed') {
      // What is not suspension hangs from nothing.
      for (const part of bucket[name]) {
        if (part.hasAttribute('hang')) continue
        const fixed = new Float32Array(part.getAttribute('position').count * 2)
        part.setAttribute('hang', new THREE.BufferAttribute(fixed, 2))
      }
    }
    const mesh = new THREE.Mesh(merged(bucket[name]), materials[name])
    mesh.name = name
    body.add(mesh)
    if (name === 'paint') {
      // Projected onto the car from the side: across is tail to nose and up is height,
      // so a line drawn on the livery is a line along the car.
      const position = mesh.geometry.getAttribute('position')
      const uv = mesh.geometry.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (position.getZ(i) - size.tail) / size.length, position.getY(i))
      }
      model.wrap?.(mesh.geometry)
      body.add(new THREE.Mesh(merged(model.labels(mesh)), materials.decal))
    }
  }

  // Flaps, each hinged about its own group's origin.
  const flaps = model.flaps.map(({ hinge, elements, travel }: Flap) => {
    const hinged = new THREE.Group()
    hinged.position.set(...hinge)
    hinged.add(
      new THREE.Mesh(merged(elements.map((each) => foil(each, 0.08, 0.1))), materials.carbon),
    )
    body.add(hinged)
    return { hinged, travel }
  })

  const light = new THREE.Mesh(model.rainLight(), materials.light)
  body.add(light)

  if (model.screen) {
    const screen = new THREE.Mesh(model.screen(), materials.screen)
    screen.name = 'screen'
    body.add(screen)
  }

  const pillarMaterial = new THREE.MeshStandardMaterial({ color: 0x101113, roughness: 0.5 })
  if (model.pillar) body.add(new THREE.Mesh(model.pillar(), pillarMaterial))

  const cockpit = model.cockpit()
  const helmet = model.helmet()
  helmet.mesh.position.set(...model.head)
  body.add(cockpit.group, helmet.mesh)

  const steering: THREE.Group[] = []
  const spinning: THREE.Group[] = []
  /** Each corner, and where its wheel is when nothing is moving. */
  const corners: { wheel: THREE.Group; rest: THREE.Vector3 }[] = []
  const inBody = new THREE.Quaternion()
  const front = { z: size.frontAxle, r: size.frontTyreRadius, w: size.frontTyreWidth, steers: true }
  const rear = { z: size.rearAxle, r: size.rearTyreRadius, w: size.rearTyreWidth, steers: false }
  for (const corner of [
    { x: -size.frontWheel, ...front },
    { x: size.frontWheel, ...front },
    { x: -size.rearWheel, ...rear },
    { x: size.rearWheel, ...rear },
  ]) {
    const { steer, spin } = buildWheel(
      corner.r,
      corner.w,
      size.rimRadius,
      model.rim,
      corner.steers ? 0 : 1,
      materials,
      rubber.material,
    )
    steer.position.set(corner.x, corner.r, corner.z)
    // Wheels hang off `group`, not `body`: the body leans, the wheels do not.
    group.add(steer)
    if (corner.steers) steering.push(steer)
    spinning.push(spin)
    corners.push({ wheel: steer, rest: steer.position.clone() })
  }

  // Everything is where it stays, so what hides what can be measured. The flaps move
  // and the wheels turn, but neither goes far enough to matter.
  group.updateMatrixWorld(true)
  const placed = (object: THREE.Mesh): THREE.BufferGeometry =>
    object.geometry.clone().applyMatrix4(object.matrixWorld)
  const solid: THREE.BufferGeometry[] = []
  const shaded: THREE.Mesh[] = []
  const patched = [materials.paint, materials.carbon, materials.metal, materials.shadowed]
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh) || object.material === materials.decal) return
    // Light comes through it.
    if (object.material === materials.screen) return
    solid.push(placed(object))
    if (patched.includes(object.material as (typeof patched)[number])) shaded.push(object)
  })
  const surfaces = shaded.map(placed)
  bakeOcclusion(surfaces, solid)
  shaded.forEach((mesh, i) => {
    ;(mesh.geometry as THREE.BufferGeometry).setAttribute(
      'occlusion',
      surfaces[i]!.getAttribute('occlusion'),
    )
  })

  return {
    group,
    road,
    contact: contactShadow(model.contact),
    setTurning: rubber.setTurning,
    body,
    steering,
    spinning,
    cockpit,
    helmet: helmet.mesh,
    fadePillar(faded) {
      pillarMaterial.transparent = faded
      pillarMaterial.opacity = faded ? 0.3 : 1
      pillarMaterial.needsUpdate = true
    },
    setWings(open) {
      for (const { hinged, travel } of flaps) hinged.rotation.x = open * travel
    },
    setRide(heights) {
      // The arms are drawn in the body's axes, and the wheels are not in them.
      inBody.copy(body.quaternion).invert()
      corners.forEach(({ wheel, rest }, i) => {
        wheel.position.y = rest.y + (heights[i] ?? 0)
        road.travel.value[i]!.copy(wheel.position).applyQuaternion(inBody).sub(rest)
      })
    },
    setBrakes(front, rear) {
      heat.value.set(front, rear)
    },
    setRainLight(level) {
      materials.light.emissiveIntensity = level * 6
    },
    dispose() {
      group.traverse((object) => {
        if (object instanceof THREE.Mesh) object.geometry.dispose()
      })
      for (const material of Object.values(materials)) {
        if ('map' in material) material.map?.dispose()
        material.dispose()
      }
      pillarMaterial.dispose()
      rubber.dispose()
      cockpit.dispose()
      helmet.dispose()
    },
  }
}
