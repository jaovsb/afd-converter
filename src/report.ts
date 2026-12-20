import type { ConversionResult } from './converter.js';

export interface ConversionReport {
  sourceSha256: string;
  outputSha256: string;
  sourceSizeBytes: number;
  outputSizeBytes: number;
  records: {
    type1: number;
    type2: number;
    type3: number;
    type4: number;
    type5: number;
    type6Removed: number;
  };
  signatureRemoved: boolean;
  warnings: string[];
  errors: string[];
}

export function createReport(result: ConversionResult): ConversionReport {
  return {
    sourceSha256: result.sourceSha256,
    outputSha256: result.outputSha256,
    sourceSizeBytes: result.sourceSizeBytes,
    outputSizeBytes: result.output.length,
    records: {
      type1: result.counts['1'], type2: result.counts['2'], type3: result.counts['3'],
      type4: result.counts['4'], type5: result.counts['5'], type6Removed: result.type6Removed,
    },
    signatureRemoved: result.signatureRemoved,
    warnings: [],
    errors: [],
  };
}

export function serializeReport(report: ConversionReport): Buffer {
  return Buffer.from(`${JSON.stringify(report, null, 2)}\n`, 'utf8');
}
