import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { input595 } from '../fixtures/synthetic/builders.js';
import { runCli } from '../src/cli.js';
import { sha256 } from '../src/hash.js';
import { validate1510 } from '../src/validate1510.js';
import * as outputValidation from '../src/validate1510.js';
import { AfdError } from '../src/types.js';

const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
let root: string;
let sourcePath: string;
let original: Buffer;
let stdout: string;
let stderr: string;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(PROJECT_ROOT, '.test-work-'));
  sourcePath = path.join(root, 'synthetic.txt');
  original = input595();
  await fs.writeFile(sourcePath, original);
  stdout = '';
  stderr = '';
  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    stdout += String(chunk);
    return true;
  }) as typeof process.stdout.write);
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    stderr += String(chunk);
    return true;
  }) as typeof process.stderr.write);
});

afterEach(async () => {
  vi.restoreAllMocks();
  if (!path.resolve(root).startsWith(path.join(PROJECT_ROOT, '.test-work-'))) throw new Error('Unsafe test path');
  await fs.rm(root, { recursive: true, force: true });
});

async function outputFiles(): Promise<string[]> {
  return fs.readdir(path.join(root, 'output'));
}

describe('CLI local', () => {
  it('dry-run valida e calcula hashes sem escrever arquivos, diretórios ou modificar a origem', async () => {
    const before = await fs.stat(sourcePath);
    expect(await runCli([sourcePath, '--dry-run'], root)).toBe(0);
    expect(stdout).toContain('Conversão possível: SIM');
    expect(stdout).toContain('Tipo 6: 1');
    expect(stdout).toContain(sha256(original));
    expect(stdout).toContain('Linha pós-trailer reconhecida pela estrutura: SIM');
    expect(stdout).toContain('Linha pós-trailer a remover: SIM');
    expect(stderr).toBe('');
    expect(await fs.readdir(root)).toEqual(['synthetic.txt']);
    expect((await fs.readFile(sourcePath)).equals(original)).toBe(true);
    expect((await fs.stat(sourcePath)).mtimeMs).toBe(before.mtimeMs);
  });

  it('gera TXT validado e relatório sem campos pessoais e sem alterar o original', async () => {
    const before = await fs.stat(sourcePath);
    expect(await runCli([sourcePath], root)).toBe(0);
    expect(await outputFiles()).toEqual(['synthetic_1510.report.json', 'synthetic_1510.txt']);
    const output = await fs.readFile(path.join(root, 'output', 'synthetic_1510.txt'));
    const report = JSON.parse(await fs.readFile(path.join(root, 'output', 'synthetic_1510.report.json'), 'utf8'));
    validate1510(output);
    expect(report).toEqual({
      sourceSha256: sha256(original), outputSha256: sha256(output),
      sourceSizeBytes: original.length, outputSizeBytes: output.length,
      records: { type1: 1, type2: 1, type3: 1, type4: 1, type5: 1, type6Removed: 1 },
      signatureRemoved: true, warnings: [], errors: [],
    });
    expect(stdout).toContain('Linha pós-trailer removida: SIM');
    expect(stdout).not.toContain('XXXX');
    expect(stdout).not.toContain(sourcePath);
    expect((await fs.readFile(sourcePath)).equals(original)).toBe(true);
    expect((await fs.stat(sourcePath)).mtimeMs).toBe(before.mtimeMs);
  });

  it('recusa sobrescrever qualquer saída existente e mantém bytes anteriores', async () => {
    expect(await runCli([sourcePath], root)).toBe(0);
    const outputPath = path.join(root, 'output', 'synthetic_1510.txt');
    const first = await fs.readFile(outputPath);
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('OUTPUT_EXISTS');
    expect((await fs.readFile(outputPath)).equals(first)).toBe(true);
    expect((await outputFiles()).length).toBe(2);
  });

  it.each(['synthetic_1510.txt', 'synthetic_1510.report.json'])('preserva destino preexistente isolado %s', async (name) => {
    await fs.mkdir(path.join(root, 'output'));
    await fs.writeFile(path.join(root, 'output', name), 'KEEP');
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('OUTPUT_EXISTS');
    expect(await outputFiles()).toEqual([name]);
    expect(await fs.readFile(path.join(root, 'output', name), 'ascii')).toBe('KEEP');
  });

  it('entrada inválida aborta sem criar output e sem revelar bytes', async () => {
    original[9] = 0x37;
    await fs.writeFile(sourcePath, original);
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('UNKNOWN_TYPE');
    expect(stderr).not.toContain('XXXX');
    expect(stdout).toBe('');
    expect(await fs.readdir(root)).toEqual(['synthetic.txt']);
  });

  it('falha na validação integral da saída impede qualquer escrita', async () => {
    vi.spyOn(outputValidation, 'validate1510').mockImplementation(() => {
      throw new AfdError('INVALID_LENGTH', 'Falha estrutural simulada na saída.');
    });
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('INVALID_LENGTH');
    expect(await fs.readdir(root)).toEqual(['synthetic.txt']);
  });

  it('falha em sync impede publicação e limpa temporários', async () => {
    const open = fs.open;
    vi.spyOn(fs, 'open').mockImplementation(async (...args) => {
      const handle = await open(...args);
      if (String(args[0]).endsWith('.report.tmp')) {
        vi.spyOn(handle, 'sync').mockRejectedValue(Object.assign(new Error('private'), { code: 'EIO' }));
      }
      return handle;
    });
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(await outputFiles()).toEqual([]);
  });

  it('recusa execução simultânea ou lock remanescente', async () => {
    await fs.mkdir(path.join(root, 'output'));
    await fs.writeFile(path.join(root, 'output', '.synthetic_1510.lock'), '');
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('OUTPUT_LOCKED');
    expect(await outputFiles()).toEqual(['.synthetic_1510.lock']);
  });

  it('duas execuções simultâneas publicam exatamente um par completo', async () => {
    await fs.mkdir(path.join(root, 'output'));
    const results = await Promise.all([runCli([sourcePath], root), runCli([sourcePath], root)]);
    expect(results.sort()).toEqual([0, 1]);
    expect(await outputFiles()).toEqual(['synthetic_1510.report.json', 'synthetic_1510.txt']);
  });

  it.each(['synthetic_1510.report.json', 'synthetic_1510.txt'])('preserva destino criado durante a publicação %s', async (name) => {
    const link = fs.link;
    vi.spyOn(fs, 'link').mockImplementation(async (from, to) => {
      if (path.basename(String(to)) === name) await fs.writeFile(to, 'KEEP', { flag: 'wx' });
      await link(from, to);
    });
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('OUTPUT_EXISTS');
    expect(await outputFiles()).toEqual([name]);
    expect(await fs.readFile(path.join(root, 'output', name), 'ascii')).toBe('KEEP');
  });

  it('preserva um relatório substituído por outro processo antes da limpeza', async () => {
    const link = fs.link;
    const directory = path.join(root, 'output');
    const reportPath = path.join(directory, 'synthetic_1510.report.json');
    const dataPath = path.join(directory, 'synthetic_1510.txt');
    vi.spyOn(fs, 'link').mockImplementation(async (from, to) => {
      if (to === dataPath) {
        await fs.unlink(reportPath);
        await fs.writeFile(reportPath, 'EXTERNAL REPORT', { flag: 'wx' });
        await fs.writeFile(dataPath, 'EXTERNAL DATA', { flag: 'wx' });
      }
      await link(from, to);
    });
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('OUTPUT_EXISTS');
    expect(await outputFiles()).toEqual(['synthetic_1510.report.json', 'synthetic_1510.txt']);
    expect(await fs.readFile(reportPath, 'ascii')).toBe('EXTERNAL REPORT');
    expect(await fs.readFile(dataPath, 'ascii')).toBe('EXTERNAL DATA');
  });

  it.each([1, 2])('falha no link %i limpa temporários e relatório publicado', async (failAt) => {
    const link = fs.link;
    let calls = 0;
    vi.spyOn(fs, 'link').mockImplementation(async (from, to) => {
      calls++;
      if (calls === failAt) throw Object.assign(new Error('DO_NOT_LOG_SOURCE_OR_PATH'), { code: 'EIO' });
      await link(from, to);
    });
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(await outputFiles()).toEqual([]);
    expect(stderr).not.toContain('DO_NOT_LOG');
    expect((await fs.readFile(sourcePath)).equals(original)).toBe(true);
  });

  it('recusa publicação quando o sistema de arquivos não aceita links físicos', async () => {
    vi.spyOn(fs, 'link').mockRejectedValue(Object.assign(new Error('private'), { code: 'ENOTSUP' }));
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('OUTPUT_LINK_UNAVAILABLE');
    expect(await outputFiles()).toEqual([]);
  });

  it('falha durante escrita temporária não publica nada e limpa temporários', async () => {
    const open = fs.open;
    vi.spyOn(fs, 'open').mockImplementation(async (...args) => {
      const handle = await open(...args);
      if (String(args[0]).endsWith('.data.tmp')) {
        vi.spyOn(handle, 'writeFile').mockRejectedValue(Object.assign(new Error('private'), { code: 'ENOSPC' }));
      }
      return handle;
    });
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('ENOSPC');
    expect(await outputFiles()).toEqual([]);
  });

  it('recusa output redirecionado por junction/link', async () => {
    const target = path.join(root, 'redirect');
    await fs.mkdir(target);
    await fs.symlink(target, path.join(root, 'output'), process.platform === 'win32' ? 'junction' : 'dir');
    expect(await runCli([sourcePath], root)).toBe(1);
    expect(stderr).toContain('UNSAFE_OUTPUT');
    expect(await fs.readdir(target)).toEqual([]);
  });

  it('recusa origem fora do projeto configurado', async () => {
    const smallerRoot = path.join(root, 'nested');
    await fs.mkdir(smallerRoot);
    expect(await runCli([sourcePath], smallerRoot)).toBe(1);
    expect(stderr).toContain('OUTSIDE_PROJECT');
    expect(await fs.readdir(smallerRoot)).toEqual([]);
  });

  it('apresenta ajuda e rejeita argumentos inválidos sem ecoar valores', async () => {
    expect(await runCli(['--help'], root)).toBe(0);
    expect(stdout).toContain('Uso:');
    for (const args of [[], [sourcePath, '--unknown'], [sourcePath, sourcePath], [sourcePath, '--dry-run', '--dry-run']]) {
      expect(await runCli(args, root)).toBe(1);
    }
    expect(stderr).not.toContain(sourcePath);
  });

  it('erro nativo não revela caminho ou mensagem do sistema', async () => {
    expect(await runCli([path.join(root, 'PRIVATE_NAME.txt')], root)).toBe(1);
    expect(stderr).toContain('ENOENT');
    expect(stderr).not.toContain('PRIVATE_NAME');
    expect(stderr).not.toContain(root);
  });
});
