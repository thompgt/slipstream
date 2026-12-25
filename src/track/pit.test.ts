import { describe, expect, it } from 'vitest'
import { createWallContact } from '../core/world'
import { createWallQuery } from './barriers'
import { MARINA_BAY_PIT, marinaBay } from './circuits/marinaBay'
import { barrierLateral } from './layout'
import { buildTrackIndex, createTrackPosition, locate } from './query'

const track = marinaBay()
const index = buildTrackIndex(track)
const walls = createWallQuery(index)
const out = createWallContact()

/** The sample `at` metres from the line, and a point `left` metres to its left. */
const place = (at: number, left: number) => {
  const i = Math.round(((at + track.length) % track.length) / track.spacing) % track.samples.length
  const s = track.samples[i]!
  return { s, x: s.x - Math.cos(s.heading) * left, z: s.z + Math.sin(s.heading) * left }
}

describe('the pit lane', () => {
  it('is one lane from entry to exit, wide enough to drive', () => {
    const beside = track.samples.filter((s) => s.pit)
    expect(beside.length * track.spacing).toBeGreaterThan(640)
    for (const { pit } of beside) expect(pit!.outer - pit!.inner).toBeGreaterThan(1.8)
  })

  it('can be driven end to end without touching anything', () => {
    for (let at = -280; at <= 340; at += 2) {
      const { pit } = place(at, 0).s
      const { x, z } = place(at, (pit!.inner + pit!.outer) / 2)
      expect(walls(x, z, 1, out), `at ${at}`).toBe(false)
      expect(locate(index, x, z, createTrackPosition()).surface, `at ${at}`).toBe('asphalt')
    }
  })

  it('has a wall that is solid from both sides', () => {
    const { s } = place(0, 0)
    const face = barrierLateral(s.width, s.wallLeft)
    const road = place(0, face - 0.5)
    expect(walls(road.x, road.z, 1, out)).toBe(true)
    // At the line the road points along +z, so right is +x.
    expect(out.normalX).toBeCloseTo(1, 1)
    const lane = place(0, s.pit!.inner + 0.5)
    expect(walls(lane.x, lane.z, 1, out)).toBe(true)
    expect(out.normalX).toBeCloseTo(-1, 1)
    expect(out.depth).toBeCloseTo(0.5, 1)
  })

  it('has garages on the far side that are solid too', () => {
    const { x, z } = place(0, place(0, 0).s.pit!.outer - 0.4)
    expect(walls(x, z, 1, out)).toBe(true)
    expect(out.normalX).toBeCloseTo(1, 1)
  })

  it('lets a car across at each end', () => {
    for (const at of [-280, 300]) {
      for (let left = 0; left < place(at, 0).s.pit!.outer - 1.2; left += 0.5) {
        const { x, z } = place(at, left)
        expect(walls(x, z, 1, out), `${left}m left at ${at}`).toBe(false)
      }
    }
  })

  it('never reaches the centre of a corner it runs inside', () => {
    for (const s of track.samples) {
      if (s.pit) expect(-s.pit.outer * s.curvature).toBeLessThan(0.9)
    }
  })

  it('meets the ordinary wall at both ends', () => {
    const first = track.samples.findIndex(
      (s) => s.pit && s.distance > track.length + MARINA_BAY_PIT.keys[0]!.at - 5,
    )
    const last = track.samples.findIndex((s) => !s.pit && s.distance > 300) - 1
    for (const [inside, outside] of [
      [first, first - 1],
      [last, last + 1],
    ] as const) {
      const beyond = track.samples[outside]!
      const gap = track.samples[inside]!.pit!.outer - barrierLateral(beyond.width, beyond.wallLeft)
      expect(Math.abs(gap)).toBeLessThan(0.6)
    }
  })
})
