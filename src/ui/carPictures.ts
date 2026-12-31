/**
 * Each car from the side, to one scale, so what the eye compares is true: the 1988 car
 * really is a metre shorter.
 *
 * Drawn here rather than rendered, because rendering them would mean fetching and
 * building every car before the player has chosen one.
 */

import type { CarId } from '../core/cars'

/** Metres: how far along the car from its tail, and height. */
type Outline = [number, number][]

const SCALE = 100
const ROOM = { width: 5.6, height: 1.08 }

const place = ([along, height]: [number, number]): string =>
  `${(along * SCALE).toFixed(1)} ${((ROOM.height - height) * SCALE).toFixed(1)}`

const shape = (outline: Outline, colour: string): string =>
  `<path d="M${outline.map(place).join('L')}Z" fill="${colour}"/>`

const wheel = (along: number, radius: number, rim: number): string => {
  const at = `cx="${along * SCALE}" cy="${(ROOM.height - radius) * SCALE}"`
  return (
    `<circle ${at} r="${radius * SCALE}" fill="#17181a"/>` +
    `<circle ${at} r="${rim * SCALE}" fill="#34363b"/>` +
    `<circle ${at} r="4" fill="#8d9096"/>`
  )
}

const helmet = (along: number, height: number, colour: string, visor: string): string =>
  `<circle cx="${along * SCALE}" cy="${(ROOM.height - height) * SCALE}" r="14" fill="${colour}"/>` +
  `<rect x="${along * SCALE}" y="${(ROOM.height - height - 0.03) * SCALE}" width="14" height="7" fill="${visor}"/>`

const drawing = (length: number, parts: string[]): string => {
  const margin = ((ROOM.width - length) / 2) * SCALE
  return (
    `<svg viewBox="0 0 ${ROOM.width * SCALE} ${ROOM.height * SCALE}" aria-hidden="true">` +
    `<g transform="translate(${margin} 0)">${parts.join('')}</g></svg>`
  )
}

const FERRARI = drawing(5.4, [
  // Floor, rear wing, body, white shoulder, halo, front wing, wheels.
  shape(
    [
      [0.3, 0.17],
      [1.0, 0.03],
      [3.6, 0.03],
      [3.6, 0.08],
      [0.9, 0.09],
      [0.3, 0.2],
    ],
    '#17181a',
  ),
  shape(
    [
      [0.02, 0.68],
      [0.02, 0.95],
      [0.43, 0.93],
      [0.52, 0.66],
      [0.25, 0.59],
    ],
    '#b3101b',
  ),
  shape(
    [
      [0.15, 0.22],
      [0.55, 0.36],
      [0.95, 0.55],
      [1.25, 0.73],
      [1.7, 0.88],
      [2.05, 0.93],
      [2.25, 0.9],
      [2.3, 0.68],
      [3.3, 0.62],
      [3.85, 0.56],
      [4.75, 0.4],
      [5.32, 0.22],
      [5.37, 0.18],
      [4.3, 0.16],
      [3.5, 0.09],
      [0.9, 0.1],
    ],
    '#b3101b',
  ),
  shape(
    [
      [0.35, 0.3],
      [0.8, 0.38],
      [1.55, 0.53],
      [2.25, 0.585],
      [2.3, 0.68],
      [2.25, 0.9],
      [2.05, 0.93],
      [1.7, 0.88],
      [1.25, 0.73],
      [0.95, 0.55],
      [0.55, 0.36],
    ],
    '#dedbd3',
  ),
  helmet(2.57, 0.7, '#d0101a', '#12151c'),
  `<path d="M${place([2.13, 0.66])}L${place([2.31, 0.8])}L${place([2.65, 0.85])}L${place([3.18, 0.86])}L${place([3.35, 0.6])}" fill="none" stroke="#222327" stroke-width="5"/>`,
  shape(
    [
      [4.8, 0.06],
      [4.8, 0.28],
      [5.0, 0.25],
      [5.25, 0.07],
    ],
    '#b3101b',
  ),
  wheel(0.7, 0.355, 0.2286),
  wheel(4.1, 0.3525, 0.2286),
])

const RED = '#e8340f'
const MCLAREN = drawing(4.394, [
  shape(
    [
      [0.12, 0.18],
      [0.55, 0.04],
      [3.0, 0.04],
      [3.0, 0.09],
      [0.6, 0.1],
      [0.12, 0.21],
    ],
    '#17181a',
  ),
  shape(
    [
      [0.0, 0.38],
      [0.0, 0.94],
      [0.49, 0.925],
      [0.49, 0.6],
      [0.19, 0.38],
    ],
    RED,
  ),
  shape(
    [
      [0.5, 0.14],
      [0.5, 0.43],
      [0.7, 0.55],
      [0.95, 0.665],
      [1.2, 0.735],
      [1.58, 0.765],
      [1.74, 0.81],
      [1.83, 0.77],
      [1.85, 0.6],
      [2.62, 0.572],
      [3.1, 0.52],
      [3.75, 0.355],
      [4.36, 0.18],
      [4.39, 0.12],
      [3.4, 0.09],
      [0.7, 0.09],
    ],
    '#ebe8e1',
  ),
  shape(
    [
      [0.5, 0.14],
      [0.5, 0.43],
      [0.7, 0.55],
      [0.8, 0.6],
      [1.57, 0.08],
      [0.7, 0.09],
    ],
    RED,
  ),
  shape(
    [
      [2.62, 0.572],
      [3.1, 0.52],
      [3.31, 0.47],
      [3.46, 0.12],
      [2.88, 0.12],
    ],
    RED,
  ),
  shape(
    [
      [2.48, 0.08],
      [2.48, 0.36],
      [3.08, 0.31],
      [3.25, 0.08],
    ],
    '#17181a',
  ),
  `<path d="M${place([1.74, 0.78])}L${place([1.76, 0.92])}" stroke="#ebe8e1" stroke-width="5"/>`,
  helmet(2.01, 0.7, '#f0c808', '#12151c'),
  shape(
    [
      [2.45, 0.57],
      [2.47, 0.71],
      [2.75, 0.67],
      [3.02, 0.53],
    ],
    'rgba(40,44,52,0.75)',
  ),
  shape(
    [
      [3.72, 0.05],
      [3.71, 0.47],
      [3.75, 0.475],
      [4.0, 0.24],
      [4.38, 0.12],
      [4.39, 0.045],
    ],
    '#d9d6cf',
  ),
  wheel(0.469, 0.33, 0.178),
  wheel(3.344, 0.32, 0.178),
])

export const CAR_PICTURES: Readonly<Record<CarId, string>> = {
  'ferrari-2026': FERRARI,
  'mclaren-1988': MCLAREN,
}
