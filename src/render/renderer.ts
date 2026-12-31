/**
 * Three.js renderer.
 *
 * Reads world state and draws it. Never writes to the world — if rendering could
 * mutate simulation state, the sim would depend on framerate, which is exactly
 * what the fixed timestep exists to prevent. The camera state below is the one
 * exception, and it is render-local: nothing in the sim can observe it.
 *
 * Given a track, the ground is the circuit. Without one it falls back to an
 * infinite-feeling grid: a finite plane that snaps along with the car in whole
 * grid squares. That fallback is not dead code — it is what `npm run dev` shows
 * while a circuit is being changed, and reference lines matter more than they
 * sound like they should. On a featureless plane you cannot see yaw, and a car
 * that is sliding beautifully looks like it is driving straight.
 */

import * as THREE from 'three'
import { lerp, lerpAngle } from '../core/math'
import type { World } from '../core/world'
import { buildTrackIndex, createTrackPosition, locate } from '../track/query'
import type { TrackData } from '../track/spline'
import type { CarModel } from './carKit'
import { buildCarMesh } from './carMesh'
import { cameraSetup, type CameraSetup } from './cameraSetup'
import { approach, bodyAttitude, carMotion, discHeat, wheelAngles, wheelRide } from './carMotion'
import {
  cameraPose,
  cameraUp,
  fovFor,
  rigFor,
  shakeAmount,
  shakeOffset,
  CAMERA_VIEWS,
  type CameraRig,
  type CameraView,
} from './cameras'
import { buildCity } from './city'
import { createGlow } from './glow'
import { createGpuClock } from './gpuClock'
import { buildVisor, createHead } from './helmetCam'
import { LAMP_REACH } from './lampLight'
import { createPacer } from './pacing'
import { buildPaint } from './paint'
import { inRange } from './pieces'
import { buildReflections, buildSky, floodDirection, FLOOD, SKY } from './sky'
import { columnsLit } from './startLights'
import { disposeGrain, groundGrain, sharpenGrain } from './surfaceTexture'
import { buildGridPaint, buildKerbs, buildTrackMesh, trackBounds } from './trackMesh'
import { buildTrackside, disposeAll } from './trackside'

/** Inside the helmet, or one of the broadcast cameras. */
export type View = 'helmet' | CameraView

const VIEWS: readonly View[] = ['helmet', ...CAMERA_VIEWS]

export interface Renderer {
  /** @param alpha 0..1 interpolation between the previous and current physics state. */
  draw: (world: World, alpha: number) => void
  resize: () => void
  /** Switch to the next broadcast camera and report which one it is. */
  cycleView: () => View
  /** Which camera is live, for the overlay. */
  view: () => CameraRig
  /** Run the start lights, from now. */
  start: (world: World) => void
  /** The scene itself, for looking at from the console in development. */
  inspect: Inspection
  dispose: () => void
}

export interface Inspection {
  scene: THREE.Scene
  camera: THREE.Camera
  gl: THREE.WebGLRenderer
  /**
   * Hold the camera at a point beside the car instead of following it: eye, then
   * what it looks at, in the car's axes. Null gives the game its camera back.
   */
  photo: { eye: [number, number, number]; look: [number, number, number]; fov: number } | null
}

export interface RendererOptions {
  /** The car the player is in. */
  car: CarModel
  /** The circuit to draw. Without one, the grid fallback is used. */
  track?: TrackData
  tuning?: CameraSetup
}

const GRID_SIZE = 400
const GRID_DIVISIONS = 80
const GRID_SPACING = GRID_SIZE / GRID_DIVISIONS

/**
 * Half-width of the sun's shadow box, m.
 *
 * The one shadow map covers a square this size centred a little ahead of the
 * car, and nothing outside it casts. 45m is about two car lengths behind and
 * four ahead at the resolution below, which is everything the chase camera can
 * actually see a shadow on. Widening it to cover the circuit would spread 2048
 * texels over five kilometres and the car's own shadow would be a smudge.
 */
const SHADOW_EXTENT = 45
const SHADOW_MAP_SIZE = 2048
/** Furthest the chase camera may fall behind where it wants to be, m. */
const MAX_LAG = 3.5

