import { describe, expect, it } from 'vitest'
import { interpolate, validateAnimation } from './animation'

describe('animation', () => {
  it('interpolates between keyframes and holds the ends', () => {
    const keys = [{ frame: 0, value: 10 }, { frame: 20, value: 90 }]
    expect(interpolate(keys, 10)).toBe(50)
    expect(interpolate(keys, -1)).toBe(10)
    expect(interpolate(keys, 21)).toBe(90)
  })
  it('rejects duplicate frames and references to missing effects', () => {
    const base = { duration: 2, fps: 30, tracks: [{ effectId: 'effect', parameter: 'amount', keys: [{ frame: 0, value: 10 }] }] }
    expect(validateAnimation(base, ['effect'])).toBe(true)
    expect(validateAnimation(base, [])).toBe(false)
    expect(validateAnimation({ ...base, tracks: [{ ...base.tracks[0], keys: [{ frame: 0, value: 1 }, { frame: 0, value: 2 }] }] }, ['effect'])).toBe(false)
  })
})
