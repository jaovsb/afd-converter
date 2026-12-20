import { describe, expect, it } from 'vitest';
import { allRecords, input595, record } from '../fixtures/synthetic/builders.js';
import { convert595 } from '../src/converter.js';
import { sha256 } from '../src/hash.js';
import { parseLines } from '../src/lineParser.js';

function syntheticBody(length: number, start: number): Buffer {
  const bytes = Buffer.alloc(length);
  for (let index = 0; index < length; index++) bytes[index] = 0x80 + (start + index) % 128;
  return bytes;
}

describe('convert595', () => {
  it.each([
    ['1', 232], ['2', 299], ['3', 34], ['4', 34], ['5', 87],
  ] as const)('converte tipo %s no comprimento exato', (type, length) => {
    const lines = parseLines(convert595(input595()).output);
    expect(lines.find((line) => line.bytes[9] === type.charCodeAt(0))?.bytes.length).toBe(length);
  });

  it('preserva precisamente os bytes esperados do tipo 2 inclusive bytes não ASCII', () => {
    const records = allRecords();
    const firstPart = Buffer.from('0000000022ABCDEFGHIJK ', 'ascii');
    const discardedMiddle = Buffer.from('removed-middle', 'ascii');
    const secondPart = syntheticBody(277, 17);
    const discardedEnd = Buffer.from('TAIL', 'ascii');
    records[1] = Buffer.concat([firstPart, discardedMiddle, secondPart, discardedEnd]);

    const converted = parseLines(convert595(input595(records)).output)[1]!.bytes;
    expect(converted).toEqual(Buffer.concat([firstPart, secondPart]));
  });

  it.each([
    { type: '1', index: 0, nsr: '000000001', bodyLength: 222, tail: 'HEAD' },
    { type: '3', index: 2, nsr: '000000003', bodyLength: 24, tail: 'END3' },
    { type: '4', index: 3, nsr: '000000004', bodyLength: 24, tail: 'REMOVER-TIPO-04' },
    { type: '5', index: 4, nsr: '000000005', bodyLength: 77, tail: 'REMOVER-FIM-TIPO-05' },
  ])('preserva os bytes iniciais e descarta o sufixo do tipo $type', ({ type, index, nsr, bodyLength, tail }) => {
    const records = allRecords();
    const retained = Buffer.concat([Buffer.from(nsr + type, 'ascii'), syntheticBody(bodyLength, index)]);
    records[index] = Buffer.concat([retained, Buffer.from(tail, 'ascii')]);

    const converted = parseLines(convert595(input595(records)).output)[index]!.bytes;
    expect(converted).toEqual(retained);
  });

  it('remove todos os tipo 6 explicitamente e mantém NSRs e ordem', () => {
    const records = [...allRecords(), record('6', '000000007')];
    const result = convert595(input595(records));
    expect(result.type6Removed).toBe(2);
    expect(result.counts['6']).toBe(0);
    expect(parseLines(result.output).slice(0, -1).map((line) => line.bytes.subarray(0, 9).toString('ascii')))
      .toEqual(['000000001', '000000002', '000000003', '000000004', '000000005']);
  });

  it('reconstrói trailer de 46 bytes com contagens da saída e remove assinatura', () => {
    const result = convert595(input595());
    const lines = parseLines(result.output);
    expect(lines).toHaveLength(6);
    expect(lines.at(-1)!.bytes.equals(Buffer.from('9999999990000000010000000010000000010000000019'))).toBe(true);
    expect(result.signatureRemoved).toBe(true);
    expect(convert595(input595(allRecords(), false)).signatureRemoved).toBe(false);
  });

  it('preserva CRLF entre registros e não adiciona newline ao final', () => {
    const output = convert595(input595()).output;
    const lines = parseLines(output);
    for (const line of lines.slice(1)) expect(output.subarray(line.offset - 2, line.offset)).toEqual(Buffer.from('\r\n'));
    expect(output.at(-1)).toBe(0x39);
  });

  it('é determinístico, calcula hashes e não modifica nem compartilha memória da saída com a origem', () => {
    const source = input595();
    const original = Buffer.from(source);
    const first = convert595(source);
    const second = convert595(source);
    expect(first.output.equals(second.output)).toBe(true);
    expect(source.equals(original)).toBe(true);
    expect(first.sourceSha256).toBe(sha256(source));
    expect(first.outputSha256).toBe(sha256(first.output));
    expect(first.sourceSizeBytes).toBe(source.length);
    first.output.fill(0);
    expect(source.equals(original)).toBe(true);
  });

  it('aborta antes de retornar saída para entrada inválida', () => {
    const source = input595();
    source[9] = 0x37;
    expect(() => convert595(source)).toThrow('UNKNOWN_TYPE');
    expect(() => convert595(Buffer.from('unknown'))).toThrow();
  });

  it('processa um lote sintético com vários registros de cada tipo após o cabeçalho', () => {
    const counts = { '1': 1, '2': 8, '3': 20_000, '4': 32, '5': 128, '6': 512 } as const;
    const records: Buffer[] = [];
    for (const type of ['1', '2', '3', '4', '5', '6'] as const) {
      for (let index = 0; index < counts[type]; index++) {
        records.push(record(type, String(records.length + 1).padStart(9, '0')));
      }
    }
    const source = input595(records);
    const result = convert595(source);
    expect(source.length).toBe(831715);
    expect(result.output.length).toBe(735232);
    expect(parseLines(result.output)).toHaveLength(1 + 8 + 20_000 + 32 + 128 + 1);
    expect(result.type6Removed).toBe(counts['6']);
    expect(result.counts).toEqual({ ...counts, '6': 0 });
  });
});
