import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { convert595 } from '../src/converter.js';
import { compareGolden } from './helpers/goldenComparison.js';

describe('diagnóstico técnico de comparação golden', () => {
  it('confirma tamanho, hash e Buffer.equals em buffers idênticos', () => {
    const result = compareGolden(Buffer.from([0, 0x80, 0xff]), Buffer.from([0, 0x80, 0xff]));
    expect([result.sameSize, result.sameSha256, result.sameBytes]).toEqual([true, true, true]);
    expect(result.firstDifferentOffset).toBe(null);
  });
  it('encontra primeiro offset diferente sem expor conteúdo', () => {
    const result = compareGolden(Buffer.from([1, 2, 4]), Buffer.from([1, 2, 3]));
    expect(result.firstDifferentOffset).toBe(2);
    expect([result.sameSize, result.sameSha256, result.sameBytes]).toEqual([true, false, false]);
  });
  it('localiza divergência de tamanho no limite e em buffer vazio', () => {
    expect(compareGolden(Buffer.from([1, 2]), Buffer.from([1, 2, 3])).firstDifferentOffset).toBe(2);
    expect(compareGolden(Buffer.alloc(0), Buffer.from([1])).firstDifferentOffset).toBe(0);
  });
});

const directory = fileURLToPath(new URL('../fixtures/private/', import.meta.url));
const originalPath = path.join(directory, 'original-595.txt');
const expectedPath = path.join(directory, 'expected-1510.txt');

async function exists(target: string): Promise<boolean> {
  try {
    await fs.access(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
    throw new Error('Falha ao verificar a presença do par privado.');
  }
}

const [hasOriginal, hasExpected] = await Promise.all([exists(originalPath), exists(expectedPath)]);
const bothAbsent = !hasOriginal && !hasExpected;

if (bothAbsent) console.info('Golden privado IGNORADO: os dois arquivos estão ausentes.');

it.skipIf(bothAbsent)('golden privado: converte para uma referência idêntica byte a byte', async () => {
  if (!hasOriginal || !hasExpected) {
    throw new Error('Par privado incompleto. Forneça os dois arquivos ou deixe ambos ausentes.');
  }
  const [source, expected] = await Promise.all([
    fs.readFile(originalPath),
    fs.readFile(expectedPath),
  ]).catch(() => {
    throw new Error('Falha ao ler o par privado.');
  });

  let output: Buffer;
  try {
    output = convert595(source).output;
  } catch {
    throw new Error('Falha ao converter a entrada do par privado.');
  }

  const { sameSize, sameSha256, sameBytes } = compareGolden(output, expected);
  if (!sameSize || !sameSha256 || !sameBytes) {
    throw new Error('A saída difere da referência do par privado.');
  }
});
