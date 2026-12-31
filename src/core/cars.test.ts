import { describe, expect, it } from 'vitest'
import { carFromAddress } from './cars'

describe('choosing a car from the address', () => {
  it('takes a car that exists', () => {
    expect(carFromAddress('?car=mclaren-1988')).toBe('mclaren-1988')
  })

  it('asks the player for anything else', () => {
    for (const query of ['', '?car=', '?car=tractor', '?car=toString', '?other=1']) {
      expect(carFromAddress(query)).toBeNull()
    }
  })
})
