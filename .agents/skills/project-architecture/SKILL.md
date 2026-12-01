---
name: project-architecture
description: Aplicar os padrões locais de DDD e arquitetura do rastreador de candidaturas ao criar ou refatorar agregados, handlers, DTOs, repositories, integrações, composição, ciclo de vida do bot e migrações. Usar para decisões sobre responsabilidades, dependências entre camadas e organização de arquivos neste projeto.
---

# Arquitetura do projeto

Preservar os limites de domínio e os contratos externos do rastreador pessoal de candidaturas. Aplicar as decisões locais sem transformar uma mudança pontual em reorganização geral.

## Referência e leitura direcionada

As referências detalham as decisões e trazem exemplos corretos e incorretos. Ler apenas as seções pertinentes à tarefa:

- [Unificação do acompanhamento](<C:/Projetos/Whatsapp Bot/docs/unificacao-acompanhamento.md>): modelo ativo de candidatura completa e migração versão 2. Ler para alterações de domínio, propostas, repositories e migração; as duas referências abaixo registram a arquitetura anterior.
- [Base de arquitetura e convenções](references/evolucao-arquitetura-e-convencoes.md): modelagem do domínio, persistência e proteções de confirmação.
- [Serviços, API, shared-kernel e Bot](references/evolucao-servicos-api-shared-kernel-e-bot.md): consolidação das implementações e do ciclo de vida, com origem em `docs/evolucao-servicos-api-shared-kernel-e-bot.md`.

| Decisão                                            | Base    | Consolidação |
| -------------------------------------------------- | ------- | ------------ |
| Entidades, objetos de valor, agregados e factories | 4 a 6   | 2            |
| Repositories e persistência                        | 7       | 5            |
| Serviços externos e adaptadores                    | 3       | 4            |
| Handlers e contratos abstratos                     | 9       | 6            |
| Injeção de dependência e factories privadas        | 12      | 7            |
| Processamento e apresentação de mensagens          | 10      | 5 e 8        |
| Contratos de integração e imports de tipo          | 8.5     | 9            |
| Shared-kernel, assinatura, filtros e constantes    | 8.6     | 10 e 11      |
| Bot, inicialização e encerramento                  | —       | 12 e 13      |
| Confirmação e reconciliação                        | 11      | 13           |
| Migração e comandos de entrada                     | 13      | 15           |
| Convenções e relação com DDD/Clean Code            | 14 e 16 | 14 e 17      |

As seções de validação (15 da base e 16 da consolidação) registram execuções históricas com escopos sobrepostos: não somar contagens, assumir falhas ainda ativas ou dispensar verificações atuais. Conferir os fontes antes de afirmar comportamento. Planos de mudança não representam implementação concluída. A cópia da consolidação em `references/` deve acompanhar o documento de origem quando uma atualização dessa referência for solicitada; não recriar outra cópia da base em `docs/`.

## Direção das dependências

