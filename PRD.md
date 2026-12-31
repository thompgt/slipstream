# Slipstream PRD: one car, one circuit, done properly

**Status:** draft for review · **Date:** 2026-12-24 · **Audited commit:** `0abbe0b`

## Progress

As of 2026-12-24, taken out of phase order at the owner's request (circuit, car, helmet view).

**Done:** Marina Bay from survey data with walls per side; night lighting, city and
landmarks; 2026 mass, dimensions, power, battery, Boost and Straight Mode; manual and
automatic gears; four tyres with their own load, slip and surface; traction control and ABS;
new car model; helmet view with live dash; basic lap-time display; scripted lap test.

**Measured against section 5.1:** scripted lap within 3% of 1:31.373, but with both aids on
rather than off. 0 to 200km/h is about 3.9s, quicker than the 4.5 to 5.0s aimed for. Peak
cornering at 160km/h is about 3.2g, above the provisional 3g. No real telemetry was loaded:
the tyre and aero figures were fitted to the lap time.

**Also found and fixed:** the world was drawn as a mirror image, so right turned left.

**Still open from phases 1 to 4:** wheel rotation (visible wheelspin and lock-up), neutral and
clutch, remappable controls, pause, all sound, elevation in physics, sector validity on
screen, skid marks, sparks and smoke, mirrors, and a frame-rate check on a reference laptop.

## 1. Summary

Slipstream has a tested vehicle model, a good track pipeline and a clean architecture. It
is not yet a game: there is no HUD, menu, sound, manual gearbox or opponent, and a car left
alone on the start line drives itself backwards into the gravel.

This document defines the next version: **Charles Leclerc's 2026 Ferrari at Marina Bay,
Singapore, at night**, with the driving systems of a modern Codemasters F1 game. One car and
one circuit, finished, before a second of either.

_Changed December 2026:_ there is now a second car, the 1988 McLaren MP4/4, chosen on the start
screen. It shares the physics model and the circuit, and it is the one exception: the Ferrari and
Marina Bay are still what this document is about.

The reference is _EA SPORTS F1 25: 2026 Season Pack_, which is how Codemasters shipped the
2026 season; there is no separate "F1 2026" title [1].

**Recommendation:** keep the codebase and the browser stack. Fix the start-up bugs, then
upgrade the car, the circuit and the presentation in that order (section 8).

## 2. Goals and non-goals

### Goals

1. A player opens a URL, picks a session and drives a full, valid, timed lap of Marina Bay.
2. The car has a manual 8-speed gearbox, energy deployment, active aero, tyres, brakes and
   fuel that the driver manages.
3. A keyboard player can finish a clean lap with assists on; a wheel or pad player can turn
   every assist off.
4. Lap time and speed trace are close enough to the real 2026 car to be recognisable.
5. It holds 60fps within a stated budget.

### Non-goals for this version

- Other teams, drivers or circuits. Monza stays as a test circuit, not a menu item.
- Career mode, online multiplayer, driver ratings, commentary.
- Matching a AAA studio's asset fidelity. Hand-scanned cities and laser-scanned kerbs are
  out of reach here. The target is a convincing night street race, with the driving depth
  carrying the comparison.
- A phone version. Desktop browsers only.

## 3. Audit: what is there today

Method: clean clone of `main`, install, all checks, a run in a desktop browser, and headless
benchmarks that stepped `stepCar` directly. Figures below are measured unless marked "read".

### 3.1 What works and should be kept

| Asset                                                          | Evidence                                                  |
| -------------------------------------------------------------- | --------------------------------------------------------- |
| Fixed 60Hz simulation with interpolated rendering              | 60fps in the browser; about 2.5µs per car step            |
| Test suite                                                     | 230 tests pass in under 4s                                |
| Module boundaries enforced by lint                             | Physics runs in Node with no renderer or track            |
| Track pipeline: one sample table feeds road, laps, grip, walls | Read; also why a new circuit is affordable                |
| Barrier collision and aerodynamic damage                       | A 270km/h run into Turn 1 left the front wing 74% damaged |
| `InputState` shared by human and future AI                     | Read; makes replays and ghosts cheap                      |

### 3.2 Problems, by severity

**P0: broken when audited, all fixed on 2026-12-24 (phase 0)**

The clutch and neutral gear named in #2 were not needed for the fix and move to phase 1.
Live figures in this section describe the audited commit, not the current build.

