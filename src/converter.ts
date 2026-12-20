import { sha256 } from './hash.js';
import { OUTPUT_LENGTHS } from './structure.js';
import { AfdError, emptyCounts } from './types.js';
import type { RecordCounts } from './types.js';
import { validate595 } from './validate595.js';
import { validate1510 } from './validate1510.js';

export interface ConversionResult {
  readonly output: Buffer;
  readonly sourceSha256: string;
  readonly outputSha256: string;
  readonly sourceSizeBytes: number;
  readonly counts: Readonly<RecordCounts>;
  readonly type6Removed: number;
  readonly signatureRemoved: boolean;
}

export function convert595(source: Buffer): ConversionResult {
  const sourceSha256 = sha256(source);
  const input = validate595(source);
  const counts = emptyCounts();
  const lines: Buffer[] = [];
  for (const record of input.records) {
    if (record.type === '6') continue;
    const line = record.type === '2'
      ? Buffer.concat([record.bytes.subarray(0, 22), record.bytes.subarray(36, record.bytes.length - 4)])
      : record.bytes.subarray(0, OUTPUT_LENGTHS[record.type]);
    if (line.length !== OUTPUT_LENGTHS[record.type]) {
      throw new AfdError('CONVERSION_LENGTH', `Tamanho de saída incorreto para tipo ${record.type}.`, record.lineNumber);
    }
    counts[record.type]++;
    lines.push(line);
  }
 
  const trailer = Buffer.from(`999999999${(['2', '3', '4', '5'] as const)
    .map((type) => String(counts[type]).padStart(9, '0')).join('')}9`, 'ascii');
  if (trailer.length !== 46) throw new AfdError('CONVERSION_TRAILER', 'Tamanho do trailer de saída incorreto.');
  lines.push(trailer);
  const parts: Buffer[] = [];
  const crlf = Buffer.from([0x0d, 0x0a]);
  for (const [index, line] of lines.entries()) {
    if (index > 0) parts.push(crlf);
    parts.push(line);
  }
  const output = Buffer.concat(parts);
  validate1510(output);
  return {
    output,
    sourceSha256,
    outputSha256: sha256(output),
    sourceSizeBytes: source.length,
    counts,
    type6Removed: input.counts['6'],
    signatureRemoved: input.signatureDetected,
  };
}