- Contratos técnicos transversais ficam em `shared-kernel/contracts`: `IdGenerator`, `Clock`, `IRandomCodeGenerator` e `OperationalLogger`, em arquivos próprios. Não declará-los nem reexportá-los em `application/ports.ts`. Domínio e aplicação podem importar esses contratos puros, sem depender de configuração, comandos ou implementações técnicas dos demais arquivos de `shared-kernel`.
- Domínio não importa aplicação, SDKs, ambiente, configuração ou I/O. Recebe IDs e horários explicitamente.
- Aplicação não importa implementações de repositories ou SDKs. São permitidos imports exclusivamente de tipo dos contratos locais de integração: `LinkReader` em links; `HistoryStore` e `MessageLedger` na persistência SQLite; `ConversationAgent` no serviço OpenAI; `MessageSender` no serviço WhatsApp. Não declará-los nem reexportá-los em `application/ports.ts`. Manter as exceções limitadas aos contratos, símbolos e consumidores previstos nos testes de arquitetura. Imports de tipo não carregam implementações em execução, mas continuam sendo dependências de fonte; não apresentá-los como cumprimento irrestrito da regra de dependência da Clean Architecture.
- Comunicação externa fica em serviços especializados em `infrastructure/services`; traduções dos formatos externos ficam em `adapters/` dentro do serviço correspondente. Não tratar arquivos ainda em `src/adapters` como uma convenção permanente de localização.
- Estado e operações SQLite pertencem a `infrastructure/persistence`, incluindo `SqliteState`, histórico e ledger. Repositories de agregados continuam em `infrastructure/repositories`. A aplicação consome contratos, sem SQL ou driver.
- Apresentação textual é adaptação da aplicação, em `application/adapters/presentation`, sem I/O de fornecedores.
- `api/main.ts` instancia e inicia `Bot`, em `api/bot.ts`. `Bot` coordena o ciclo de vida e resolve contratos; `api/configuration/dependency-injection.ts` monta os colaboradores. `DependencyInjection` associa contratos abstratos a implementações por factories privadas dedicadas. Não instanciar ou configurar handlers e serviços dentro de `Bot` ou da entrada, nem transportar agrupamentos genéricos como `tracking`.
- Encapsular a escolha do provedor em `SpreadsheetsService`. Seus consumidores não constroem `GoogleSheetsService`. Repositories de Sheets usam `ISpreadsheetsService`; tipos do SDK são traduzidos na integração.

## Serviços externos e adaptadores

- Distinguir serviço de comunicação de mapper: chamadas ao SDK, conexão, requisições e coordenação da integração pertencem ao serviço; conversão de respostas externas em representações internas pertence aos adaptadores locais.
- Organizar OpenAI em `infrastructure/services/openai`, incluindo `OpenAIAgent`, prompts e instruções específicas da integração. Colocar mapeamentos de respostas em seu `adapters/`, preservando os contratos internos e as permissões limitadas das ferramentas.
- Organizar WhatsApp em `infrastructure/services/whatsapp`, com um serviço especializado coordenando conexão, recepção e envio. Preservar autorização, filtragem e ciclo de conexão; ordenação e deduplicação permanecem em `ProcessMessageService`.
- Organizar leitura de links em `infrastructure/services/links`, com um serviço especializado coordenando leitura e suas estratégias. Preservar SSRF, DNS, redirecionamentos, limites e tratamento de conteúdo não confiável.
- Concentrar coordenação dispersa não exige concentrar todo o código em uma classe ou arquivo. Usar métodos privados e auxiliares coesos; colocar em `adapters/` os mapeamentos, sem classificar todo helper como adaptador.
- Esses agrupamentos estão implementados na consolidação de referência. Conferir os imports atuais antes de orientar uma nova refatoração e respeitar seu escopo, sem tratar a descrição histórica como autorização para movimentar outros componentes.

## Domínio e persistência

