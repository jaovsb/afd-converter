import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { convert595 } from './converter.js';
import { createReport, serializeReport } from './report.js';
import { writeOutput } from './safeWrite.js';
import { AfdError } from './types.js';

const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const USAGE = 'Uso: npm.cmd run convert -- ".\\input\\arquivo.txt" [--dry-run]';

function systemError(error: unknown): string {
  if (error instanceof AfdError) return error.message;
  const code = (error as NodeJS.ErrnoException | null)?.code;
  const descriptions: Record<string, string> = {
    ENOENT: 'Arquivo ou diretório não encontrado.',
    EACCES: 'Acesso negado.', EPERM: 'Operação não permitida.',
    EISDIR: 'A entrada deve ser um arquivo regular.',
    ENOSPC: 'Espaço insuficiente para concluir a escrita.',
    EEXIST: 'Destino ou temporário já existe.',
    EBUSY: 'Arquivo ou diretório em uso.',
    EMFILE: 'Limite de arquivos abertos atingido.',
  };
  return code !== undefined && Object.hasOwn(descriptions, code)
    ? `${code}: ${descriptions[code]}`
    : 'IO_ERROR: Falha local de leitura, escrita ou processamento; nenhum conteúdo foi exibido.';
}

export async function runCli(args: readonly string[], projectRoot = PROJECT_ROOT): Promise<number> {
  try {
    if (args.length === 1 && (args[0] === '--help' || args[0] === '-h')) {
      process.stdout.write(`${USAGE}\n`);
      return 0;
    }
    const files = args.filter((arg) => !arg.startsWith('--'));
    const flags = args.filter((arg) => arg.startsWith('--'));
    if (files.length !== 1 || files[0]!.startsWith('-') || flags.some((flag) => flag !== '--dry-run') || flags.length > 1) {
      throw new AfdError('ARGUMENTS', USAGE);
    }
    const inputPath = path.resolve(files[0]!);
    const root = await fs.realpath(projectRoot);
    const canonicalInput = await fs.realpath(inputPath);
    const relativeInput = path.relative(root, canonicalInput);
    if (relativeInput === '..' || relativeInput.startsWith(`..${path.sep}`) || path.isAbsolute(relativeInput)) {
      throw new AfdError('OUTSIDE_PROJECT', 'O arquivo de entrada deve estar dentro deste projeto.');
    }
    const handle = await fs.open(inputPath, 'r');
    let source: Buffer;
    try {
      if (!(await handle.stat()).isFile()) throw new AfdError('INPUT_NOT_FILE', 'A entrada deve ser um arquivo regular.');
      source = await handle.readFile();
    } finally {
      await handle.close();
    }
    const result = convert595(source);
    const dryRun = flags.includes('--dry-run');
    if (!dryRun) await writeOutput(root, inputPath, result.output, serializeReport(createReport(result)));
    process.stdout.write([
      'Formato detectado: AFD 595',
      '', 'Registros encontrados:',
      ...(['1', '2', '3', '4', '5'] as const).map((type) => `Tipo ${type}: ${result.counts[type]}`),
      `Tipo 6: ${result.type6Removed}`, '',
      'Trailer válido: SIM', `Linha pós-trailer reconhecida pela estrutura: ${result.signatureRemoved ? 'SIM' : 'NÃO'}`,
      'Erros: 0', `SHA-256 original: ${result.sourceSha256}`,
      `SHA-256 saída validada: ${result.outputSha256}`, '', 'Conversão possível: SIM',
      dryRun ? 'Dry-run: nenhum arquivo foi escrito.' : 'Conversão concluída: TXT e relatório JSON gerados em output/.',
      `Tipo 6 ${dryRun ? 'a remover' : 'removido'}: ${result.type6Removed}`,
      `Linha pós-trailer ${dryRun ? 'a remover' : 'removida'}: ${result.signatureRemoved ? 'SIM' : 'NÃO'}`,
      'Arquivo original não foi modificado.', '',
    ].join('\n'));
    return 0;
  } catch (error) {
    process.stderr.write(`Erro: ${systemError(error)}\nConversão abortada.\n`);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  process.exitCode = await runCli(process.argv.slice(2));
}
