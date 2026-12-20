import { AfdError } from './types.js';
import type { ParsedLine } from './types.js';

export function parseLines(source: Buffer): ParsedLine[] {
  if (source.length === 0) throw new AfdError('EMPTY_FILE', 'Arquivo vazio.');
  const lines: ParsedLine[] = [];
  let start = 0;
  for (let offset = 0; offset < source.length; offset++) {
    const byte = source[offset];
    if (byte === 0x0a) throw new AfdError('INVALID_CRLF', 'LF sem CR anterior.', lines.length + 1);
    if (byte !== 0x0d) continue;
    if (source[offset + 1] !== 0x0a) throw new AfdError('INVALID_CRLF', 'CR sem LF posterior.', lines.length + 1);
    if (offset === start) throw new AfdError('EMPTY_LINE', 'Linha vazia inesperada.', lines.length + 1);
    lines.push({ bytes: source.subarray(start, offset), lineNumber: lines.length + 1, offset: start });
    offset++;
    start = offset + 1;
  }
  if (start === source.length) throw new AfdError('FINAL_NEWLINE', 'CRLF extra no final.');
  lines.push({ bytes: source.subarray(start), lineNumber: lines.length + 1, offset: start });
  return lines;
}
