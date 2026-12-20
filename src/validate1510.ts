import { parseLines } from './lineParser.js';
import { checkTrailer, findTrailer, OUTPUT_LENGTHS, readRecords } from './structure.js';
import { AfdError } from './types.js';
import type { ValidatedAfd } from './types.js';

export function validate1510(output: Buffer): ValidatedAfd {
  const lines = parseLines(output);
  const trailerIndex = findTrailer(lines);
  if (trailerIndex !== lines.length - 1) {
    throw new AfdError('AFTER_TRAILER', 'Nenhum conteúdo é permitido após o trailer 1510.');
  }
  const trailer = lines[trailerIndex]!;
  const { records, counts } = readRecords(lines.slice(0, trailerIndex), OUTPUT_LENGTHS);
  checkTrailer(trailer, counts, false);
  return { records, counts, trailer, signatureDetected: false };
}