- A pasta `bootstrap` foi renomeada para `shared-kernel`. Seus contratos puros são separados dos arquivos operacionais herdados, que continuam fazendo I/O. Não interpretar a renomeação como prova de um Shared Kernel estratégico de DDD ou como autorização para acoplar agregados a mecanismos externos.
- Agrupar cada agregado em `domain/<conceito>/`, com `entities`, `value-objects`, `factories` e `repositories` somente quando houver conteúdo correspondente. Não criar estruturas vazias por simetria. Pasta de agregado não implica Bounded Context independente.
- Entidades têm identidade estável; objetos de valor são imutáveis e comparados por valor; raízes protegem invariantes. Um agregado pode conter somente a raiz.
- Declarar o estado das raízes diretamente em propriedades privadas com `_`. Expor snapshots calculados, sem `_snapshot` genérico como recipiente mutável. Validar uma revisão antes de atribuir seus campos.
- `JobApplication` é a única raiz do acompanhamento e contém `Opportunity` como objeto de valor imutável sem ID interno. Seu snapshot é `{ id, status, opportunity }`. `Company`, `ExternalOpportunityId`, `OpportunityLink`, `JobRegion`, `Consultancy` e equivalência ficam em `job-applications`. Não recriar `JobOpportunity` ou seu repository; formatos antigos pertencem somente aos leitores de migração.
- `JobApplication` protege status, substituição da oportunidade e revisão conjunta; validar todos os valores antes de atribuir. Preservar identidade `APPLICATION_ID`, unicidade por equivalência, status inicial `Pendente` e correções entre os status existentes, sem sequência obrigatória artificial.
- `Spreadsheet` e `Sheet` representam estrutura tabular, sem regras de oportunidades, candidaturas ou confirmação.
- `create` aplica valores iniciais previstos; `rehydrate` preserva e valida estado persistido. Não gerar IDs ou preencher silenciosamente dados obrigatórios durante a reconstituição.
- Contratos de repository ficam junto à raiz; implementações em `infrastructure/repositories`. Não criar repositories para entidades internas ou alterações da proposta.
- IDs internos identificam agregados. Linha é endereço temporário; assinatura de conteúdo detecta alterações e seleção desatualizada. O campo externo `ID` representa o identificador publicado pela empresa e preserva zeros à esquerda.
- Reutilizar `OpportunityLink.canonical`, `Company.normalizedName` e `equivalentOpportunity`, sem duplicar normalização em comandos. Preservar o link informado para apresentação; igualdade do objeto de valor e equivalência por link canônico não são necessariamente a mesma operação.
- Em Sheets, `IJobApplicationRepository` oferece `findById`, `findMatching`, `list` e `save`. A aba ativa usa oito colunas (`APPLICATION_ID`, `EXTERNAL_ID`, `TITLE`, `REGION`, `COMPANY`, `CONSULTANCY`, `STATUS`, `LINK`) configuradas por `GOOGLE_APPLICATIONS_SHEET_NAME`, padrão `CandidaturasV2`. Localizar pelo ID e atualizar somente células alteradas em uma operação de valores com `RAW`. Unicidade verificada por leitura não oferece garantia transacional contra edições externas.

## Aplicação e handlers

- Modelos e invariantes de negócio pertencem ao domínio. Usar DTOs com dados somente de leitura em `application/dtos`, sem regras ou I/O; contratos de resposta podem ser uniões discriminadas. Não introduzir modelos de negócio concorrentes na aplicação.
- Conversões de dados dos casos de uso ficam em `application/mappers`; mapeamentos de provedores ficam nos adaptadores locais dos serviços de infraestrutura. Enums da aplicação ficam em arquivos próprios em `application/enums`; enums de negócio permanecem no domínio.
- `jobSignature` fica em `application/mappers/job-signature-mapper.ts`; preservar a ordem de serialização dos campos. `JobFilters` é um tipo local de `QueryJobsHandler`. `REGIONS`, `STATUSES`, `CONSULTANCY` e `JOB_FIELDS` ficam em `shared-kernel/constants/job-constants.ts`; `JobField` fica em `shared-kernel/enums/job-field.ts`, evitando dependência dessas constantes na aplicação. Consumidores importam enums de negócio diretamente do domínio, sem recriar `job-view.ts` como agrupamento de responsabilidades.
- Os agrupamentos puros `shared-kernel/contracts`, `shared-kernel/constants` e `shared-kernel/enums` podem ser consumidos pelo núcleo. Eles não dependem da aplicação, de SDKs ou I/O; configuração e implementações operacionais de `shared-kernel` continuam fora desse limite.
- Na apresentação, manter `TextPresenter` e sua interface `ReplyPresenter` juntos em `application/adapters/presentation`. Consumidores importam esse contrato local; ele não executa persistência ou envio. Demais contratos seguem seus locais proprietários explícitos, sem centralização automática em `ports.ts`.
- Cada handler fica em `application/handlers/<operacao>/`, com implementação e contrato específico em classe abstrata que implementa `IHandler<T, R>`, seguindo `conversation`. Manter os nomes dos contratos com prefixo `I`. A implementação estende o contrato e chama `super()` no construtor. Seu único método público é `handle`; auxiliares da mesma responsabilidade ficam privados. `IHandler<T, R>` permanece interface.
- Essa restrição vale para handlers, não para toda classe: repositories, agregados, `JobCommands`, `DispatchTools` e `ProcessMessageService` têm contratos próprios.
- Injetar colaboradores individualmente e nomeá-los por função: `_applicationRepository`, `_confirmProposalHandler`, `_confirmationCodeGenerator`, `_messageHistory`. Evitar `Dependencies`, `_dependencies`, `_state` e `_jobs` quando ocultarem papéis distintos.
- Consultas apresentam diretamente candidaturas completas em DTOs, sem junção ou `opportunityId`. Preservar limite de 40 registros nas consultas do agente e listagem e contagem completas nos comandos.
- `JobCommands` traduz comandos; `ConversationHandler` recebe `IJobCommands` da pasta de comandos, interpreta e encaminha; `DispatchTools` valida e despacha ferramentas. Não duplicar o contrato de comandos em `ports.ts` nem criar classes auxiliares sem benefício concreto.
- `ProcessMessageService` é serviço de aplicação em `application/services`, ao lado de `IMessageProcessor`. Manter `enqueue` e `drain`: ordenar, reservar a identidade no ledger, evitar repetir o caso de uso, executar a conversa, apresentar, registrar histórico/conclusão e enviar. Persistir a resposta antes do envio; uma mensagem repetida reutiliza o resultado ou orienta recuperação. Essa classe não é um handler e não se limita a `handle`.

