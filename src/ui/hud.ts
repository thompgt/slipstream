/**
 * Lap times, and instruments for the cameras that cannot see the dash.
 *
 * Small on purpose. In the helmet view the steering wheel carries gear, speed and
 * charge, so all that is left to put on the glass is the clock.
 */

import type { CarFeatures } from '../core/cars'
import { BATTERY_CAPACITY, type Car } from '../core/world'

export interface HudState {
  car: Car
  /** Show gear, speed and power as well as the clock. */
  instruments: boolean
  lap: number
  current: string
  last: string
  best: string
}

export interface Hud {
  /** Call once per frame. Only touches the page when something has changed. */
  update: (state: HudState) => void
}

const controls = (has: CarFeatures): string[] => [
  'W A S D or arrows to drive.  E up a gear, Q down.  G switches automatic gears.',
  [
    has.hybrid ? 'Shift for Boost.' : '',
    has.activeAero ? 'Space for Straight Mode, where the dash says READY.' : '',
  ]
    .filter(Boolean)
    .join('  '),
  'H traction control and ABS.  C camera.  R restart.  V changes car.',
]

/** Speed, m/s, at which someone has clearly found the controls. */
const MOVING = 25

export function createHud(parent: HTMLElement, has: CarFeatures): Hud {
  const root = document.createElement('div')
  root.id = 'hud'

  const block = (name: string): { heading: HTMLElement; detail: HTMLElement; box: HTMLElement } => {
    const box = document.createElement('div')
    box.className = name
    const heading = document.createElement('strong')
    const detail = document.createElement('span')
    detail.style.whiteSpace = 'pre-line'
    box.append(heading, detail)
    root.append(box)
    return { heading, detail, box }
  }
  const times = block('times')
  const instruments = block('instruments')
  const keys = document.createElement('div')
  keys.className = 'keys'
  for (const line of controls(has).filter(Boolean)) {
    const row = document.createElement('div')
    row.textContent = line
    keys.append(row)
  }
  root.append(keys)
  parent.append(root)

  const write = (element: HTMLElement, text: string): void => {
    if (element.textContent !== text) element.textContent = text
  }

  return {
    update({ car, instruments: shown, lap, current, last, best }) {
      if (!keys.hidden && car.telemetry.speed > MOVING) keys.hidden = true

      write(times.heading, current)
      write(times.detail, `Lap ${lap + 1}\nLast ${last}\nBest ${best}`)

      instruments.box.hidden = !shown
      if (!shown) return
      write(instruments.heading, `${Math.round(car.telemetry.speed * 3.6)}`)
      const charge = Math.round((car.battery / BATTERY_CAPACITY) * 100)
      const wings = car.wings > 0.5 ? 'Straight Mode' : car.wingsAllowed ? 'Wings ready' : ''
      write(
        instruments.detail,
        [
          `Gear ${car.gear}`,
          has.hybrid ? `Battery ${charge}%` : '',
          has.turbo ? `Turbo ${Math.round(car.turboBoost * 100)}%` : '',
          has.hybrid && car.input.boost ? 'Boost' : '',
          has.activeAero ? wings : '',
        ]
          .filter(Boolean)
          .join('\n'),
      )
    },
  }
}
