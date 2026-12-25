import { describe, expect, it } from 'vitest'
import { columnsLit, COLUMNS } from './startLights'

describe('the start sequence', () => {
  it('is dark before the first column', () => {
    expect(columnsLit(0)).toBe(0)
    expect(columnsLit(0.99)).toBe(0)
  })

  it('lights one column a second', () => {
    expect([1, 2, 3, 4, 5].map((s) => columnsLit(s + 0.01))).toEqual([1, 2, 3, 4, 5])
  })

  it('holds all five, then puts them all out at once and for good', () => {
    expect(columnsLit(6.3)).toBe(COLUMNS)
    expect(columnsLit(6.41)).toBe(0)
    expect(columnsLit(600)).toBe(0)
  })
})
