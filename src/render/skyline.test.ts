import { describe, expect, it } from 'vitest'
import { marinaBay } from '../track/circuits/marinaBay'
import { waterTest } from './city'
import { SANDS_TOWERS, SURVEYED } from './skyline'
import { clearanceOf } from './trackside'

const clearance = clearanceOf(marinaBay())
const isWater = waterTest()

/** Points every few metres round every tower that reaches the ground. */
const feet = [...SURVEYED, ...SANDS_TOWERS]
  .filter(({ base }) => base === 0)
  .map(({ plan, top }) => ({
    name: `${plan[0]!.map(Math.round).join()} (${top}m)`,
    outline: plan.flatMap((a, i) => {
      const b = plan[(i + 1) % plan.length]!
      const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3))
      return Array.from({ length: steps }, (_, k) => [
        a[0] + ((b[0] - a[0]) * k) / steps,
        a[1] + ((b[1] - a[1]) * k) / steps,
      ])
    }),
  }))

describe('the towers', () => {
  it('stand clear of the circuit', () => {
    const inTheWay = feet.filter(({ outline }) => outline.some(([x, z]) => clearance(x!, z!) < 1.4))
    expect(inTheWay.map(({ name }) => name)).toEqual([])
  })

  it('stand on dry land', () => {
    const wet = feet.filter(({ outline }) => outline.some(([x, z]) => isWater(x!, z!)))
    expect(wet.map(({ name }) => name)).toEqual([])
  })
})
