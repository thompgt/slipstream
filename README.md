# Slipstream

A Formula 1 simulator that runs in the browser, built out in the open. You sit behind the
visor of Charles Leclerc's 2026 Ferrari and drive Marina Bay at night, on a hand-written
vehicle model.

An unofficial fan project. Not affiliated with Formula 1, Ferrari, McLaren,
Charles Leclerc or the estate of Ayrton Senna.

TypeScript · Vite · Three.js · custom vehicle physics · no install, static deploy.

## Tech Stack

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-000000?style=for-the-badge&logo=threedotjs&logoColor=white)
![WebGL](https://img.shields.io/badge/WebGL-990000?style=for-the-badge&logo=webgl&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white)
![ESLint](https://img.shields.io/badge/ESLint-4B32C3?style=for-the-badge&logo=eslint&logoColor=white)

> **Status: the driving is in, the racing is not.** See [PRD.md](PRD.md) for the plan.
>
> **The circuit.** The current 4.927km, 19-corner Marina Bay layout from a surveyed
> centreline, floodlit, with walls, debris fence, braking boards, skyline and landmarks in
> their real places. The pit lane is there too, traced from the map: it leaves after the
> last corner, runs behind the pit wall past the garages, and rejoins inside Turn 1. You can
> drive it, though nothing enforces a speed limit or services the car. One sample table feeds the road you see, the walls you hit, the grip
> under each tyre and the laps you are credited with. Track widths, kerbs and wall distances
> are estimates.
>
> **The car.** 768kg plus fuel on a 3.4m wheelbase, with four tyres that each have their own
> load, slip and surface. About 400kW of engine and up to 350kW of motor, fed by a battery
> that runs flat if you let it. Eight gears you change yourself, and wings that open on the
> straights. A scripted driver laps within 3% of the 2026 pole of 1:31.373 with traction
> control and ABS on, and `npm run test` checks that it still does.
>
> **The view.** From inside the helmet: your head is thrown about by the g-forces and looks
> into corners, and the steering wheel carries a live dash. **C** cycles to the chase, T-cam
> and halo cameras. Wheels ride up over the kerbs with the suspension arms following them, and
> the brake discs glow in a big stop. Both are drawn, and neither changes how the car drives.
>
> **The damage.** Hitting a wall takes the car apart aerodynamically. Lose the front wing and
> it understeers; lose the rear and it is quicker in a straight line and terrifying in a
> corner. It is not drawn on the bodywork yet.
>
> **Not there yet.** Sound, menus, other cars, tyre wear and temperature, fuel burn, visible
> wheelspin and lock-ups, hills and banking, working mirrors.

Play it: **<https://thompgt.github.io/slipstream/>**

## Quick start

```bash
npm install
npm run dev
```

Then open the printed URL and choose a car: the 2026 Ferrari, or the 1988 McLaren MP4/4 with
turbo lag, no battery and no moving wings. The choice and each car's best lap are kept in the
browser. `?car=ferrari-2026` or `?car=mclaren-1988` in the address skips the question.

| Action                | Keyboard        | Gamepad    |
| --------------------- | --------------- | ---------- |
| Steer                 | A / D or arrows | Left stick |
| Throttle / brake      | W / S or arrows | RT / LT    |
| Upshift / downshift   | E / Q           | A / X      |
| Automatic gears       | G               |            |
| Boost (hold)          | Shift           | B          |
| Straight Mode         | Space           | RB         |
| Traction control, ABS | H               |            |
| Camera                | C               |            |
| Restart               | R               |            |
| Change car            | V               |            |
| Telemetry / tuning    | \` / T          |            |

Gears start in automatic and both aids start on. Straight Mode opens only where the dash
says READY and closes when you brake. A downshift that would over-rev is refused and the
gear number turns red.

## Commands

| Command             | Purpose                                       |
| ------------------- | --------------------------------------------- |
| `npm run dev`       | Dev server with hot reload                    |
| `npm run check`     | Typecheck + lint + test — run before a commit |
| `npm run typecheck` | `tsc --noEmit`                                |
| `npm run lint`      | ESLint, including the module-boundary rules   |
| `npm run test`      | Unit tests (Vitest)                           |
| `npm run build`     | Production build to `dist/`                   |
| `npm run preview`   | Serve the production build locally            |
| `npm run format`    | Format with Prettier                          |

## Documentation

- **[PRD.md](PRD.md)** — audit of the current build and the proposed next version: one 2026
  Ferrari at Marina Bay. Draft, awaiting review.
- **[PLAN.md](PLAN.md)** — milestones, definitions of done, risks, effort. Includes a
  reality check on the four-week scope.
- **[ARCHITECTURE.md](ARCHITECTURE.md)** — module boundaries, data flow, state ownership,
  and why the game loop is separate from the render loop.
- **[STACK.md](STACK.md)** — every tech choice with a credible alternative and the signal
  that should make you switch.
- **[CLAUDE.md](CLAUDE.md)** — conventions and rules, condensed.

## Design in one paragraph

Physics runs at a fixed 60Hz in slices of identical length, decoupled from rendering,
which interpolates between the two most recent simulation states. That keeps the car
feeling identical on a 60Hz laptop and a 144Hz monitor, stops a backgrounded tab from
exploding the simulation, and lets the whole sim run headlessly in Node under test. The
vehicle model is hand-rolled rather than a rigid-body engine — cheaper, testable, and it
puts the tyre-grip curve directly under your fingers, which is where the handling feel
actually comes from. It began as a 2D bicycle model, which is still how the tyre forces are
evaluated; vertical load is now solved per wheel, so anti-roll bars, roll centres and a
lifted inside wheel already mean something. Per-wheel slip is the next step. The circuit
reaches the physics as two numbers and a plane — a grip multiplier, a drag multiplier, and
the face of whichever barrier the bodywork is currently inside — so the vehicle model still
runs in Node with no track at all, which is what keeps it testable.

## Licence

MIT

## Credits

Marina Bay centreline adapted from [bacinger/f1-circuits](https://github.com/bacinger/f1-circuits)
(MIT licence, Copyright (c) Tomislav Bacinger).

Pit lane, building, tower, street, bridge and shoreline outlines traced from [OpenStreetMap](https://www.openstreetmap.org/copyright),
© OpenStreetMap contributors, available under the Open Database Licence (ODbL).
