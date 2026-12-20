import fs from 'node:fs/promises';
import type { FileHandle } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { AfdError } from './types.js';

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException | null)?.code;
}

async function requireAbsent(target: string): Promise<void> {
  try {
    await fs.lstat(target);
  } catch (error) {
    if (errorCode(error) === 'ENOENT') return;
    throw error;
  }
  throw new AfdError('OUTPUT_EXISTS', 'Destino já existe. Nenhum arquivo será sobrescrito.');
}

async function publish(temporary: string, target: string): Promise<void> {
  try {
    await fs.link(temporary, target);
  } catch (error) {
    const code = errorCode(error);
    if (code === 'EEXIST') {
      throw new AfdError('OUTPUT_EXISTS', 'Destino já existe. Nenhum arquivo será sobrescrito.');
    }
    if (code && ['EPERM', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV'].includes(code)) {
      throw new AfdError('OUTPUT_LINK_UNAVAILABLE', 'Não foi possível criar um link físico. Verifique o sistema de arquivos e as permissões de output.');
    }
    throw error;
  }
}

async function rollbackReport(temporary: string, target: string): Promise<void> {
  const published = await fs.lstat(target, { bigint: true, throwIfNoEntry: false });
  if (!published) return;
  const original = await fs.lstat(temporary, { bigint: true });
  if (original.ino === 0n) {
    throw new AfdError('OUTPUT_CLEANUP', 'Não foi possível identificar o relatório publicado com segurança.');
  }
  if (published.dev === original.dev && published.ino === original.ino) {
    await fs.rm(target, { force: true });
  }
}

function samePath(left: string, right: string): boolean {
  return process.platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right;
}

export async function writeOutput(
  projectRoot: string,
  sourcePath: string,
  output: Buffer,
  report: Buffer,
): Promise<void> {
  const root = await fs.realpath(projectRoot);
  const directory = path.join(root, 'output');
  
  try {
    const info = await fs.lstat(directory);
    if (!info.isDirectory() || info.isSymbolicLink()) {
      throw new AfdError('UNSAFE_OUTPUT', 'output deve ser um diretório local, sem link simbólico ou junction.');
    }
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
    await fs.mkdir(directory, { mode: 0o700 });
  }
  if (!samePath(await fs.realpath(directory), directory)) {
    throw new AfdError('UNSAFE_OUTPUT', 'Diretório output redirecionado.');
  }
  const stem = path.parse(sourcePath).name;
  const dataPath = path.join(directory, `${stem}_1510.txt`);
  const reportPath = path.join(directory, `${stem}_1510.report.json`);
  const original = await fs.realpath(sourcePath);
  if (samePath(original, dataPath) || samePath(original, reportPath)) {
    throw new AfdError('SOURCE_COLLISION', 'Destino coincide com a origem.');
  }
  const lockPath = path.join(directory, `.${stem}_1510.lock`);
  let lock: FileHandle;
  try {
    lock = await fs.open(lockPath, 'wx', 0o600);
  } catch (error) {
    if (errorCode(error) === 'EEXIST') throw new AfdError('OUTPUT_LOCKED', 'Destino reservado por outra execução ou lock remanescente.');
    throw error;
  }
  const token = randomUUID();
  const dataTemp = path.join(directory, `.${token}.data.tmp`);
  const reportTemp = path.join(directory, `.${token}.report.tmp`);
  const ownedTemps = new Set<string>();
  async function writeTemporary(target: string, content: Buffer): Promise<void> {
    const handle = await fs.open(target, 'wx', 0o600);
    ownedTemps.add(target);
    try {
      await handle.writeFile(content);
      await handle.sync();
    } finally {
      await handle.close();
    }
  }
  let reportPublished = false;
  let dataPublished = false;
  try {
    await requireAbsent(dataPath);
    await requireAbsent(reportPath);
    await writeTemporary(dataTemp, output);
    await writeTemporary(reportTemp, report);
    await publish(reportTemp, reportPath);
    reportPublished = true;
    await publish(dataTemp, dataPath);
    dataPublished = true;
  } finally {
    const rollback = await Promise.allSettled(
      reportPublished && !dataPublished ? [rollbackReport(reportTemp, reportPath)] : [],
    );
    const results = await Promise.allSettled([...ownedTemps].map((temporary) => fs.rm(temporary, { force: true })));
    const lockResults = await Promise.allSettled([lock.close()]);
    const removeLock = await Promise.allSettled([fs.rm(lockPath, { force: true })]);
    if ([...rollback, ...results, ...lockResults, ...removeLock].some((result) => result.status === 'rejected')) {
      throw new AfdError('OUTPUT_CLEANUP', 'Falha ao limpar relatório parcial, temporários ou lock. Verifique output localmente.');
    }
  }
}