| #   | Problem                                   | Evidence                                                                                                                                             | Cause                                                                                     | Fix                                                                                                                           |
| --- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1   | Fresh clones cannot install; deploys fail | `npm ci` exits with `ERESOLVE`. The last `main` deploy failed on 4 Sep 2026, so the live site is the 12 Aug build. Both open Dependabot PRs fail too | TypeScript 7 was merged; `typescript-eslint` needs `<6.1`                                 | Pin `typescript` to `~6.0.3` and have Dependabot ignore 7.x. **Tested:** install, lint, typecheck and all 230 tests then pass |
| 2   | The car drives backwards with no input    | From rest: 10km/h after 5s, 53km/h after 20s, 123km/h after 30s                                                                                      | Engine braking in `physics/car.ts` is always a rearward force, even at rest or in reverse | Make it oppose wheel rotation, fade to zero at rest, and add a clutch and neutral                                             |
| 3   | Phantom best laps                         | Wait 5s, press throttle: a "lap" of 0:06.4 becomes the best, and survives a reset                                                                    | Any forward crossing of the line counts. #2 rolls the car back over it first              | Require all sectors in order and a full lap of forward progress before timing counts                                          |
| 4   | Reverse has no speed limit                | Holding brake for 20s from rest reaches 172km/h backwards                                                                                            | Constant reverse force with no gear or limiter                                            | Real reverse gear, limited to about 30km/h                                                                                    |

**P1: stops it being an F1 game**

| #   | Problem                               | Evidence                                                                                                      | Fix (section) |
| --- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------- |
| 5   | No upshift or downshift               | `InputState` has no gear field; the gearbox is automatic only                                                 | 5.2           |
| 6   | The car is too slow                   | Tops out at 276km/h (README says 320). Peak power 524kW against about 750kW for a 2026 car [2]                | 5.1           |
| 7   | Not a 2026 car                        | Wheelbase 3.6m and width 2.0m; the rules say 3.4m, and 100mm narrower than 2025. Mass 740kg against 768kg [2] | 5.1           |
| 8   | No energy store, active aero or modes | No battery, Boost, Overtake or Straight Mode anywhere                                                         | 5.3           |
| 9   | No tyre, brake or fuel state          | Grip is constant for ever; no temperatures, wear or lock-up                                                   | 5.4           |
| 10  | Two wheels on a kerb behave like four | Tyre forces are per axle; the car is a point for surfaces                                                     | 5.1           |
| 11  | No player interface                   | The only UI is the debug text panel, which covers about a third of a narrow window. No menu, pause or prompts | 5.6           |
| 12  | Silent                                | `audio/engine.ts` is an empty placeholder                                                                     | 5.7           |
| 13  | No opponents or session rules         | `ai/driver.ts` is empty; race phase is never advanced; sector data is computed and never read                 | 5.5, 5.8      |

**P2: blocks Singapore specifically**

| #   | Problem                                    | Evidence                                                                                                                                                        | Fix                                                                                 |
| --- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 14  | Walls are always 16.7m past the track edge | One constant in `track/layout.ts`. A street circuit needs about 0.5 to 3m in many places. Two parts of Marina Bay are 37m apart, so today's walls would overlap | Barrier distance and type per side, per track node                                  |
| 15  | Hills and banking are drawn, not driven    | The road mesh uses elevation and banking; the car is always placed at height 0                                                                                  | Sample road height and slope in physics and rendering                               |
| 16  | Daylight only                              | One sun and a blue-sky dome, tuned for a Monza afternoon                                                                                                        | Night lighting rig (5.9)                                                            |
| 17  | Little rendering headroom                  | Existing test scene: 105,744 of 120,000 triangles and 86 of 150 draw calls with a six-car grid, before any city                                                 | Split the track into culled chunks, add detail levels, set a new budget (section 6) |

**P3: polish and hygiene**

- The car is plain red boxes-and-lofts with no livery or driver number; the halo blocks much
  of the cockpit view. An uncommitted local edit to `render/cameras.ts` already reworks the
  cockpit camera and should be finished or dropped before this work starts.
- The event bus (`collision`, `wheel-lock`, `lap-complete`) is written but never used.
- `npm audit` reports 16 issues (2 critical, in the Vite dev server). The production bundle
  is one 618kB chunk.
