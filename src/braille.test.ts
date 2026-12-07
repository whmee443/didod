import { describe, expect, it } from 'vitest'
import { brailleCharacter } from './braille'

describe('Braille cells', () => {
  it('uses the Unicode dot order for each of the eight positions', () => {
    expect(brailleCharacter([true, false, false, false, false, false, false, false])).toBe('⠁')
    expect(brailleCharacter([false, true, false, false, false, false, false, false])).toBe('⠈')
    expect(brailleCharacter([false, false, false, false, false, false, false, true])).toBe('⢀')
    expect(brailleCharacter(Array(8).fill(true))).toBe('⣿')
    expect(brailleCharacter(Array(8).fill(false))).toBe('⠀')
  })
})