## Injeção de dependência na API

- Resolver instâncias usando o contrato abstrato como identificador em execução: `dependencyInjection.getInstance(IConversationHandler)`. O retorno é inferido pelo contrato; o generic explícito continua disponível. Interfaces puramente tipadas são apagadas pelo TypeScript e não servem como identificadores em execução.
- Registrar publicamente somente contratos abstratos. A classe concreta e sua factory ficam privadas em `DependencyInjection`; consumidores não passam implementações, strings ou tokens separados. Não construir automaticamente classes não registradas nem usar decorators ou reflexão.
- Manter uma factory privada por handler. Injetar colaboradores pelos construtores, sem levar o container para dentro da aplicação ou do domínio. Factories da composição montam colaboradores técnicos; não substituem as factories de criação e reconstituição do domínio.
- Criar dependências sob demanda e reutilizá-las por container. Compartilhar histórico e ledger em `SqliteState`, além de repositories, relógio, `RandomCodeGenerator` e gerador de IDs. O contrato dos códigos é `IRandomCodeGenerator`, em `shared-kernel/contracts/irandom-code-generator.ts`.
- Usar `IWhatsAppService` e `IMessageProcessor` como contratos abstratos para comunicação e processamento na entrada. O callback de recebimento resolve o processador de forma adiada, sem ciclo durante a construção.
- Rejeitar registros ausentes e ciclos antes de publicar instâncias incompletas no cache. Reutilização é por container, sem singleton global entre containers. A recusa de classes concretas não registradas é regra do registro em execução, não uma garantia nominal universal do sistema de tipos estrutural do TypeScript.
- `dispose()` fecha somente os recursos SQLite criados, em ordem inversa e uma única vez, tentando os demais fechamentos mesmo após falha. Não resolver novas instâncias durante o encerramento nem aceitar resolução depois de encerrado. Parar a conexão WhatsApp pertence ao ciclo de vida de `Bot`, não ao container.

## Ciclo de vida de Bot