- `README.md` and `CLAUDE.md` state car dimensions and a top speed that are wrong (#6, #7).

## 4. Target experience

> You load the page and see the Ferrari in the Marina Bay pit lane at night. You choose
> Time Trial. Out of the last corner you hold the throttle, shift lights fill, and you pull
> each upshift yourself. Straight Mode opens the wings along the straight. You brake for
> Turn 1, click down through the gears, brush the inside kerb and hear the wall come back at
> you. The first sector goes green.

Sessions, in build order:

1. **Time Trial:** flying start, no wear, ghost of your best lap.
2. **Practice:** wear, fuel and damage on; free restarts.
3. **Race:** start lights, 3, 5 or 10 laps against AI in the same Ferrari model.

## 5. Requirements

Priority: **M** must have for the first release, **S** should have, **L** later.

### 5.1 Vehicle: 2026 Ferrari, car 16

- **M** 768kg minimum mass plus fuel, 3.4m wheelbase, 1.9m width [2].
- **M** Power unit: about 400kW combustion plus up to 350kW electric [2].
- **M** Four independent tyres, each with its own slip, load, surface and temperature. This
  replaces the per-axle solve and is the largest physics change.
- **M** Wheel rotation as state, so wheelspin and lock-up are real.
- **M** Speed-dependent aero with separate front and rear response for each wing mode.
- **S** Ride height, floor sealing and kerb strikes. Slipstream and dirty air arrive with AI.

**Calibration.** Do not tune by guesswork. Take Leclerc's public 2026 Singapore timing
telemetry (speed, gear, rpm, throttle, brake against distance; the FastF1 library is the
expected route, availability to be confirmed) and fit the car to it.

| Measure                                               | Today   | Target                                                 |
| ----------------------------------------------------- | ------- | ------------------------------------------------------ |
| Top speed, flat road                                  | 276km/h | At least 330km/h in Straight Mode with full deployment |
| 0 to 200km/h                                          | 5.7s    | 4.5 to 5.0s                                            |
| Peak braking from top speed                           | 4.1g    | 4.5 to 5.5g                                            |
| Sustained cornering, 160km/h                          | 2.0g    | Fitted to telemetry; provisional 2.5 to 3g             |
| Marina Bay lap, low fuel, no assists, scripted driver | n/a     | Within 3% of 1:31.373, the 2026 pole [3]               |
| Marina Bay lap, race trim                             | n/a     | Within 3% of 1:35.202, Leclerc's 2026 fastest lap [4]  |

The first four targets are design estimates, to be replaced once telemetry is loaded.

### 5.2 Gearbox

- **M** Sequential: 8 forward gears, neutral and reverse, with separate upshift and downshift
  inputs. Modes: manual, automatic.
- **M** `InputState` gains `shiftUp` and `shiftDown` as one-shot presses. A quick tap must
  never be lost, and replays must reproduce it exactly.
- **M** Hard rev limiter: torque is cut at the limit. Today the engine still makes 310Nm there.
- **M** A downshift that would over-rev is refused, with a sound and a HUD flash.
- **M** Shift lights, plus an optional suggested gear.
- **S** Clutch and anti-stall for race starts.

### 5.3 Energy and active aero

- **M** Battery charge with harvesting under braking and deployment limits. Per-lap recharge
  is more than double the previous 4MJ [2]; take the exact figure from the FIA regulations.
- **M** Boost: hold to deploy extra electrical power.
- **M** Straight Mode and Corner Mode for the front and rear wings. Straight Mode works only
  in marked zones and closes on braking.
- **S** Overtake Mode: available when within one second at the detection point [2]. Needs a
  car to chase, so it ships with AI. At Marina Bay detection is after Turn 16 and activation
  is at the exit of Turn 17 [5].

### 5.4 Tyres, brakes, fuel, damage

- **M** Soft, medium and hard with temperature and wear. Lock-ups cause flat spots.
- **M** Brake temperature, and brake bias adjustable while driving.
- **M** Fuel mass that burns off.
- **M** Visible damage to match the existing aero damage: wings bend, then detach.
- **S** Punctures, suspension damage. Pit stops for tyres and front wing.
- **L** Rain.

### 5.5 Circuit: Marina Bay

- **M** The current 19-corner, 4.927km layout, not the 23-corner one used before 2023 [5].
- **M** Centreline from the MIT-licensed `bacinger/f1-circuits` data. Checked: 116 points,
  4,931m, within 0.1% of official. The file is named `sg-2008`, so compare its corners with
  the current map before relying on it.
- **M** `track/` gains an importer from survey points. Today it accepts only straights and arcs.
- **M** Per-node width, kerb profile, barrier distance and type, run-off, elevation.
- **M** Three timed sectors, track limits, pit lane geometry, grid slots.
- **S** Recognisable surroundings, simplified: the grandstands, Anderson Bridge, the skyline.

No source reviewed gives track widths, kerb heights or Straight Mode zones for Marina Bay.
These need measuring from maps and onboard footage and are approximate until then.

### 5.6 Controls and interface

| Action                  | Keyboard        | Gamepad                |
| ----------------------- | --------------- | ---------------------- |
| Steer                   | A / D or arrows | Left stick             |
| Throttle / brake        | W / S or arrows | RT / LT                |
| **Upshift / downshift** | **E / Q**       | **A / X**              |
| Boost / Overtake        | Shift / F       | B / Y                  |
| Straight Mode           | Space           | RB                     |
| Brake bias              | `[` / `]`       | D-pad left / right     |
| Camera / look back      | C / V           | Right stick press / LB |
| Reset to track / pause  | R / Esc         | View / Menu            |

- **M** All controls remappable and saved. Steering wheels: read any axis, with calibration.
  Browsers offer no dependable force feedback, so it is not promised.
- **M** HUD: gear, speed, revs and shift lights, battery, wing mode, lap and sector times,
  delta to best, tyre and damage status, mini-map. The debug panel is hidden by default.
- **M** Main menu, session setup, pause, results, settings (controls, assists, graphics, sound).
- **M** Assists, each separate and shown on the HUD: automatic gears, traction control,
  anti-lock brakes, steering help, braking help, racing line, automatic energy and aero.
  First run offers a "keyboard" preset, since raw simulation is not drivable on keys.
- **M** Cameras: cockpit, T-cam, chase. **S** Replay with trackside cameras.

### 5.7 Audio

- **M** Engine note following revs and load, with shift cuts and limiter.
- **M** Tyre scrub, lock-up, kerb, wind, impact, and echo off nearby walls.
- **M** Starts only after a click, as browsers require.
- **S** Short radio-style text messages. No imitation of real people's voices.

### 5.8 Rules and opponents

- **M** Lap validity: ordered sectors, track limits, wrong-way detection, reset voids the lap.
- **M** Ghost from recorded inputs plus position keyframes.
- **S** AI that drives through `InputState`, starting with a fixed racing line and speed
  profile. The first scripted driver doubles as the automated lap-time test.
- **S** Start lights, jump starts, positions, car contact, penalties, results.

### 5.9 Presentation

- **M** Night: floodlit track, dark sky, glowing city, reflections on paint and visor. Light is
  mostly baked or faked, with one real-time shadow light, not hundreds of lamps.
- **M** A new car model with 2026 bodywork, cockpit, steering-wheel display and livery.
- **M** Skid marks, sparks, brake glow, tyre smoke. **S** Bloom and motion blur on "High".

## 6. Technical approach

**Stay on TypeScript, Three.js and Vite.** The physics, tests and track pipeline are the
valuable part and are engine-independent.

| Option                    | For                                                        | Against                                                           |
| ------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------- |
| **Browser (recommended)** | Instant to play and share; keeps 230 tests and all physics | Lower visual ceiling; no reliable wheel force feedback            |
| Godot                     | Native build, wheel support, editor                        | Rewrite, and visuals still need the same art work                 |
| Unreal                    | Closest to the reference visually                          | Full restart; heavy tooling; the art, not the engine, is the cost |

Changes to the architecture:

1. **Physics at 240Hz** in four substeps per 60Hz tick, needed for stable wheel rotation.
   At about 2.5µs per step today there is ample room.
2. **A car definition and a track definition** passed in as data, replacing the global
   `carSetup` and the hard-coded `monza()` call in `main.ts`.
3. **Session state machine** (menu, grid, lights, running, paused, finished) in `game/`.
4. **Use the event bus** for sound, effects and HUD messages.
5. **Asset loading** for glTF models and compressed textures, with a loading screen.
6. **Keep the WebGL renderer** for now; revisit WebGPU only if profiling calls for it.

Rendering budget (replaces the current one): 60fps at 1080p on a mid-range laptop, at most
250 draw calls and 500k visible triangles on "Medium", first load under 25MB. These are
starting figures. Confirm them with a stress scene on real hardware in phase 3 before art begins.

## 7. Risks

| Risk                                                                                | Response                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| The new tyre model is unstable or no fun                                            | Do it before any art. Keep the current handling tests, build beside the old model, switch when it passes                                        |
| Art takes over the project                                                          | Greybox Singapore must be fun first. Limit detail to what is seen at speed                                                                      |
| Ferrari, F1 and Leclerc are protected names and marks; the repo and site are public | See decision 2. Keep names, number and livery in one replaceable data file; use no official logos, sponsor marks, game assets or recorded audio |
| Bought or free car models with unclear licences                                     | Accept only assets with a recorded licence that permits redistribution                                                                          |
| Keyboard handling                                                                   | Test every phase on keys as well as a pad                                                                                                       |
| Conflict with older docs                                                            | `PLAN.md` still describes a four-week arcade game. On approval, this document replaces its milestones                                           |

## 8. Delivery plan

Each phase ends in something playable. Size is relative.

| Phase                     | Contents                                                                             | Size | Exit test                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------ | ---- | ---------------------------------------------------------------------------------------------------- |
| **0. Repair (done)**      | Problems 1 to 4, dependency audit, doc corrections                                   | S    | Clean `npm ci`; live site updated; car stays still for 60s untouched; no false lap possible in tests |
| **1. Drive it yourself**  | Manual gears, reverse, limiter, remappable controls, basic HUD, pause, engine sound  | M    | A full Monza lap using only manual shifts, debug panel closed                                        |
| **2. The 2026 car**       | Per-wheel tyres, wheel spin, new power and dimensions, energy, active aero, assists  | L    | Section 5.1 table met; clean lap on keyboard with assists                                            |
| **3. Greybox Singapore**  | Importer, per-node walls, elevation, sectors, lap validity, performance stress scene | L    | Scripted driver laps cleanly within 3% of target; walls match what is drawn                          |
| **4. Night race look**    | Car model and livery, floodlights, city, effects, full audio                         | L    | Budget met on the reference laptop                                                                   |
| **5. Time Trial release** | Menus, settings, ghost, wear, fuel, visible damage, Practice                         | M    | All **M** items done; a new player sets a valid lap without instructions                             |
| **6. Race**               | AI, contact, start lights, Overtake Mode, pit stops, results                         | L    | A 5-lap race against 5 cars finishes without intervention                                            |

Phase 2 and the importer in phase 3 touch different modules, so they can run in parallel.

## 9. Decisions needed

1. **Platform.** Stay in the browser? _Recommended: yes._
2. **Branding.** Real names on a public site carry some trademark risk even for a free project.
   Options: (a) names and number with an own-design red livery and no logos, clearly marked
   unofficial; (b) fictional branding in public, real names in a local-only file.
   _Recommended: (b) if the site stays public, since it changes nothing in the game itself._
3. **Main input device.** Keyboard, pad or wheel? This sets what phase 2 is tuned on.
   _Assumed: pad first, keyboard must work._
4. **First release.** Is Time Trial and Practice (through phase 5) enough, with racing after?
   _Recommended: yes._
5. **Reference laptop.** Which machine must hold 60fps?

## 10. Sources

1. [EA: F1 25 2026 Season Pack reveal](https://www.ea.com/games/f1/f1-25/news/f1-25-2026-season-pack-official-reveal)
2. [Formula1.com: 12 rule changes for 2026](https://www.formula1.com/en/latest/article/from-smaller-cars-to-a-bigger-budget-cap-12-rule-changes-you-need-to-know-in.56uUTFhB0z5j3iZfhC0rGP).
   It gives the width as a 100mm reduction; 1.9m follows from the previous 2.0m.
3. [Wikipedia: 2026 Singapore Grand Prix](https://en.wikipedia.org/wiki/2026_Singapore_Grand_Prix) (pole time)
4. [Formula1.com: 2026 Singapore fastest laps](https://www.formula1.com/en/results/2026/races/1296/singapore/fastest-laps)
5. [Formula1.com: Marina Bay circuit guide](https://www.formula1.com/en/latest/article/circuit-guide-everything-you-need-to-know-about-the-marina-bay-street-circuit.3d9yfiqIKoQhcMnRLESWbz)
   and [2026 circuit page](https://www.formula1.com/en/racing/2026/singapore/circuit)
6. [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits) (MIT)
