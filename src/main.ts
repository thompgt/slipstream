/**
 * Composition root.
 *
 * The only file that knows the full module graph. It wires modules together and
 * owns nothing else — every module below depends strictly downward
 * (ARCHITECTURE.md).
 */

import { createDriver, type Driver } from './ai/driver'
import { CARS, carFromAddress, type CarId } from './core/cars'
import { inputFeel } from './core/feel'
import { createLoop } from './core/loop'
import { BATTERY_CAPACITY, createWorld, createCar } from './core/world'
import { createMemory } from './game/memory'
import { createRaceDirector } from './game/race'
import { createInputSampler } from './input'
import { resetCar, stepCar } from './physics/car'
import { CAR_SETUPS } from './physics/cars'
import { driverLimits } from './physics/limits'
import { peakSlipAngle } from './physics/tyre'
import { createSurfaceQuery, createWallQuery } from './track/barriers'
import { marinaBay } from './track/circuits/marinaBay'
import { buildTrackIndex } from './track/query'
import { cameraSetup } from './render/cameraSetup'
import { CAR_MODELS } from './render/cars'
import { createRenderer } from './render/renderer'
import { chooseCar } from './ui/carSelect'
import { createDebugOverlay } from './ui/debugOverlay'
import { createHud } from './ui/hud'
import { lapTime } from './ui/lapTime'
import { createTuningPanel, type TuningPanel } from './ui/tuningPanel'

const debugElement = document.getElementById('debug')
if (!debugElement) throw new Error('#debug element missing from index.html')

const memory = createMemory(() => window.localStorage)

/**
 * Ask, unless the address already says. The answer goes into the address, so a reload
 * is the same car again and the address without it is the way back to the choice.
 */
async function pickCar(circuit: string): Promise<CarId> {
  const asked = carFromAddress(location.search)
  if (asked) return asked
  const chosen = await chooseCar(document.body, {
    last: memory.car(),
    best: (id) => memory.best(id, circuit),
  })
  const address = new URL(location.href)
  address.searchParams.set('car', chosen)
  history.replaceState(null, '', address)
  return chosen
}

// Built once, at load. The circuit is handed to the two systems that need it
// rather than parked on `World`: `core/` imports nothing, so it cannot name a
// type that lives in `track/`, and passing it here costs one line while keeping
// the module table honest. See ARCHITECTURE.md.
const track = marinaBay()

// One id picks the car, and everything that depends on which car it is comes from
// that id here. See `core/cars.ts`.
const carId = await pickCar(track.name)
memory.rememberCar(carId)
const setup = CAR_SETUPS[carId]
// Only the chosen car's looks are fetched.
const model = await CAR_MODELS[carId]()

const world = createWorld()
const player = createCar(0, true)
world.cars.push(player)
// On by default: half a tonne of downforce and a thousand horsepower are not
// drivable on a keyboard, where every press is a full pedal.
player.assists.tractionControl = true
player.assists.antiLock = true

const trackIndex = buildTrackIndex(track)
const race = createRaceDirector(trackIndex)
race.recall(player, memory.best(carId, track.name))
// The barriers stop being scenery. Handed to the physics rather than read off
// the car, because a wall cannot tolerate a step of lag — see `stepCar`.
const walls = createWallQuery(trackIndex)
const surfaces = createSurfaceQuery(trackIndex)

const input = createInputSampler(window)
const renderer = createRenderer(document.body, { car: model, track })
const overlay = createDebugOverlay(debugElement)
// Tuning telemetry, not a dashboard. Backquote brings it back.
overlay.toggle()
const hud = createHud(document.body, CARS[carId].features)

const degrees = (radians: number): string => `${((radians * 180) / Math.PI).toFixed(1)}°`

// Set from the console in development to have the car drive itself. See the end.
let autopilot: Driver | null = null
// A best lap is only kept if the player drove it, in the car as it comes: not the
// autopilot, and not with the tuning panel's sliders in reach.
let countsAsBest = true

