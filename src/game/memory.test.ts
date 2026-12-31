import { describe, expect, it } from 'vitest'
import { createMemory, type Store } from './memory'

const store = (): Store => {
  const held = new Map<string, string>()
  return {
    getItem: (key) => held.get(key) ?? null,
    setItem: (key, value) => void held.set(key, value),
  }
}

describe('what is kept between visits', () => {
  it('brings back the car', () => {
    const kept = store()
    expect(createMemory(() => kept).car()).toBeNull()
    createMemory(() => kept).rememberCar('mclaren-1988')
    expect(createMemory(() => kept).car()).toBe('mclaren-1988')
  })

  it('keeps the quickest lap, for each car and circuit apart', () => {
    const kept = store()
    const memory = createMemory(() => kept)
    for (const ms of [95_000, 92_500.5, 99_000]) memory.keepBest('ferrari-2026', 'here', ms)
    const later = createMemory(() => kept)
    expect(later.best('ferrari-2026', 'here')).toBe(92_500.5)
    expect(later.best('mclaren-1988', 'here')).toBeNull()
    expect(later.best('ferrari-2026', 'there')).toBeNull()
  })

  it('treats nonsense as nothing', () => {
    for (const value of ['', 'fast', '-3', '0', 'Infinity', 'tractor']) {
      const memory = createMemory(() => ({ getItem: () => value, setItem: () => {} }))
      expect(memory.car()).toBeNull()
      expect(memory.best('ferrari-2026', 'here')).toBeNull()
    }
  })

  it('carries on where storage is refused', () => {
    const memory = createMemory(() => {
      throw new Error('denied')
    })
    memory.rememberCar('ferrari-2026')
    memory.keepBest('ferrari-2026', 'here', 90_000)
    expect(memory.car()).toBeNull()
    // Still good for as long as the page is open.
    expect(memory.best('ferrari-2026', 'here')).toBe(90_000)
  })
})
