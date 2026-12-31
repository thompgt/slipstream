/**
 * Choosing a car, before anything else is built.
 *
 * Real buttons, so Tab, Enter and a screen reader work without being taught to. The
 * arrows are added because that is what a hand already on the driving keys will try.
 */

import { CARS, DEFAULT_CAR, type CarId } from '../core/cars'
import { CAR_PICTURES } from './carPictures'
import { lapTime } from './lapTime'

export interface CarChoice {
  /** The car driven last time, which starts out picked. */
  last: CarId | null
  best: (id: CarId) => number | null
}

/** Long enough for the browser to paint once before building the car blocks it. */
const PAINT = 60

export function chooseCar(parent: HTMLElement, { last, best }: CarChoice): Promise<CarId> {
  const root = document.createElement('main')
  root.id = 'choose'
  const add = (to: HTMLElement, tag: string, text: string, name = ''): HTMLElement => {
    const element = document.createElement(tag)
    element.textContent = text
    if (name) element.className = name
    to.append(element)
    return element
  }
  add(root, 'h1', 'Choose your car')
  const cards = add(root, 'div', '', 'cards')
  const hint = add(root, 'p', 'Arrow keys to look, Enter to drive.', 'hint')

  return new Promise((resolve) => {
    let picked: HTMLButtonElement | undefined
    // Marked by class as well as focus, which does not show until the page has focus.
    const pick = (button: HTMLButtonElement | undefined): void => {
      picked?.classList.remove('picked')
      picked = button
      picked?.classList.add('picked')
      if (document.activeElement !== picked) picked?.focus()
    }
    const buttons = (Object.keys(CARS) as CarId[]).map((id) => {
      const car = CARS[id]
      const button = document.createElement('button')
      button.type = 'button'
      const picture = add(button, 'span', '', 'picture')
      // Our own drawing, not anything typed in.
      picture.innerHTML = CAR_PICTURES[id]
      add(button, 'strong', `${car.year} ${car.name}`)
      add(button, 'span', `${car.driver}  ${car.number}`, 'driver')
      for (const fact of car.facts) add(button, 'span', fact)
      const lap = best(id)
      add(button, 'span', lap === null ? 'No lap set yet' : `Best lap ${lapTime(lap)}`, 'best')
      button.addEventListener('focus', () => pick(button))
      button.addEventListener('click', () => {
        pick(button)
        window.removeEventListener('keydown', onKey)
        hint.textContent = `Getting the ${car.name} ready…`
        for (const each of buttons) each.disabled = true
        button.classList.add('chosen')
        setTimeout(() => {
          root.remove()
          resolve(id)
        }, PAINT)
      })
      cards.append(button)
      return button
    })

    // On the window, so that a click on the background does not stop the keys working.
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Enter' && document.activeElement !== picked) picked?.click()
      const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
      if (way === undefined) return
      e.preventDefault()
      const from = buttons.findIndex((button) => button === picked)
      pick(buttons[(from + way + buttons.length) % buttons.length])
    }
    window.addEventListener('keydown', onKey)
    parent.append(root)
    pick(buttons[Object.keys(CARS).indexOf(last ?? DEFAULT_CAR)])
  })
}
