import { describe, expect, it } from 'vitest'
import type * as THREE from 'three'
import { marinaBay } from '../track/circuits/marinaBay'
import { buildBridges } from './bridges'
import { CIVIC, CIVIC_BLOCKS } from './civic'
import { clearanceOf } from './trackside'

const track = marinaBay()
const clearance = clearanceOf(track)

/** Points every couple of metres round a footprint. */
const outline = (plan: readonly (readonly [number, number])[]): [number, number][] =>
  plan.flatMap((a, i) => {
    const b = plan[(i + 1) % plan.length]!
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)
    return Array.from({ length: steps }, (_, k): [number, number] => [
      a[0] + ((b[0] - a[0]) * k) / steps,
      a[1] + ((b[1] - a[1]) * k) / steps,
    ])
  })

describe('the buildings of sector two', () => {
  it.each(CIVIC.map((building) => [building.name, building] as const))(
    'keeps %s behind the wall, steps and all',
    (_, { plan, order }) => {
      const gap = Math.min(...outline(plan).map(([x, z]) => clearance(x, z)))
      expect(gap).toBeGreaterThan(order ? 3.4 : 1.4)
    },
  )

  it('keeps the towers off the circuit', () => {
    for (const { x, z, width, depth, heading } of CIVIC_BLOCKS) {
      const [c, s] = [Math.cos(heading), Math.sin(heading)]
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].map(([u, v]): [number, number] => {
        const [a, b] = [(u! * width) / 2, (v! * depth) / 2]
        return [x + a * c + b * s, z - a * s + b * c]
      })
      for (const [px, pz] of outline(corners)) expect(clearance(px, pz)).toBeGreaterThan(1.4)
    }
  })

  it('leaves room under the bridge for a car', () => {
    const bridge = buildBridges(track).find((o) => o.name === 'andersonBridge') as THREE.Mesh
    const at = bridge.geometry.getAttribute('position')
    // To the nearest half metre: there are thirty thousand corners, mostly shared.
    const low = new Set<string>()
    for (let i = 0; i < at.count; i++) {
      if (at.getY(i) < 0.2 || at.getY(i) > 4) continue
      low.add([at.getX(i), at.getZ(i)].map((v) => Math.round(v * 2) / 2).join())
    }
    const inTheWay = [...low].filter((key) => {
      const [x, z] = key.split(',').map(Number) as [number, number]
      return clearance(x, z) < 0
    })
    expect(low.size).toBeGreaterThan(100)
    expect(inTheWay).toEqual([])
  })
})
