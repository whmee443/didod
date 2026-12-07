const dotBits = [1, 8, 2, 16, 4, 32, 64, 128]

export function brailleCharacter(dots: boolean[]) {
  let bits = 0
  for (let index = 0; index < dotBits.length; index++) {
    if (dots[index]) bits |= dotBits[index]
  }
  return String.fromCodePoint(0x2800 + bits)
}