export function createRenderer(canvasParent: HTMLElement, options: RendererOptions): Renderer {
  const { car: model, track } = options
  const tuning = options.tuning ?? cameraSetup

  // No antialiasing of the canvas itself: the scene is smoothed in its own target
  // before it gets there, and only one full-screen triangle is ever drawn here.
  const renderer = new THREE.WebGLRenderer({
    antialias: false,
    powerPreference: 'high-performance',
  })
  // Capped at 1.5: past that the difference is hard to see and easy to pay for.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
  renderer.setSize(window.innerWidth, window.innerHeight)
  // Filmic response instead of clipping. A lamp and the shadow under a sidepod
  // differ by far more than 0..1 can hold.
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  // One map, not a cascade: the perf budget in CLAUDE.md rules cascades out, and
  // a single box that follows the car buys the thing that actually matters —
  // the car sitting *on* the road rather than hovering over it.
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  canvasParent.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  // Haze in the colour of the horizon. Held well back: the skyline has to show
  // through it.
  scene.fog = new THREE.Fog(SKY.horizon, track ? 500 : 120, track ? 4200 : 240)
  const reflections = buildReflections(renderer)
  scene.environment = reflections.texture
  scene.environmentIntensity = FLOOD.environment

  /**
   * Where the simulation's axes become the renderer's.
   *
   * The simulation is x right, y up, z forward, which is left-handed. Three.js is
   * right-handed, so drawing those numbers as they are shows a mirror image: every
   * right-hander turns left, and the player's right key steers left. One mirror
   * here fixes all of it. Three.js notices the negative scale and flips its face
   * culling to match. The camera is not under this group, so its position is
   * negated in x by hand in `draw`.
   */
  const stage = new THREE.Group()
  stage.scale.x = -1
  scene.add(stage)

  // The far plane has to sit beyond the fog, or the circuit is clipped away
  // while still visible — a hard edge sweeping down the main straight.
  const camera = new THREE.PerspectiveCamera(
    tuning.baseFov,
    window.innerWidth / window.innerHeight,
    0.1,
    track ? 4500 : 600,
  )

  const sky = buildSky()
  scene.add(sky)

  scene.add(new THREE.HemisphereLight(0x9fb0cc, 0x4a4640, FLOOD.fill))

  const sun = new THREE.DirectionalLight(FLOOD.colour, FLOOD.intensity)
  const sunOffset = floodDirection().multiplyScalar(120)
  sun.position.copy(sunOffset)
  sun.castShadow = true
  sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)
  sun.shadow.camera.left = -SHADOW_EXTENT
  sun.shadow.camera.right = SHADOW_EXTENT
  sun.shadow.camera.top = SHADOW_EXTENT
  sun.shadow.camera.bottom = -SHADOW_EXTENT
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 400
  // Slope-scaled bias rather than a flat one: the road is very nearly
  // perpendicular to nothing and a constant bias that stops acne on the flat
  // detaches the shadow from the tyres.
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.03
  stage.add(sun)
  stage.add(sun.target)

  // Terrain: a plane that covers the whole circuit when there is one, or a
  // moving patch under the car when there is not.
  const bounds = track ? trackBounds(track) : null
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(
      bounds ? bounds.size : GRID_SIZE * 3,
      bounds ? bounds.size : GRID_SIZE * 3,
    ),
    // Paving and verges beyond the fence, where the floodlights do not reach.
    new THREE.MeshStandardMaterial({
      color: track ? 0x14171a : 0x1c2129,
      // The same grain as the road, tiled far coarser: this plane is hundreds of
      // metres across, and at the road's tile size it would be a shimmer rather
      // than a surface.
      map: track ? groundGrain(bounds ? bounds.size : GRID_SIZE * 3) : null,
      roughness: 1,
    }),
  )
  ground.rotation.x = -Math.PI / 2
  // Below the run-off, so the terrain never z-fights the circuit it surrounds.
  ground.position.y = -0.15
  if (bounds) ground.position.set(bounds.centreX, -0.15, bounds.centreZ)
  ground.receiveShadow = true
  stage.add(ground)

  const grid = new THREE.GridHelper(GRID_SIZE, GRID_DIVISIONS, 0x35414f, 0x252d38)
  grid.position.y = 0.01
  // The kerbs and the white lines are the reference now, and a grid over the
  // top of them reads as a debug overlay nobody asked for.
  if (!track) stage.add(grid)

  const trackMesh = track ? buildTrackMesh(track) : null
  if (track && trackMesh) {
    trackMesh.add(buildPaint(track), buildKerbs(track), buildGridPaint(track))
    stage.add(trackMesh)
  }

  // After the surfaces exist, and only here: the anisotropy limit is a driver
  // capability, so the mesh builders cannot ask for it themselves without every
  // one of them being handed a renderer.
  if (track) sharpenGrain(renderer)

  // Walls, lamps and the city. Only with a circuit: furniture around an empty
  // plane would be furniture around nothing.
  const city = track ? buildCity(track) : null
  const trackside = track ? buildTrackside(track, (x, z) => !city?.isTaken(x, z)) : null
  /** Pieces of scenery that are not worth drawing from far away. */
  const nearby: THREE.Mesh[] = []
  for (const object of [...(trackside?.objects ?? []), ...(city?.objects ?? [])]) {
    stage.add(object)
    if (object instanceof THREE.Mesh && object.userData.range !== undefined) nearby.push(object)
  }

  city?.reflect(renderer, scene, sky)

  const carMesh = buildCarMesh(model)
  const car = carMesh.group
  car.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = true
      // Bodywork shadows itself: the underside of the floor, the inside of the
      // sidepods and the cockpit are all dark because something above them is
      // in the way, and without this they are lit as if nothing were.
      object.receiveShadow = true
    }
  })
  car.add(carMesh.contact)
  stage.add(car)

  const lapIndex = track ? buildTrackIndex(track) : null
  const onTrack = createTrackPosition()

  const glow = createGlow(renderer, scene, camera)
  const clock = createGpuClock(renderer)
  const pace = createPacer(renderer.getPixelRatio())

  // Camera state, render-side only. Starts behind the car's spawn pose.
  const cameraTarget = new THREE.Vector3()
  const lookTarget = new THREE.Vector3()
  const cameraShake = new THREE.Vector3()
  const lag = new THREE.Vector3()
  let cameraInitialised = false
  let lastFrameTime = performance.now()

  let view: View = 'helmet'
  const head = createHead(model.eye)
  const visor = buildVisor(model.visor)
  scene.add(visor.mesh)
  const showView = (): void => {
    const inside = view === 'helmet'
    visor.mesh.visible = inside
    carMesh.helmet.visible = !inside
    carMesh.fadePillar(inside)
  }
  showView()
  // Reused, not rebuilt each frame: a fresh object per frame at 60Hz is the GC
  // pressure `World` is kept plain and mutable to avoid.
  const carPose = { x: 0, z: 0, heading: 0, pitch: 0, roll: 0 }
  /**
   * Render clock, seconds. Drives the shake only.
   *
   * Accumulated from frame deltas rather than read off `world.time`, because the
   * shake is cosmetic and must not be tied to the physics clock — and because
   * `performance.now()` is a large number whose sines lose precision.
   */
  let elapsed = 0

  // Body attitude, smoothed across frames rather than snapped to the solver's
  // latest accelerations, which step visibly when a tyre lets go.
  let pitch = 0
  let roll = 0
  /** Heat in the front and rear discs. */
  const discs = [0, 0]
  /** Where each wheel is from the middle of the car, and how high it is riding. */
  const { frontAxle, rearAxle, frontWheel, rearWheel } = model.dimensions
  const wheelAt = [
    [-frontWheel, frontAxle],
    [frontWheel, frontAxle],
    [-rearWheel, rearAxle],
    [rearWheel, rearAxle],
  ] as const
  const ride = [0, 0, 0, 0]

  const resize = (): void => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
    glow.resize()
  }

  const inspect: Inspection = { scene, camera, gl: renderer, photo: null }

  let startedAt = 0

  return {
    inspect,
    start(world) {
      startedAt = world.time
    },
    draw(world, alpha) {
      const player = world.cars[0]
      if (player) {
        const now = performance.now()
        city?.startLights(columnsLit((world.time - startedAt) / 1000))
        // Render-side dt, clamped. Every smoothing and animation below is
        // cosmetic and must not depend on the physics clock — the two run at
        // different rates, and coupling them would put framerate into the sim.
        const dt = Math.min((now - lastFrameTime) / 1000, 0.1)
        lastFrameTime = now
        const sharpness = pace(dt, clock.last())
        if (sharpness !== null) {
          renderer.setPixelRatio(sharpness)
          glow.resize()
        }

        // Interpolate between the last two physics states rather than snapping to
        // the latest — steps and refreshes drift, and snapping reads as stutter.
        const x = lerp(player.previousPosition.x, player.position.x, alpha)
        const z = lerp(player.previousPosition.z, player.position.z, alpha)
        const heading = lerpAngle(player.previousHeading, player.heading, alpha)

        car.position.set(x, 0, z)
        // A y-rotation of `heading` maps the mesh's local +z onto (sin h, cos h),
        // which is exactly the forward vector the physics uses.
        car.rotation.y = heading

        // Walk the shadow box along with the car, keeping the sun's direction
        // fixed. Both the light and its target move by the same offset, so the
        // shadows never swing as the car drives — only what is inside the box
        // changes.
        sun.target.position.set(x, 0, z)
        sun.position.set(x + sunOffset.x, sunOffset.y, z + sunOffset.z)

        // Steering, wheel rotation, and the body leaning on its springs. The
        // wheels hang off the car group and the bodywork off `body`, so the
        // attitude below leans the car without tilting the tyres off the road.
        const telemetry = player.telemetry
        const wheels = wheelAngles(player.input.steer, telemetry.speed, dt, {
          front: model.dimensions.frontTyreRadius,
          rear: model.dimensions.rearTyreRadius,
        })
        for (const steered of carMesh.steering) steered.rotation.y = wheels.steer
        for (const [i, spin] of carMesh.spinning.entries()) {
          spin.rotation.x += i < 2 ? wheels.frontSpin : wheels.rearSpin
        }

        // At 45kph a wheel goes round six times a second, and nobody can read it.
        carMesh.setTurning(Math.abs(telemetry.speed) > 12)

        if (lapIndex) {
          // The lamps are placed by distance round the lap, so the paint has to know
          // how far round it is.
          locate(lapIndex, x, z, onTrack)
          const { road } = carMesh
          road.at.value.set(x, z, onTrack.distanceAlong)
          road.across.value.set(
            onTrack.lateralOffset,
            onTrack.width + onTrack.wallRight - LAMP_REACH,
          )
          road.way.value.set(Math.cos(onTrack.heading), Math.sin(onTrack.heading))
          scene.environmentRotation.y = -onTrack.heading
        }

        const attitude = bodyAttitude(telemetry.longitudinalG, telemetry.lateralG)
        pitch = approach(pitch, attitude.pitch, carMotion.attitudeStiffness, dt)
        roll = approach(roll, attitude.roll, carMotion.attitudeStiffness, dt)
        carMesh.body.rotation.set(pitch, 0, roll)
        if (track && lapIndex) {
          const here = track.samples[onTrack.sampleIndex]
          const turned = heading - onTrack.heading
          wheelAt.forEach(([out, ahead], i) => {
            const lateral =
              onTrack.lateralOffset + out * Math.cos(turned) + ahead * Math.sin(turned)
            const kerbed = lateral < 0 ? here?.kerbLeft : here?.kerbRight
            const target = wheelRide(
              kerbed ? Math.abs(lateral) - onTrack.width : 0,
              onTrack.distanceAlong + ahead + out * 3,
              telemetry.speed,
            )
            // A kerb begins between two samples; a wheel does not jump onto it.
            ride[i] = approach(ride[i]!, target, 45, dt)
          })
        }
        carMesh.setRide(ride)
        // The rears do less of the work, and the hybrid takes some of that.
        discs[0] = discHeat(discs[0]!, player.input.brake, telemetry.speed, dt)
        discs[1] = discHeat(discs[1]!, player.input.brake * 0.6, telemetry.speed, dt)
        carMesh.setBrakes(discs[0], discs[1])
        carMesh.cockpit.update(player, dt)
        carMesh.setWings(player.wings)
        carMesh.setRainLight(player.electricPower < -1000 && elapsed % 0.25 < 0.14 ? 1 : 0)

        if (!track) {
          // Snap the grid in whole squares so the reference lines never appear
          // to slide under the car, which would read as the car standing still.
          grid.position.x = Math.round(x / GRID_SPACING) * GRID_SPACING
          grid.position.z = Math.round(z / GRID_SPACING) * GRID_SPACING
          ground.position.x = grid.position.x
          ground.position.z = grid.position.z
        }

        const inside = view === 'helmet'
        const rig = inside
          ? head.update(player, dt)
          : rigFor(view as CameraView, tuning, model.onboard)
        if (inside) visor.update(player, dt)
        // The onboard rigs ride the body, so they get the smoothed lean the
        // bodywork is already using rather than the solver's raw accelerations.
        carPose.x = x
        carPose.z = z
        carPose.heading = heading
        carPose.pitch = pitch
        carPose.roll = roll
        cameraPose(rig, carPose, cameraTarget, lookTarget)
        // Set before `lookAt`, which reads it to build the view matrix.
        cameraUp(rig, carPose, camera.up)
        if (inside) head.tilt(camera.up, heading)
        // Out of the simulation's axes and into the renderer's. See `stage`.
        cameraTarget.x *= -1
        lookTarget.x *= -1
        camera.up.x *= -1

        const speed = Math.hypot(player.velocity.x, player.velocity.z)

        if (!cameraInitialised || rig.stiffness === null) {
          // Bolted to the car: no spring, or the shot slides around inside the
          // tub. Also the first frame of any view, so switching cameras cuts
          // rather than sweeping across the circuit.
          camera.position.copy(cameraTarget)
          cameraInitialised = true
        } else {
          // Exponential smoothing, framerate-independent. The lag is the point:
          // a rigidly-attached camera reads as "no speed" and gets misdiagnosed
          // as a physics problem (PLAN.md, M1).
          const t = 1 - Math.exp(-rig.stiffness * dt)
          camera.position.lerp(cameraTarget, t)
          // A spring's lag grows with speed without limit, and at 300kph this one
          // left the car a dot in the distance.
          lag.copy(camera.position).sub(cameraTarget).clampLength(0, MAX_LAG)
          camera.position.copy(cameraTarget).add(lag)
        }

        // Vibration from what is under the tyres, added *after* the spring: a
        // 6/s spring is a low-pass filter, and a 6Hz wobble fed through it as a
        // target comes out the far side as almost nothing. Eye and look-at move
        // together, so the camera is shaken rather than aimed somewhere else —
        // repointing it at 60Hz reads as a fault, not as a kerb.
        elapsed += dt
        shakeOffset(
          shakeAmount(rig, speed, player.surface.grip, player.impact),
          elapsed,
          cameraShake,
        )
        camera.position.add(cameraShake)
        lookTarget.add(cameraShake)

        camera.lookAt(lookTarget)

        // FOV widens with speed. Cheap, and it does more for the sensation of
        // pace than any amount of extra geometry.
        const fov = fovFor(rig, speed)
        if (Math.abs(camera.fov - fov) > 0.01) {
          camera.fov = fov
          camera.updateProjectionMatrix()
        }
      }

      visor.mesh.visible = view === 'helmet' && !inspect.photo
      if (inspect.photo) {
        const { eye, look, fov } = inspect.photo
        car.localToWorld(camera.position.set(...eye))
        camera.up.set(0, 1, 0)
        camera.lookAt(car.localToWorld(lookTarget.set(...look)))
        camera.fov = fov
        camera.updateProjectionMatrix()
      }

      // The dome rides the camera, so it is always the same distance away and
      // can never be driven out of. Done after the camera has been moved for
      // this frame, or the sky lags the view by one frame at the horizon.
      sky.position.copy(camera.position)

      // The scenery is in the simulation's axes, so its x is the other way round.
      const [seenX, seenZ] = [-camera.position.x, camera.position.z]
      city?.update(seenX, seenZ, elapsed)
      for (const mesh of nearby) mesh.visible = inRange(mesh, seenX, seenZ)

      clock.begin()
      glow.render()
      clock.end()
    },
    resize,
    cycleView() {
      view = VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length] ?? 'helmet'
      showView()
      // Cut, don't sweep: letting the chase spring travel from the roll hoop to
      // nine metres behind the car turns a camera change into a fly-by.
      cameraInitialised = false
      return view
    },
    view: () => (view === 'helmet' ? head.rig : rigFor(view, tuning, model.onboard)),
    dispose() {
      // The circuit is the one large allocation here — a few megabytes of
      // buffers that the GPU keeps until it is told otherwise.
      if (trackMesh) disposeAll([trackMesh])
      ground.geometry.dispose()
      ;(ground.material as THREE.Material).dispose()
      disposeGrain()
      sky.geometry.dispose()
      sky.material.dispose()
      carMesh.dispose()
      trackside?.dispose()
      city?.dispose()
      reflections.dispose()
      glow.dispose()
      visor.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
