import { expect, it } from 'vitest'

import { trackGain } from './volume'

it.each([
  [0, 1],
  [-6, 0.501],
  [-20, 0.1],
  [-39, 0.011],
  [-40, 0],
])('turns %d dB into a gain of %d', (volume, gain) => {
  expect(trackGain({ volume, muted: false })).toBeCloseTo(gain, 3)
})

it('is silent when muted', () => {
  expect(trackGain({ volume: 0, muted: true })).toBe(0)
})
