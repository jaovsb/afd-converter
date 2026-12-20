# Conversor AFD 595 → 1510

CLI em TypeScript para converter localmente um AFD 595 para o layout 1510 descrito abaixo. A conversão roda sem acesso à rede e preserva o arquivo de origem.

## Instalação no Windows

Use Node.js 24 LTS com npm 11. Na raiz do projeto, instale as dependências do lockfile:

```powershell
npm.cmd ci
npm.cmd run convert -- --help
```

## Exemplo com dados sintéticos

Na raiz do projeto, gere um arquivo de exemplo com o mesmo gerador usado nos testes e execute a CLI:

```powershell
New-Item -ItemType Directory -Path .\input -Force | Out-Null
node --import tsx --input-type=module -e "import { writeFileSync } from 'node:fs'; import { input595 } from './fixtures/synthetic/builders.ts'; writeFileSync('input/exemplo-sintetico.txt', input595(), { flag: 'wx' });"

npm.cmd run convert -- ".\input\exemplo-sintetico.txt" --dry-run
npm.cmd run convert -- ".\input\exemplo-sintetico.txt"
```

O exemplo e a conversão recusam sobrescrever arquivos. O modo `--dry-run` converte e valida em memória, sem escrever arquivos. A conversão normal gera `output/exemplo-sintetico_1510.txt` e `output/exemplo-sintetico_1510.report.json`. O nome da saída deriva do nome da entrada. A CLI retorna código `0` em caso de sucesso ou ajuda e `1` em caso de erro.

A entrada deve estar dentro do projeto. A saída fica em `output/`, que deve ser um diretório local do projeto, sem link simbólico ou junction, em um sistema de arquivos com suporte a links físicos, como NTFS no Windows.

## Layout implementado

Os intervalos da tabela usam índices a partir de zero e excluem o limite superior.

| Tipo | Entrada (bytes) | Saída (bytes) | Operação |
| --- | ---: | ---: | --- |
| 1 | 236 | 232 | Preserva `[0, 232)` |
| 2 | 317 | 299 | Concatena `[0, 22)` e `[36, 313)` |
| 3 | 38 | 34 | Preserva `[0, 34)` |
| 4 | 49 | 34 | Preserva `[0, 34)` |
| 5 | 106 | 87 | Preserva `[0, 87)` |
| 6 | 24 | — | Remove e contabiliza |

O conversor usa offsets de bytes e preserva bytes não ASCII nos trechos mantidos. Exige um único cabeçalho tipo 1 na primeira posição e NSRs de nove dígitos ASCII estritamente crescentes. Aceita lacunas e preserva a ordem e a numeração. Usa CRLF entre registros e rejeita entradas com CRLF final, CR ou LF isolados ou linhas vazias.

O trailer 595 deve ter 55 bytes, com as contagens exatas dos tipos 2 a 6. O conversor reconstrói um trailer de 46 bytes com as contagens dos tipos 2 a 5 gravados. A única linha permitida após o trailer 595 é uma linha opcional de 100 bytes, reconhecida pela posição e pelo comprimento. A conversão remove essa linha e registra a remoção no campo `signatureRemoved` do relatório. A saída termina no trailer 1510.

## Validação e escrita

A CLI calcula SHA-256 da entrada e da saída e valida integralmente a estrutura de ambas antes da escrita. Na conversão normal, usa um lock por destino e grava, sincroniza e fecha os temporários antes de publicar. Cada nome final é criado por link físico no mesmo diretório. A operação recusa um nome já existente, inclusive se outro processo o criar durante a conversão. Se o sistema de arquivos ou as permissões impedirem o link, a CLI aborta.

O relatório é publicado antes do TXT. A publicação é individual, portanto uma interrupção abrupta pode deixar um relatório sem TXT, temporários ou um lock. Na falha de publicação do TXT, a CLI tenta remover o relatório se ele ainda apontar para o temporário da execução. A verificação e a remoção são operações separadas. Mantenha `output/` sob controle da CLI durante a conversão, pois o lock coordena instâncias da CLI e outros processos ainda podem alterar ou substituir arquivos. Se sobrarem temporários ou um lock após uma interrupção, confirme que a conversão terminou antes de removê-los.

## Testes e build

```powershell
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:golden
```

A suíte pública gera entradas sintéticas e verifica os bytes preservados e removidos conforme o layout descrito acima. O projeto não inclui uma fonte independente que confirme os recortes documentados. O build gera `dist/`. Para usar o build, execute `node .\dist\cli.js ".\input\exemplo-sintetico.txt" --dry-run`.

### Golden privado opcional

Forneça localmente uma entrada 595 e sua saída 1510 de referência, obtida de uma fonte independente. Use estes nomes dentro do projeto:

```text
fixtures/private/original-595.txt
fixtures/private/expected-1510.txt
```

**Se ambos os arquivos estiverem ausentes, o golden privado é IGNORADO.** Se houver apenas um arquivo, o teste falha com uma mensagem de par incompleto. Os testes sintéticos do comparador continuam rodando, inclusive em `npm.cmd run test:golden`. Com o par completo, o golden converte em memória e compara tamanho, SHA-256 e igualdade byte a byte. Ele informa se há divergência sem exibir registros ou hashes. Na ausência dos dois arquivos, a cobertura do layout vem dos casos sintéticos.

## Limites e cuidados

O conversor aceita apenas o layout descrito nesta documentação. A validação é estrutural e não verifica o significado de identificadores, nomes, datas ou horários. SHA-256 serve para identificar os arquivos. O programa não verifica autenticidade de assinaturas nem certifica conformidade jurídica.

A entrada e a saída ficam em memória. Use uma cópia estável da entrada e mantenha acesso restrito aos arquivos de trabalho. Durante o uso local, guarde AFDs reais em `input/`, saídas e relatórios em `output/` e o par golden em `fixtures/private/`. Essas pastas são ignoradas pelo Git. Há regras adicionais para extensões `.afd`, arquivos `.txt` com nomes típicos de AFD, saídas `*_1510.txt` e relatórios `*.report.json`. As regras usam nomes de arquivos e um AFD renomeado pode escapar delas. Trate os relatórios e a saída do terminal com o mesmo cuidado, pois contêm hashes e metadados dos arquivos. Antes de publicar, confira também o conteúdo já rastreado e em staging.