const loop = createLoop({
  step(dt) {
    const speed = Math.hypot(player.velocity.x, player.velocity.z)
    player.input = input.sample(dt / 1000, speed)
    if (autopilot) Object.assign(player.input, autopilot(player))
    stepCar(player, dt, setup, walls, surfaces)
    world.time += dt
    // After the car has moved, and before the next step reads the surface it
    // ended up on: laps, standings, and what is under the wheels.
    race.update(world)
  },

  render(alpha) {
    renderer.draw(world, alpha)
  },

  onFrame(stats) {
    const t = player.telemetry
    // Slip shown as a fraction of the tyre's peak: 1.0 is exactly at the limit,
    // above 1.0 the axle is past the peak and sliding. Far easier to read at a
    // glance mid-corner than raw degrees.
    const peak = peakSlipAngle(setup.tyres)

    overlay.set('speed', `${(t.speed * 3.6).toFixed(0)} kph`)
    overlay.set('gear', `${t.gear}   ${t.rpm.toFixed(0)} rpm`)
    overlay.set(
      'aids (G/H)',
      [
        player.assists.automaticGears ? 'auto gears' : 'manual gears',
        player.assists.tractionControl ? 'TC' : 'no TC',
        player.assists.antiLock ? 'ABS' : 'no ABS',
      ].join(', '),
    )
    overlay.set(
      'battery',
      `${((player.battery / BATTERY_CAPACITY) * 100).toFixed(0)}%   ${(
        player.electricPower / 1000
      ).toFixed(0)} kW${player.input.boost ? '   BOOST' : ''}`,
    )
    overlay.set(
      'wings',
      player.wings > 0.5
        ? 'straight mode'
        : player.wingsAllowed
          ? 'corner mode (Space)'
          : 'corner mode',
    )
    overlay.set('slip F/R', `${degrees(t.slipAngleFront)} / ${degrees(t.slipAngleRear)}`)
    overlay.set(
      'limit F/R',
      `${(Math.abs(t.slipAngleFront) / peak).toFixed(2)} / ${(
        Math.abs(t.slipAngleRear) / peak
      ).toFixed(2)}`,
    )
    overlay.set('grip F/R', `${t.gripUsageFront.toFixed(2)} / ${t.gripUsageRear.toFixed(2)}`)
    overlay.set(
      'load F/R',
      `${(t.loadFront / 1000).toFixed(1)} / ${(t.loadRear / 1000).toFixed(1)} kN`,
    )
    overlay.set('g long/lat', `${t.longitudinalG.toFixed(2)} / ${t.lateralG.toFixed(2)}`)
    overlay.set('downforce', `${(t.downforce / 1000).toFixed(1)} kN`)
    overlay.set('input', input.usingGamepad ? 'gamepad' : 'keyboard')
    overlay.set('camera', `${renderer.view().label}   (C)`)

    const timing = race.timing(player.id)
    if (countsAsBest && timing?.best) memory.keepBest(carId, track.name, timing.best)
    const where = race.positionOf(player.id)
    overlay.set('lap', `${player.lap}   ${lapTime(timing?.current ?? null)}`)
    overlay.set(
      'last / best',
      `${lapTime(timing?.last ?? null)} / ${lapTime(timing?.best ?? null)}`,
    )
    if (where) {
      overlay.set('track', `${(where.distanceAlong / 1000).toFixed(2)} km   ${where.surface}`)
      // Signed, because which side you ran wide on is the useful half of it.
      overlay.set('offset', `${where.lateralOffset.toFixed(1)} m of ${where.width.toFixed(1)}`)
    }

    overlay.update(stats)
    hud.update({
      car: player,
      // From inside the helmet the dash already says all of this.
      instruments: renderer.view().label !== 'helmet',
      lap: player.lap,
      current: lapTime(timing?.current ?? null),
      last: lapTime(timing?.last ?? null),
      best: lapTime(timing?.best ?? null),
    })
  },
})

window.addEventListener('resize', renderer.resize)

/**
 * Back to the start line, with no lap credited for the trip.
 *
 * `resetCar` clears the car's own lap and distance; the director has to be told
 * separately, or the reset reads as having driven backwards from wherever the
 * car was to the line — which on the far side of the circuit is a lap taken off
 * you for pressing R.
 */
const restart = (): void => {
  resetCar(player)
  race.restart(player, world)
  renderer.start(world)
}

/**
 * The tuning panel is a dev chunk, imported on the first `T` rather than at
 * startup.
 *
 * STACK.md counts `lil-gui` as a runtime dependency "a player who never presses
 * T never downloads" — which was only true of the `import()` inside the panel,
 * not of the call site. Constructing it eagerly requested the chunk on every
 * page load and put the whole GUI on screen before anyone asked for it, so `T`
 * hid the panel rather than opening it, as the README says it should.
 */
let panel: Promise<TuningPanel> | null = null
const toggleTuningPanel = (): void => {
  countsAsBest = false
  panel ??= createTuningPanel({ setup, feel: inputFeel, camera: cameraSetup }, restart)
  void panel.then((p) => p.toggle())
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) return
  if (e.code === 'Backquote') overlay.toggle()
  if (e.code === 'KeyR') restart()
  if (e.code === 'KeyT') toggleTuningPanel()
  if (e.code === 'KeyC') renderer.cycleView()
  // Loading the page again is also what clears the lap in progress.
  if (e.code === 'KeyV' && !e.ctrlKey && !e.metaKey) location.assign(location.pathname)
  if (e.code === 'KeyG') player.assists.automaticGears = !player.assists.automaticGears
  if (e.code === 'KeyH') {
    const on = !player.assists.tractionControl
    player.assists.tractionControl = on
    player.assists.antiLock = on
  }
})

// A known pose before the first frame is drawn. Deliberately no priming
// `stepCar` here: the loop owns the clock, and a step outside it advanced the
// car without advancing `world.time` — 16ms of simulation the game's only clock
// never saw, which is precisely the drift the fixed timestep exists to prevent.
restart()

loop.start()

// For looking at the circuit from a script or the console. Stripped from builds.
if (import.meta.env.DEV) {
  const drive = (on = true): void => {
    countsAsBest = false
    autopilot = on ? createDriver(track, driverLimits(setup)) : null
  }
  Object.assign(window, { slipstream: { world, player, track, renderer, drive } })
}
