# Repository Guidelines

## Estrutura e arquitetura

Este projeto é um rastreador pessoal de candidaturas pelo WhatsApp, em Node.js e TypeScript. `src/domain/` contém regras independentes de frameworks; `src/application/` contém casos de uso e portas; `src/adapters/` implementa WhatsApp, OpenAI, Sheets, SQLite, leitura de links e apresentação. `src/bootstrap/` e `src/main.ts` configuram e compõem o sistema. Testes ficam em `tests/`; ferramentas de estilo, em `tooling/`.

Preserve dependências voltadas para dentro: domínio não depende da aplicação; o núcleo não importa SDKs, adaptadores, ambiente ou I/O. Injete relógio, geração de códigos e persistência pelas portas existentes. Consulte o `README.md` para configuração e operação.

## Comandos de desenvolvimento

Use Node.js >=22.16 e npm. A versão de referência está em `.node-version`.

- `npm ci`: instala dependências do lockfile.
- `npm run dev`: executa com reinício automático.
- `npm run build` e `npm start`: compilam e executam `dist/`.
- `npm run typecheck`, `npm run lint` e `npm run format:check`: verificam tipos e estilo.
- `npm test` ou `npm run test:watch`: executam Vitest.
- `npm run check`: reúne verificações, testes e build.
- `npm run format`: aplica Prettier seguido das correções de estilo do ESLint.

Mantenha comandos sincronizados com `package.json` e `README.md`. Preserve `package-lock.json`.

## Estilo e nomenclatura

Siga a skill local `project-code-style` e as configurações existentes: dois espaços, aspas simples, sem ponto e vírgula, blocos expandidos e linhas em branco após declarações e blocos. Use uma propriedade por linha em objetos/interfaces com múltiplas propriedades e um argumento por linha em chamadas com mais de dois argumentos.

Mantenha imports no início e exports no final, preservando inicialização e nomes públicos. Prefira `const`, enums e early returns; não use `var`. Preserve strings externas e comentários de segurança. Use a rotina compartilhada de formatação: Prettier sozinho não aplica todas as regras. Arquivos TypeScript usam nomes descritivos em `kebab-case`.

## Testes e validações

Use `*.test.ts`; testes das ferramentas usam `*.test.mjs`. Não há limiar de cobertura. Teste o núcleo com portas em memória, sem SDKs ou banco. Adaptadores podem usar SQLite temporário e APIs simuladas. Nunca envie mensagens nem altere planilhas reais nos testes.

Cubra entradas inválidas, expiração, deduplicação, falhas externas e gravações incertas. Preserve testes de arquitetura contra dependências externas e ciclos. Registre verificações executadas e limitações; integração simulada não comprova acesso real aos serviços.

## Commits e pull requests

Não há histórico Git disponível para inferir convenções. Use assuntos imperativos e commits focados, como `Adiciona consulta por status`. Descreva comportamento, validações, issues relacionadas e mudanças de configuração nos PRs. Inclua imagens quando houver mudança visual.

## Segurança e configuração

Não versione nem registre segredos, sessões ou mensagens pessoais. Preserve `.env.example` e exclusões de `.gitignore`. Exija remetente autorizado e código atual antes de gravar; modelos só consultam ou preparam propostas. Trate páginas e células como dados não confiáveis, preserve proteções SSRF e use Sheets `RAW`, alterando apenas células necessárias. Reconcilie gravações incertas antes de qualquer repetição.
