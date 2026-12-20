import { AfdError, emptyCounts } from './types.js';
import type { AfdRecord, ParsedLine, RecordCounts, RecordType } from './types.js';

export const INPUT_LENGTHS: Readonly<Record<RecordType, number>> = {
  '1': 236, '2': 317, '3': 38, '4': 49, '5': 106, '6': 24,
};
export const OUTPUT_LENGTHS: Readonly<Partial<Record<RecordType, number>>> = {
  '1': 232, '2': 299, '3': 34, '4': 34, '5': 87,
};
const TRAILER_PREFIX = Buffer.from('999999999', 'ascii');

export function isTrailer(line: ParsedLine): boolean {
  return line.bytes.subarray(0, 9).equals(TRAILER_PREFIX);
}

function digits(bytes: Buffer): boolean {
  return bytes.every((byte) => byte >= 0x30 && byte <= 0x39);
}

export function readRecords(
  lines: readonly ParsedLine[],
  lengths: Readonly<Partial<Record<RecordType, number>>>,
): { records: AfdRecord[]; counts: RecordCounts } {
  const records: AfdRecord[] = [];
  const counts = emptyCounts();
  let previousNsr: string | undefined;
  for (const line of lines) {
    const bytes = line.bytes;
    if (bytes.length < 10 || !digits(bytes.subarray(0, 9))) {
      throw new AfdError('INVALID_NSR', 'NSR deve conter exatamente 9 dígitos ASCII.', line.lineNumber);
    }
    const typeByte = bytes[9]!;
    if (typeByte < 0x31 || typeByte > 0x36) throw new AfdError('UNKNOWN_TYPE', 'Tipo de registro desconhecido.', line.lineNumber);
    const type = String.fromCharCode(typeByte) as RecordType;
    const expected = lengths[type];
    if (expected === undefined) throw new AfdError('FORBIDDEN_TYPE', 'Tipo de registro ausente neste layout.', line.lineNumber);
    if (bytes.length !== expected) {
      throw new AfdError('INVALID_LENGTH', `Tipo ${type}: esperado ${expected} bytes; obtido ${bytes.length}.`, line.lineNumber);
    }
    const nsr = bytes.subarray(0, 9).toString('ascii');
    if (previousNsr !== undefined && nsr <= previousNsr) {
      throw new AfdError('NSR_ORDER', 'NSR duplicado ou fora de ordem crescente.', line.lineNumber);
    }
    if ((records.length === 0 && type !== '1') || (records.length > 0 && type === '1')) {
      throw new AfdError('HEADER_POSITION', 'Exigido exatamente um tipo 1 na primeira posição.', line.lineNumber);
    }
    previousNsr = nsr;
    records.push({ ...line, type, nsr });
    counts[type]++;
  }
  if (counts['1'] !== 1) throw new AfdError('MISSING_HEADER', 'Cabeçalho tipo 1 ausente.');
  return { records, counts };
}

export function checkTrailer(line: ParsedLine, counts: Readonly<RecordCounts>, withType6: boolean): void {
  const expectedLength = withType6 ? 55 : 46;
  if (line.bytes.length !== expectedLength || line.bytes[expectedLength - 1] !== 0x39) {
    throw new AfdError('INVALID_TRAILER', `Trailer deve ter ${expectedLength} bytes e terminar em 9.`, line.lineNumber);
  }
  const types: RecordType[] = withType6 ? ['2', '3', '4', '5', '6'] : ['2', '3', '4', '5'];
  for (let index = 0; index < types.length; index++) {
    const field = line.bytes.subarray(9 + index * 9, 18 + index * 9);
    const type = types[index]!;
    if (!digits(field) || field.toString('ascii') !== String(counts[type]).padStart(9, '0')) {
      throw new AfdError('TRAILER_COUNTS', `Contagem do tipo ${type} divergente ou inválida no trailer.`, line.lineNumber);
    }
  }
}

export function findTrailer(lines: readonly ParsedLine[]): number {
  let trailerIndex = -1;
  for (let index = 0; index < lines.length; index++) {
    if (!isTrailer(lines[index]!)) continue;
    if (trailerIndex !== -1) throw new AfdError('MULTIPLE_TRAILERS', 'Mais de um trailer.');
    trailerIndex = index;
  }
  if (trailerIndex === -1) throw new AfdError('MISSING_TRAILER', 'Trailer ausente ou formato desconhecido.');
  return trailerIndex;
}
