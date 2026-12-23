# Repository Guidelines

## Estrutura e arquitetura

Rastreador pessoal de candidaturas em Node.js e TypeScript. Organização atual:

- `src/domain/`: agregados de candidaturas completas e propostas; factories, objetos de valor e contratos de repository.
- `src/application/`: handlers, DTOs somente de leitura, mappers, enums, comandos e apresentação.
- `src/infrastructure/`: serviços externos, repositories de Sheets e Memcached, além de persistência local em SQLite.
- `src/shared-kernel/contracts/`, `constants/` e `enums/`: contratos, constantes e enums compartilhados sem I/O; demais arquivos de `shared-kernel` mantêm configuração, implementações técnicas e comandos auxiliares.
- `src/api/main.ts` e `src/api/configuration/`: inicialização e composição.
- `tests/` e `tooling/`: testes e ferramentas de estilo.

Preserve o núcleo sem SDKs, implementações técnicas ou I/O. Domínio e aplicação podem consumir os agrupamentos puros de `shared-kernel`. A aplicação também pode importar exclusivamente tipos dos contratos locais de integração, conforme as exceções explícitas nos testes de arquitetura. Injete colaboradores individualmente. Handlers estendem contratos abstratos baseados em `IHandler` e expõem apenas `handle`. Consulte a skill local [code-style](.agents/skills/code-style/SKILL.md) antes de alterar essas convenções.

## Desenvolvimento e estilo

Use Node.js >=22.16; referência em `.node-version`. Execute `npm ci`, desenvolva com `npm run dev` e compile com `npm run build`; `npm start` executa `dist/`. Preserve o lockfile e sincronize comandos com `package.json` e `README.md`.

Use dois espaços, aspas simples, sem ponto e vírgula, chaves expandidas e linhas em branco entre declarações e após blocos. Objetos/interfaces com múltiplas propriedades e chamadas com mais de dois argumentos devem distribuir os itens em linhas próprias. Mantenha imports no início, exports no final, arquivos em `kebab-case` e propriedades privadas com `_`. Prefira `const`, enums e early returns; não use `var`. Preserve contratos externos e comentários de segurança.

`npm run format` aplica Prettier e correções do ESLint; Prettier sozinho não reproduz todas as convenções.

## Testes e validações

Use Vitest com `*.test.ts` ou `*.test.mjs` para ferramentas. Execute `npm test`, `npm run test:watch` ou `npm run check` para tipos, lint, formatação, testes e build. Verificações individuais: `typecheck`, `lint` e `format:check`. Não há limiar de cobertura.

Teste regras com portas em memória e adaptadores com APIs simuladas/SQLite temporário. Nunca envie mensagens nem altere planilhas reais nos testes. Cubra autorização, expiração, deduplicação, falhas parciais e reconciliação; preserve testes de dependências e ciclos. Simule a hora com Vitest. Informe resultados e limitações sem confundir simulação com validação real.

## Commits e pull requests

O histórico usa tipo, escopo opcional, Gitmoji e descrição, por exemplo `feat(commands):✨ Adiciona contagem por status`. Faça commits coesos; PRs devem explicar comportamento, validações, configuração e issues relacionadas.

## Segurança e dados

Não versione nem registre segredos, sessões ou mensagens. Preserve `.env.example`, `.gitignore`, autorização, códigos atuais e proteções SSRF. Modelos só consultam ou preparam propostas. Use Sheets `RAW`, IDs internos estáveis e atualização apenas das células alteradas.

Persista a intenção antes de gravar; reconcilie resultados incertos sem repetição automática. O acompanhamento usa somente `JobApplication` com `Opportunity` imutável e `IJobApplicationRepository`; não recrie a raiz de oportunidades. A planilha usa uma aba de oito colunas e mantém `APPLICATION_ID` estável. Propostas por JID usam `change` singular, Memcached, versão para gravação condicional e prazo de 15 minutos por alteração do agregado. Obtenha o JID do destino autorizado da resposta. `ProposalExpiration` e `MessageCleanupService` são os pontos de uso de `Date.now()` no domínio e na aplicação. Histórico, ledger e fluxo global de limpeza permanecem no SQLite. Não altere dados reais como parte de uma refatoração.
