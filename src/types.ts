export type RecordType = '1' | '2' | '3' | '4' | '5' | '6';
export type OutputRecordType = Exclude<RecordType, '6'>;
export type RecordCounts = Record<RecordType, number>;

export interface ParsedLine {
  readonly bytes: Buffer;
  readonly lineNumber: number;
  readonly offset: number;
}

export interface AfdRecord extends ParsedLine {
  readonly type: RecordType;
  readonly nsr: string;
}

export interface ValidatedAfd {
  readonly records: readonly AfdRecord[];
  readonly counts: Readonly<RecordCounts>;
  readonly trailer: ParsedLine;
  readonly signatureDetected: boolean;
}

export function emptyCounts(): RecordCounts {
  return { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0 };
}

export class AfdError extends Error {
  constructor(readonly code: string, message: string, lineNumber?: number) {
    super(`${code}: ${message}${lineNumber === undefined ? '' : ` (linha ${lineNumber})`}`);
    this.name = 'AfdError';
  }
}
