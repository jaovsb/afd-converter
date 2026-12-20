import { sha256 } from '../../src/hash.js';

export function compareGolden(generated: Buffer, expected: Buffer) {
  const sameSize = generated.length === expected.length;
  const sameSha256 = sha256(generated) === sha256(expected);
  const sameBytes = generated.equals(expected);
  let firstDifferentOffset: number | null = null;
  if (!sameBytes) {
    let offset = 0;
    const limit = Math.min(generated.length, expected.length);
    while (offset < limit && generated[offset] === expected[offset]) offset++;
    firstDifferentOffset = offset;
  }
  return {
    sameSize, sameSha256, sameBytes, firstDifferentOffset,
  };
}
