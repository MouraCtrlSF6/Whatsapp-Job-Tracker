# Testes por camada

A organização acompanha as responsabilidades atuais de `src/`. Os documentos
[Evolução da arquitetura e convenções](../.agents/skills/project-architecture/references/evolucao-arquitetura-e-convencoes.md)
e [Evolução dos serviços e do bot](../docs/evolucao-servicos-api-shared-kernel-e-bot.md)
orientaram os cenários. Seus resultados históricos não substituem a execução atual.

```text
tests/
  api/                         entrada e ciclo de vida
    configuration/             composição por contratos abstratos
  application/
    adapters/presentation/     respostas textuais
    handlers/                  consultas, conversa e propostas
    mappers/                   tradução de snapshots e assinaturas
    services/                  processamento e fila
    dispatch-tools.test.ts     permissões e validação de ferramentas
  domain/
    primitives/                identidade e igualdade por valor
    job-applications/          candidatura completa, status e valor de oportunidade
    change-proposals/          intenção e transições
    spreadsheets/              integridade tabular
  infrastructure/
    services/                  WhatsApp, OpenAI, links e planilhas
    repositories/              agregados em Sheets e SQLite
    persistence/               histórico, ledger e migrações
  shared-kernel/               configuração e lock
  architecture/                dependências e ciclos
  integration/                 colaboração entre camadas com serviços simulados
  e2e/                         mapa dos cenários futuros
  support/                     fixtures, portas em memória e respostas simuladas
  tooling/                     ferramentas de desenvolvimento
```

Os grupos `handlers/queries` e `handlers/proposals` reúnem cenários que atravessam
vários handlers da mesma responsabilidade. Não representam novas camadas de produção.
`support/`, `architecture/`, `integration/`, `e2e/` e `tooling/` são agrupamentos próprios
da estratégia de teste.

## Execução

Usar Node.js >= 22.16, necessário para `node:sqlite`.

```powershell
npm test
npm test -- tests/domain
npm test -- tests/application
npm test -- tests/api
npm test -- tests/infrastructure
npm test -- tests/integration tests/architecture
npm run typecheck
```

`npm test` descobre os arquivos `*.test.ts` e `*.test.mjs` recursivamente. Os testes
executáveis usam APIs simuladas, portas em memória e bancos SQLite temporários.
Não exigem credenciais reais e não enviam mensagens ou alteram planilhas reais.

## Mapa de classes e comportamentos

| Camada         | Classes e componentes                                                                                                             | Evidência exercitada                                                                                                                |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| API            | `Bot`                                                                                                                             | Preflight antes da conexão; ordem de pausa, drain, stop e dispose; lock; repetição de start/stop; liberação após falhas             |
| API            | `DependencyInjection`                                                                                                             | Resolução por contrato, cache por container, isolamento, ciclos, registros ausentes, compartilhamento SQLite e descarte idempotente |
| API            | Entrada `main`                                                                                                                    | Uma inicialização e código de saída em falha                                                                                        |
| Aplicação      | `ReadJobsHandler`, `QueryJobsHandler`, `ListJobsHandler`, `CountJobsHandler`, `FindJobByExternalIdHandler`, `FindJobByRefHandler` | Leitura direta de candidaturas completas, IDs textuais, seleção ambígua, filtros, total e limite do agente                          |
| Aplicação      | `PrepareCreateProposalHandler`, `PrepareEditProposalHandler`, `ConfirmProposalHandler`                                            | Preparação sem escrita, código vigente, expiração, duplicidade, seleção desatualizada e intenção persistida antes da escrita        |
| Aplicação      | `ReconcileProposalHandler`, `CancelProposalHandler`, `DismissProposalHandler`, `GetPendingProposalHandler`                        | Reinício, leitura indisponível, operação incerta, cancelamento, descarte e visibilidade da pendência                                |
| Aplicação      | `ConversationHandler`, `JobCommands`, `DispatchTools`                                                                             | Comandos sem agente, encaminhamento, histórico, dados externos não confiáveis e ferramentas limitadas a consulta/preparação         |
| Aplicação      | `ProcessMessageService`                                                                                                           | Ordem da fila, drain, deduplicação, resposta persistida antes de reenvio, interrupção e erros sem vazamento                         |
| Aplicação      | `TextPresenter`, mappers                                                                                                          | Texto, status e regiões; DTO a partir de snapshots; assinatura alterada por mudança de conteúdo                                     |
| Domínio        | `Entity`, `AggregateRoot`, `ValueObject`                                                                                          | Identidade, tipo concreto, componentes, cópia e congelamento                                                                        |
| Domínio        | `Opportunity`, `Company`, `ExternalOpportunityId`, `OpportunityLink`                                                              | Imutabilidade, igualdade por valor, zeros, normalização e equivalência                                                              |
| Domínio        | `JobApplication` e sua factory                                                                                                    | Status inicial, correções sem sequência artificial, revisão atômica, identidade estável e reconstituição estrita                    |
| Domínio        | `ChangeProposal`, sua factory e alterações propostas                                                                              | Validade, confirmação, transições, descarte, reconstituição e intenção imutável                                                     |
| Domínio        | `Spreadsheet`, `Sheet`                                                                                                            | Identidade composta da aba, snapshots, coordenadas, tipos de célula e unicidade                                                     |
| Infraestrutura | `GoogleSheetsService`, `SpreadsheetsService`                                                                                      | Provedor configurado, tradução, cabeçalhos, RAW, formatação e ausência de repetição automática de escritas                          |
| Infraestrutura | `SheetTable`, `SheetsJobApplicationRepository`                                                                                    | Atualização por ID após reordenação, células alteradas, duplicidade, oito colunas e uma operação de escrita                         |
| Infraestrutura | `SqliteState`, `SqliteChangeProposalRepository`                                                                                   | Persistência após reabertura, histórico limitado, ledger, uma pendência, rollback e proteção da intenção incerta                    |
| Infraestrutura | `OpenAIAgent`, `WebSearchLinkReader`                                                                                              | Limite de rodadas, argumentos, call_id, citações, orçamento, timeout e falhas sem vazamento                                         |
| Infraestrutura | `WhatsAppService` e adaptadores                                                                                                   | Autorização, modos, LID, sessão, reconexão, grupos, ecos e fragmentação de respostas                                                |
| Infraestrutura | `LinksService`, `SafeLinkReader` e auxiliares                                                                                     | SSRF, DNS, redirecionamentos, tamanho, HTML, cache e tentativas por mensagem                                                        |
| Infraestrutura | `LegacyJobSheet`, `MigrateAggregates`, `SheetsMigrationDestination`, `SqliteMigrationJournal`                                     | Duas origens, órfãos, manifesto v2 anterior às escritas, simulação, retomada e destinos incompatíveis                               |

Interfaces, contratos abstratos, enums e DTOs sem regras são verificados pela
tipagem e pelos consumidores. Não há teste artificial para cada getter ou construtor
que apenas transporta dados. A matriz descreve cenários, não uma afirmação de 100%
de cobertura de linhas ou ramos. CLI de migração, sinais do sistema operacional e
conexões reais exigem os cenários adicionais do [mapa E2E](e2e/README.md).

O teste de fluxo em `integration/` usa cliente OpenAI simulado e persistência em
memória: comprova colaboração entre componentes, sem comprovar acesso aos serviços.
