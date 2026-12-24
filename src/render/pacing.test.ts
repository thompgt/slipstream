import { describe, expect, it } from 'vitest'
import { createPacer } from './pacing'

const run = (ms: number, frames: number): number[] => {
  const pace = createPacer(1.5)
  const changes: number[] = []
  for (let i = 0; i < frames; i++) {
    const ratio = pace(ms / 1000)
    if (ratio !== null) changes.push(ratio)
  }
  return changes
}

describe('createPacer', () => {
  it('leaves a machine that keeps up alone', () => {
    expect(run(16.7, 2000)).toEqual([])
  })

  it('steps down while frames are slow, and stops at a readable size', () => {
    const changes = run(30, 3000)
    expect(changes[0]).toBeLessThan(1.5)
    expect(changes.at(-1)).toBe(0.6)
    expect(changes).toEqual([...changes].sort((a, b) => b - a))
  })

  it('ignores a hidden tab', () => {
    expect(run(400, 2000)).toEqual([])
  })
})
