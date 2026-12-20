import { describe, expect, it } from 'vitest';
import { allRecords, input595, joinLines, record, trailer } from '../fixtures/synthetic/builders.js';
import { convert595 } from '../src/converter.js';
import { parseLines } from '../src/lineParser.js';
import { validate1510 } from '../src/validate1510.js';

function outputLines(): Buffer[] {
  return parseLines(convert595(input595()).output).map((line) => Buffer.from(line.bytes));
}

describe('validate1510', () => {
  it('reprocessa a saída integralmente e confirma tipos, tamanhos, trailer e contagens', () => {
    const output = convert595(input595()).output;
    const validated = validate1510(output);
    expect(validated.records.map((line) => line.bytes.length)).toEqual([232, 299, 34, 34, 87]);
    expect(validated.counts).toEqual({ '1': 1, '2': 1, '3': 1, '4': 1, '5': 1, '6': 0 });
    expect(validated.trailer.bytes.length).toBe(46);
    expect(validated.signatureDetected).toBe(false);
  });
  it.each([0, 1, 2, 3, 4])('rejeita comprimento inválido no índice %i', (index) => {
    const lines = outputLines();
    lines[index] = lines[index]!.subarray(0, lines[index]!.length - 1);
    expect(() => validate1510(joinLines(lines))).toThrow('INVALID_LENGTH');
  });
  it('rejeita qualquer tipo 6 mesmo com trailer refeito', () => {
    const lines = outputLines().slice(0, -1);
    lines.push(record('6', '000000099'));
    expect(() => validate1510(joinLines([...lines, trailer(lines, false)]))).toThrow('FORBIDDEN_TYPE');
  });
  it('rejeita trailer inconsistente, tamanho inválido e trailer 595', () => {
    const lines = outputLines();
    const invalidCount = Buffer.from(lines.at(-1)!);
    invalidCount[17] = 0x32;
    for (const end of [invalidCount, lines.at(-1)!.subarray(0, 45), trailer(allRecords())]) {
      expect(() => validate1510(joinLines([...lines.slice(0, -1), end]))).toThrow(/TRAILER_COUNTS|INVALID_TRAILER/);
    }
  });
  it('exige exatamente um trailer e nenhum conteúdo após ele', () => {
    const lines = outputLines();
    expect(() => validate1510(joinLines(lines.slice(0, -1)))).toThrow('MISSING_TRAILER');
    expect(() => validate1510(joinLines([...lines, lines.at(-1)!]))).toThrow('MULTIPLE_TRAILERS');
    expect(() => validate1510(joinLines([...lines, Buffer.alloc(100, 0x53)]))).toThrow('AFTER_TRAILER');
  });
  it('rejeita tipo desconhecido e NSR fora de ordem', () => {
    const lines = outputLines();
    lines[1]![9] = 0x37;
    expect(() => validate1510(joinLines(lines))).toThrow('UNKNOWN_TYPE');
    lines[1]![9] = 0x32;
    lines[1]!.write('000000000', 0, 'ascii');
    expect(() => validate1510(joinLines(lines))).toThrow('NSR_ORDER');
  });
  it('rejeita LF isolado, CR isolado, linha vazia e quebra final', () => {
    const output = convert595(input595()).output;
    expect(() => validate1510(Buffer.concat([output, Buffer.from('\r\n')]))).toThrow('FINAL_NEWLINE');
    for (const separator of ['\n', '\r', '\r\n\r\n']) {
      expect(() => validate1510(Buffer.from(outputLines().map((line) => line.toString('ascii')).join(separator)))).toThrow();
    }
  });
});
