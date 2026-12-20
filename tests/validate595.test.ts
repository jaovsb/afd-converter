import { describe, expect, it } from 'vitest';
import { allRecords, input595, joinLines, record, trailer } from '../fixtures/synthetic/builders.js';
import { sha256 } from '../src/hash.js';
import { parseLines } from '../src/lineParser.js';
import { validate595 } from '../src/validate595.js';

describe('validate595', () => {
  it('valida todos os tipos, contagens, trailer e assinatura conhecidos', () => {
    const result = validate595(input595());
    expect(result.counts).toEqual({ '1': 1, '2': 1, '3': 1, '4': 1, '5': 1, '6': 1 });
    expect(result.trailer.bytes.length).toBe(55);
    expect(result.signatureDetected).toBe(true);
    expect(result.records.map((line) => line.nsr)).toEqual([
      '000000001', '000000002', '000000003', '000000004', '000000005', '000000006',
    ]);
  });
  it('aceita ausência de assinatura e lacunas de NSR', () => {
    expect(validate595(input595([record('1'), record('3', '000000099')], false)).signatureDetected).toBe(false);
  });
  it.each(['1', '2', '3', '4', '5', '6'] as const)('rejeita tamanho incorreto do tipo %s', (type) => {
    const records = allRecords().map((bytes) => bytes[9] === type.charCodeAt(0) ? bytes.subarray(0, bytes.length - 1) : bytes);
    expect(() => validate595(input595(records))).toThrow('INVALID_LENGTH');
  });
  it('rejeita divergência do trailer e campos não numéricos', () => {
    const records = allRecords();
    for (const byte of [0x32, 0x58]) {
      const end = trailer(records);
      end[17] = byte;
      expect(() => validate595(joinLines([...records, end]))).toThrow('TRAILER_COUNTS');
    }
  });
  it('rejeita tipo desconhecido sem expor o registro', () => {
    const source = input595();
    source[9] = 0x37;
    expect(() => validate595(source)).toThrow('UNKNOWN_TYPE');
    expect(() => validate595(source)).not.toThrow('XXXXXXXX');
  });
  it('rejeita NSR não numérico, duplicado e fora de ordem', () => {
    for (const nsr of ['XXXXXXXXX', '000000001', '000000000']) {
      expect(() => validate595(input595([record('1'), record('3', nsr)]))).toThrow(/INVALID_NSR|NSR_ORDER/);
    }
  });
  it('exige cabeçalho único na primeira posição', () => {
    expect(() => validate595(input595([record('3')]))).toThrow('HEADER_POSITION');
    expect(() => validate595(input595([record('1'), record('1', '000000002')]))).toThrow('HEADER_POSITION');
    expect(() => validate595(input595([]))).toThrow('MISSING_HEADER');
  });
  it('exige exatamente um trailer no tamanho e posição conhecidos', () => {
    const records = allRecords();
    expect(() => validate595(joinLines(records))).toThrow('MISSING_TRAILER');
    expect(() => validate595(joinLines([...records, trailer(records), trailer(records)]))).toThrow('MULTIPLE_TRAILERS');
    expect(() => validate595(joinLines([...records, trailer(records).subarray(0, 54)]))).toThrow('INVALID_TRAILER');
    expect(() => validate595(joinLines([...records, trailer(records), record('6')]))).toThrow('INVALID_SIGNATURE');
    const end = trailer(records);
    end[54] = 0x38;
    expect(() => validate595(joinLines([...records, end]))).toThrow('INVALID_TRAILER');
  });
  it('rejeita assinatura incompatível e múltiplas estruturas após trailer', () => {
    const records = allRecords();
    expect(() => validate595(joinLines([...records, trailer(records), Buffer.alloc(99, 0x53)]))).toThrow('INVALID_SIGNATURE');
    expect(() => validate595(joinLines([...records, trailer(records), Buffer.alloc(100, 0x53), Buffer.from('X')]))).toThrow('AFTER_TRAILER');
  });
  it('preserva bytes sem mutação', () => {
    const source = input595();
    const before = Buffer.from(source);
    validate595(source);
    expect(source.equals(before)).toBe(true);
  });
  it('rejeita formato desconhecido, BOM e arquivo vazio', () => {
    for (const source of [Buffer.alloc(0), Buffer.from('unknown'), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), input595()])]) {
      expect(() => validate595(source)).toThrow();
    }
  });
});

describe('parseLines', () => {
  it('retorna fatias exatas com offsets de bytes', () => {
    const result = parseLines(Buffer.from(' A \r\n B '));
    expect(result.map((line) => [line.bytes.toString('ascii'), line.offset, line.lineNumber])).toEqual([
      [' A ', 0, 1], [' B ', 5, 2],
    ]);
  });
  it.each(['A\nB', 'A\rB', 'A\r\n', 'A\r\n\r\nB', '\r\nA', 'A\r'])('rejeita quebras inesperadas: %j', (value) => {
    expect(() => parseLines(Buffer.from(value))).toThrow();
  });
});

it('calcula SHA-256 com vetor público conhecido', () => {
  expect(sha256(Buffer.from('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