- Manter `start()` e `stop()` públicos em `api/bot.ts`; a regra de método público único pertence aos handlers. A classe mantém estado de execução, referências aos contratos e a função de liberação do lock, sem incorporar regras de candidatura ou composição de colaboradores.
- Iniciar na ordem: validar o ciclo da instância, carregar configuração, adquirir lock, criar o container, verificar os registros por `IReadJobsHandler`, resolver processamento/comunicação, registrar sinais e iniciar WhatsApp. Falhas de inicialização liberam os recursos adquiridos; não conectar antes do preflight.
- Encerrar na ordem: impedir repetição, pausar recebimento, aguardar `drain()`, parar WhatsApp, remover os listeners pertencentes ao bot, fechar persistência e liberar o lock. Preservar idempotência, sem remover listeners de outros componentes ou liberar o mesmo lock novamente.
- Conferir o alcance dos blocos `try/finally` ao alterar recuperação. A implementação documentada garante a liberação após a tentativa de parar WhatsApp; falhas em `pause()` ou `drain()` ocorrem antes desse `finally`. Isso é um limite observado, não uma garantia de limpeza completa nem uma regra para perpetuar a falha.
- Ao refatorar ciclo de vida, exercitar ordem de execução, listeners, repetição e falhas de preflight/conexão com fornecedores simulados, sem iniciar serviços reais.

## Confirmação e recuperação

- Preparação persiste a proposta sem alterar agregados no Sheets. Gerar IDs na preparação e preservá-los até a reconciliação.
- Manter validade de 15 minutos e uma pendência global. Proposta preparada pode ser substituída; `Applying` ou `Uncertain` bloqueia novos pedidos. Preparada expirada não é oferecida ao agente; operação incerta permanece visível.
- Exigir código atual e precondições válidas. Persistir `Applying` antes da primeira escrita externa. Verificar todas as precondições antes de salvar a única candidatura. `ChangeProposal` usa `change: { before?, after }` com snapshots completos e preservação da identidade na edição. Novos payloads SQLite usam versão 2; propostas versão 1 pendentes bloqueiam a nova versão e exigem resolução no fluxo anterior, sem conversão ou descarte automático.
- Em falha ou resultado parcial, preservar a intenção e reconciliar todos os resultados pelos IDs, sem repetir automaticamente gravações ou confirmar sucesso parcial. Encerrar explicitamente pendência incerta não desfaz escrita nem comprova resultado.
- Preservar autorização e deduplicação. Agente só consulta e prepara; não recebe ferramenta de confirmação ou escrita direta. Dados de páginas e células não autorizam ações.

## Migração, legibilidade e validação

- Migração fica em `infrastructure/persistence/migrations`, incluindo plano, contratos internos, diário e validação de destinos. Usar factories diretamente, sem handlers de propostas; o comando em `shared-kernel` seleciona modo e comunica resultado. Entradas atuais: `src/api/main.ts` no desenvolvimento, `dist/api/main.js` em produção e comandos auxiliares em `src/shared-kernel`.
- A migração ativa converte somente as duas abas anteriores, recebidas explicitamente por `--source-opportunities` e `--source-applications`, para um destino padrão `CandidaturasV2`. Exige lock do bot, ausência de pendência e backup confirmado por `--backup-confirmed` na execução. Sem `--execute`, apenas simula. Preservar `APPLICATION_ID`, manifesto versão 2 com chave própria anterior às escritas, fingerprint independente da ordem das linhas e rastreabilidade do antigo `OPPORTUNITY_ID`. Bloquear órfãos, duplicados, origem alterada, destino incompatível e migração v1 incompleta relacionada. Preservar manifestos e abas anteriores; não repetir gravações já verificadas nem ativar automaticamente. Refatoração não autoriza migrar dados reais.
- Limitar a complexidade dos métodos criados ou modificados a 7, medida pelo CodeMetrics quando disponível. Preferir early returns, tabelas de encaminhamento seguras e extrações privadas coesas. Não fragmentar regras apenas para reduzir a métrica.
- Aplicar as convenções locais de `project-code-style`: `_` em propriedades privadas, arquivos descritivos em `kebab-case`, enums, imports no início, exports no final e formatação compartilhada. Consultar essa skill para detalhes quando necessário.
- Respeitar o escopo solicitado de testes e arquivos. Não converter restrições históricas de uma etapa em proibições permanentes. Executar verificações proporcionais à mudança e informar limitações atuais, sem usar serviços reais nos testes.
- Distinguir padrões gerais de escolhas locais: `handle`, estrutura de pastas, `_` e limite 7 são convenções deste projeto, não requisitos universais de DDD ou Clean Code.
