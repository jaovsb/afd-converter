import { INPUT_LENGTHS } from '../../src/structure.js';
import { emptyCounts } from '../../src/types.js';
import type { RecordType } from '../../src/types.js';

export function record(type: RecordType, nsr = '000000001', length = INPUT_LENGTHS[type]): Buffer {
  const bytes = Buffer.alloc(length, 0x58);
  bytes.write(nsr, 0, 'ascii');
  bytes.write(type, 9, 'ascii');
  return bytes;
}

export function trailer(records: readonly Buffer[], withType6 = true): Buffer {
  const counts = emptyCounts();
  for (const bytes of records) counts[String.fromCharCode(bytes[9]!) as RecordType]++;
  const types: RecordType[] = withType6 ? ['2', '3', '4', '5', '6'] : ['2', '3', '4', '5'];
  return Buffer.from(`999999999${types.map((type) => String(counts[type]).padStart(9, '0')).join('')}9`, 'ascii');
}

export function joinLines(lines: readonly Buffer[]): Buffer {
  const parts: Buffer[] = [];
  for (const [index, line] of lines.entries()) {
    if (index > 0) parts.push(Buffer.from('\r\n', 'ascii'));
    parts.push(line);
  }
  return Buffer.concat(parts);
}

export function input595(records = allRecords(), signature = true): Buffer {
  const lines = [...records, trailer(records)];
  if (signature) lines.push(Buffer.alloc(100, 0x53));
  return joinLines(lines);
}

export function allRecords(): Buffer[] {
  return (['1', '2', '3', '4', '5', '6'] as const).map((type, index) =>
    record(type, String(index + 1).padStart(9, '0')),
  );
}
