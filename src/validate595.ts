import { parseLines } from './lineParser.js';
import { checkTrailer, findTrailer, INPUT_LENGTHS, readRecords } from './structure.js';
import { AfdError } from './types.js';
import type { ValidatedAfd } from './types.js';

export function validate595(source: Buffer): ValidatedAfd {
  const lines = parseLines(source);
  const trailerIndex = findTrailer(lines);
  const trailer = lines[trailerIndex]!;
  const { records, counts } = readRecords(lines.slice(0, trailerIndex), INPUT_LENGTHS);
  checkTrailer(trailer, counts, true);
  const afterTrailer = lines.length - trailerIndex - 1;
  if (afterTrailer > 1) throw new AfdError('AFTER_TRAILER', 'Mais de uma estrutura após o trailer.');
  if (afterTrailer === 1) {
    const signature = lines[trailerIndex + 1]!;
    if (signature.bytes.length !== 100) {
      throw new AfdError('INVALID_SIGNATURE', 'Assinatura deve ocupar uma única linha de exatamente 100 bytes.', signature.lineNumber);
    }
  }
  return { records, counts, trailer, signatureDetected: afterTrailer === 1 };
}
