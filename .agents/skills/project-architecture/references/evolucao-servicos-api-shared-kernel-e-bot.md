# Evolução dos serviços, da composição e do ciclo de vida do bot

> Registro histórico anterior à unificação. Para o modelo ativo de candidatura
> completa, propostas e migração versão 2, consulte
> [Unificação do acompanhamento](<C:/Projetos/Whatsapp Bot/docs/unificacao-acompanhamento.md>).

Este documento consolida a evolução do rastreador de candidaturas até a introdução da classe `Bot`, considerando a estrutura inspecionada em 1º de dezembro de 2026.

Complementa a referência [Evolução da arquitetura e convenções do projeto](<C:/Projetos/Whatsapp Bot/.agents/skills/project-architecture/references/evolucao-arquitetura-e-convencoes.md>). A referência permanece vinculada à skill `project-architecture`; este novo arquivo registra a progressão das implementações e explica como os componentes atuais se relacionam.

Os exemplos corretos e incorretos ilustram as convenções adotadas. Não representam um histórico de propostas descartadas. Trechos parciais pressupõem os imports e colaboradores descritos no contexto.

## 1. Progressão das responsabilidades

A arquitetura foi consolidada em torno de sete movimentos:

1. **Serviços externos especializados:** comunicação com OpenAI, WhatsApp e páginas públicas organizada na infraestrutura, com adaptadores locais de formato.
2. **Handlers por operação:** casos de uso com um único método público `handle`, mantendo detalhes da mesma responsabilidade em métodos privados.
3. **Composição por contratos abstratos:** `DependencyInjection` monta os colaboradores internamente e resolve instâncias pelo contrato, sem exigir a classe concreta no consumidor.
4. **Serviço de processamento de mensagens:** `ProcessMessageService` coordena fila, deduplicação, histórico, apresentação e envio.
5. **Contratos e conceitos compartilhados:** contratos técnicos, constantes globais e a enum de campos organizados nos agrupamentos puros de `shared-kernel`.
6. **Contratos junto das integrações:** histórico, ledger, agente, remetente e leitor de links declarados nas pastas dos componentes que os implementam.
7. **Ciclo de vida orientado a objetos:** a classe `Bot` concentra inicialização e encerramento; `main.ts` se limita à entrada do executável.

Os agregados e as proteções de persistência continuaram sendo a base dessas mudanças. A organização da execução não transferiu regras de domínio para serviços externos ou para o container.

## 2. Base de domínio preservada

| Conceito                | Responsabilidade                                              |
| ----------------------- | ------------------------------------------------------------- |
| `Entity`                | Identidade estável ao longo das alterações de estado          |
| `ValueObject`           | Conceito imutável, com igualdade por valor                    |
| `AggregateRoot`         | Raiz responsável pela integridade do agregado                 |
| `JobOpportunity`        | Dados da oportunidade, sem status de candidatura              |
| `JobApplication`        | Identidade da candidatura, referência à oportunidade e status |
| `ChangeProposal`        | Intenção de alteração, confirmação, expiração e transições    |
| `Spreadsheet` e `Sheet` | Representação tabular da integração com o armazenamento       |

Oportunidade e candidatura têm IDs próprios. A candidatura referencia a oportunidade por ID, sem incorporar uma instância mutável de outro agregado.

`Company` reúne nome e indicador de consultoria em um objeto de valor. `ExternalOpportunityId` preserva o identificador publicado pela empresa como texto. `OpportunityLink` mantém o valor informado e oferece uma representação canônica para equivalência.

As factories de domínio distinguem criação de reconstituição. A primeira aplica valores iniciais previstos; a segunda preserva identidade e estado persistidos, sem inventar IDs ou preencher silenciosamente campos obrigatórios ausentes.

Os repositories continuam representando raízes de agregado. Adaptadores de linha, intervalos A1, número físico da linha e detalhes do SDK não entram nas alterações de domínio armazenadas em uma proposta.

Essa separação aplica os padrões táticos de DDD: entidades, objetos de valor, agregados, factories e repositories. A escolha de pastas e nomes permanece uma convenção do projeto, não uma exigência literal desses padrões.

## 3. Estrutura atual

```text
src/
  api/
    main.ts
    bot.ts
    configuration/
      dependency-injection.ts
  domain/
    primitives/
    spreadsheets/
    job-opportunities/
    job-applications/
    change-proposals/
  application/
    handlers/
    services/
      process-message-service.ts
      imessage-processor.ts
    adapters/
      presentation/
    dtos/
    mappers/
    enums/
    ports.ts
  infrastructure/
    services/
      spreadsheets/
      openai/
      whatsapp/
      links/
    repositories/
      sheets/
      sqlite/
    persistence/
      sqlite/
      migrations/
  shared-kernel/
    contracts/
    constants/
    enums/
    system-services.ts
    config.ts
    process-lock.ts
    list-whatsapp-groups.ts
    migrate-aggregates.ts
```

Subpastas como `adapters` também aparecem dentro dos serviços que precisam traduzir formatos externos. A estrutura acima não enumera todos os arquivos desses agrupamentos.

## 4. Serviços externos e adaptadores de formato

### 4.1. Critério de distinção

Um serviço de integração coordena comunicação: SDK, conexão, requisições, respostas, falhas e particularidades do fornecedor.

Um adaptador de formato traduz representações entre os dois lados da fronteira. Essa tradução não precisa controlar a conexão nem executar o caso de uso.

**Correto:** o serviço solicita uma resposta ao provedor e usa um adaptador local para convertê-la em estruturas do projeto.

**Incorreto:** denominar como simples mapper uma classe que mantém conexão, envia requisições e coordena o protocolo completo de uma API.

Concentrar a coordenação em um serviço não obriga concentrar todo o código em um arquivo. Auxiliares técnicos e métodos privados continuam próximos quando pertencem à mesma responsabilidade.

### 4.2. OpenAI

O agrupamento `infrastructure/services/openai` contém:

- `OpenAIAgent`, responsável pela comunicação de conversa e execução controlada das ferramentas.
- `WebSearchLinkReader`, responsável pela estratégia de leitura usando busca.
- Instruções, prompts e definições de ferramentas específicas da integração.
- Adaptadores de respostas de conversa e busca em `adapters/`.
- O contrato `ConversationAgent`, usado pelo consumidor da aplicação.

Os construtores recebem colaboradores explícitos. A aplicação continua recebendo uma abstração do agente, sem manipular respostas do SDK.

O agente pode consultar informações e preparar propostas. A confirmação permanece fora das ferramentas oferecidas ao modelo.

### 4.3. WhatsApp

`WhatsAppService`, em `infrastructure/services/whatsapp`, concentra conexão, recepção, envio, pausa, encerramento e consulta de grupos.

Os adaptadores locais convertem mensagens recebidas, resumos de grupos e partes de respostas. A autorização permanece como auxiliar da integração, sem absorver a fila ou o ledger da aplicação.

Preservaram-se os modos de operação, a identificação de remetentes, os filtros, a persistência de credenciais, a reconexão e as proteções contra processamento das respostas do próprio bot.

### 4.4. Leitura de links

`LinksService`, em `infrastructure/services/links`, coordena leitura direta, busca opcional, cache e reutilização de tentativas dentro de uma mensagem.

`SafeLinkReader` mantém as verificações de URL, DNS, endereços públicos, redirecionamentos, certificado, tempo, formato e tamanho de conteúdo. A extração de HTML para os dados internos fica no adaptador local.

Conteúdo obtido de páginas continua sendo dado não confiável. A leitura não autoriza confirmação ou escrita.

### 4.5. Planilhas

`SpreadsheetsService` encapsula a escolha do provedor e implementa o contrato utilizado pelos repositories de Sheets.

**Correto:**

```typescript
const service = new SpreadsheetsService()

const repository = new SheetsJobOpportunityRepository(
  service,
  configuration.opportunitiesSheetName,
)
```

O consumidor não precisa construir `GoogleSheetsService`. A integração do Google continua dentro do serviço de planilhas, incluindo seu adaptador de resposta.

Essa responsabilidade é distinta da do repository: o serviço comunica com o armazenamento; o repository persiste e reconstitui um agregado.

## 5. Persistência e apresentação

### 5.1. Estado SQLite

[SqliteState](<C:/Projetos/Whatsapp Bot/src/infrastructure/persistence/sqlite/sqlite-state.ts>) fica em `infrastructure/persistence/sqlite` e implementa histórico e ledger de mensagens.

O repository de propostas continua separado em `infrastructure/repositories/sqlite`. O diário de migração também mantém sua responsabilidade própria.

Não se misturam em uma única abstração:

- Histórico usado na conversa.
- Deduplicação de mensagens recebidas.
- Intenção de alteração aguardando confirmação ou reconciliação.
- Progresso da conversão do armazenamento legado.

### 5.2. Apresentação na aplicação

`TextPresenter`, `ReplyPresenter` e a formatação dos valores ficam em `application/adapters/presentation`.

O presenter recebe uma resposta interna e produz texto. O envio desse texto é responsabilidade do remetente.

**Correto:**

```typescript
const text = replyPresenter.present(reply)

await messageSender.send(destination, text)
```

**Incorreto:** fazer `TextPresenter` consultar SQLite ou enviar a mensagem pelo SDK do WhatsApp.

## 6. Handlers e contratos abstratos

### 6.1. Contrato comum e contratos específicos

`IHandler<T, R>` permanece uma interface:

```typescript
interface IHandler<T, R> {
  handle(prop: T): Promise<R> | R
}

export { IHandler }
```

Os contratos específicos dos 14 handlers são classes abstratas. Os nomes com prefixo `I` foram preservados como convenção local.

```typescript
abstract class IConversationHandler implements IHandler<string, BotReply> {
  abstract handle(text: string): Promise<BotReply>
}

export { IConversationHandler }
```

A implementação estende o contrato. Seu construtor chama `super()`, e seus métodos auxiliares permanecem privados.

O contrato é importado como valor quando participa de `extends` ou de resolução pelo container. Referências exclusivamente de tipagem podem usar `import type`.

### 6.2. Operações existentes

| Grupo     | Handlers                                                                                                                                                                                           |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Consulta  | `ReadJobsHandler`, `QueryJobsHandler`, `ListJobsHandler`, `CountJobsHandler`, `FindJobByExternalIdHandler`, `FindJobByRefHandler`                                                                  |
| Propostas | `PrepareCreateProposalHandler`, `PrepareEditProposalHandler`, `ConfirmProposalHandler`, `ReconcileProposalHandler`, `CancelProposalHandler`, `DismissProposalHandler`, `GetPendingProposalHandler` |
| Conversa  | `ConversationHandler`                                                                                                                                                                              |

Cada handler tem apenas um método público: `handle`. A regra não se aplica a todas as classes do projeto. Agregados, repositories, serviços e componentes de ciclo de vida têm contratos próprios.

### 6.3. Comandos e conversa

`ConversationHandler` recebe `IJobCommands`, declarado junto de `JobCommands`, em sua pasta de comandos. Não existe outro contrato paralelo chamado `DirectJobCommands`.

`JobCommands` traduz verificar, listar, contar e alterar status para consultas e preparação. Não implementa persistência nem uma segunda regra de duplicidade.

A conversa interpreta comandos e encaminha mensagens livres ao agente. `DispatchTools` valida e encaminha as ferramentas permitidas.

## 7. DependencyInjection na camada API

[DependencyInjection](<C:/Projetos/Whatsapp Bot/src/api/configuration/dependency-injection.ts>) recebe a configuração validada e conhece as implementações necessárias para montar a aplicação.

O consumidor resolve a instância pelo contrato abstrato:

```typescript
const conversation = dependencyInjection.getInstance(IConversationHandler)
```

O retorno é inferido como `IConversationHandler`. A forma explícita também funciona:

```typescript
const conversation =
  dependencyInjection.getInstance<IConversationHandler>(IConversationHandler)
```

### 7.1. Por que o contrato é uma classe abstrata

Interfaces e generics do TypeScript são removidos na compilação. Uma classe abstrata, por outro lado, existe em execução e pode identificar um registro.

**Correto:** passar `IConversationHandler`, que é um valor de classe abstrata e também representa o tipo do contrato.

**Incorreto:** esperar que `getInstance<IConversationHandler>()`, sem argumento, descubra a implementação pelo generic apagado.

Também não se expõe `ConversationHandler` como identificador público. O container registra contratos abstratos; uma classe concreta não registrada é recusada, mesmo que tenha sido usada internamente.

Essa recusa é uma regra do registro em execução. Não deve ser confundida com uma garantia de que o sistema de tipos do TypeScript distinguirá, em qualquer situação, construtores abstratos e concretos estruturalmente compatíveis.

### 7.2. Factories privadas

Cada handler tem um método factory privado dedicado dentro do container. Os métodos configuram os colaboradores e chamam os construtores explícitos.

Os handlers não consultam `DependencyInjection` e não recebem um agrupamento genérico de serviços.

**Correto — trecho de factory privada:**

```typescript
private createCountJobsHandler(): ICountJobsHandler {
  return new CountJobsHandler(this.getInstance(IListJobsHandler))
}
```

**Incorreto — container como dependência do caso de uso:**

```typescript
class CountJobsHandler {
  constructor(private readonly _container: DependencyInjection) {}
}
```

Os métodos factory da composição montam objetos técnicos. Não substituem as factories de domínio, responsáveis por criação e reconstituição dos agregados.

### 7.3. Instâncias compartilhadas e falhas

O container cria instâncias sob demanda e as mantém em cache por registro. Dentro do mesmo container, novas resoluções reutilizam a instância.

Relógio, gerador de códigos, gerador de IDs, repositories e serviços são compartilhados. Histórico e ledger usam a mesma instância de `SqliteState`.

Containers diferentes mantêm instâncias diferentes. Não existe um singleton global do processo imposto pelo container.

Resoluções circulares são detectadas antes de uma instância incompleta entrar no cache. Registros ausentes produzem erro; não há tentativa de construir automaticamente uma classe desconhecida.

### 7.4. Liberação dos recursos

`dispose()` fecha somente os recursos SQLite que chegaram a ser adquiridos, em ordem inversa. Uma falha de fechamento não impede a tentativa de fechar os demais.

O encerramento do container é idempotente. Não cria serviços para fechá-los e recusa novas resoluções depois de encerrado.

O container não assume o encerramento da conexão WhatsApp. Essa sequência é coordenada pelo ciclo de vida de `Bot`.

## 8. ProcessMessageService como serviço de aplicação

[ProcessMessageService](<C:/Projetos/Whatsapp Bot/src/application/services/process-message-service.ts>) fica em `application/services` e estende `IMessageProcessor`, localizado na mesma pasta.

Sua responsabilidade é coordenar o processamento das mensagens. Sua API pública contém `enqueue` e `drain`; não está sujeita à regra específica dos handlers de expor apenas `handle`.

O processamento segue esta sequência:

1. Encadear a mensagem na fila.
2. Reservar sua identidade no ledger.
3. Se já existir, reutilizar a resposta registrada ou indicar recuperação.
4. Para uma mensagem nova, executar a conversa e apresentar a resposta.
5. Registrar histórico e conclusão no ledger.
6. Enviar o texto ao destino.

Registrar o resultado antes do envio evita que uma falha de envio leve à repetição automática do caso de uso em uma nova entrega da mesma mensagem.

`drain()` devolve a promessa da fila corrente, permitindo aguardar o processamento durante o encerramento.

O serviço trata falhas de negócio e indisponibilidade sem declarar sucesso que não foi confirmado. Seus colaboradores são recebidos individualmente, com nomes como `_messageHistory`, `_messageLedger`, `_replyPresenter` e `_messageSender`.

## 9. Contratos próximos de suas implementações

Os contratos de integração foram retirados das declarações de `application/ports.ts` e colocados nos agrupamentos responsáveis:

| Contrato            | Localização                                            |
| ------------------- | ------------------------------------------------------ |
| `HistoryStore`      | `infrastructure/persistence/sqlite/history-store.ts`   |
| `MessageLedger`     | `infrastructure/persistence/sqlite/message-ledger.ts`  |
| `ConversationAgent` | `infrastructure/services/openai/conversation-agent.ts` |
| `MessageSender`     | `infrastructure/services/whatsapp/message-sender.ts`   |
| `LinkReader`        | `infrastructure/services/links/link-reader.ts`         |
| `ReplyPresenter`    | `application/adapters/presentation/reply-presenter.ts` |

As definições não fazem I/O. Podem referenciar DTOs da aplicação ou outro contrato necessário à assinatura.

Os consumidores da aplicação importam os contratos de infraestrutura exclusivamente como tipos. As permissões são limitadas aos contratos, símbolos e arquivos consumidores previstos nos testes de arquitetura.

**Correto:**

```typescript
import type { HistoryStore } from '../../../infrastructure/persistence/sqlite/history-store.js'
```

O caminho acima é o usado pelo handler de conversa. O endereço relativo muda conforme a localização do consumidor.

**Incorreto:** usar essa permissão para importar `SqliteState`, `OpenAIAgent` ou o SDK diretamente em um handler.

Essa organização é uma convenção local aprovada. Importações de tipo não carregam implementações em execução, mas continuam sendo dependências de fonte. Portanto, não se deve apresentar essas exceções como aplicação literal e irrestrita da regra de dependência da Clean Architecture.

No estado atual, `ports.ts` declara `ToolExecutor` e mantém reexports de tipos específicos. Ele não centraliza novamente os contratos que já possuem um local proprietário.

## 10. Shared-kernel e conceitos globais

### 10.1. Contratos técnicos

O agrupamento `shared-kernel/contracts` contém:

| Contrato               | Implementação técnica |
| ---------------------- | --------------------- |
| `Clock`                | `SystemClock`         |
| `IdGenerator`          | `UuidIds`             |
| `IRandomCodeGenerator` | `RandomCodeGenerator` |
| `OperationalLogger`    | `ConsoleLogger`       |

Os contratos não pertencem exclusivamente às implementações técnicas. Handlers, serviços e migrações também os consomem.

`RandomCodeGenerator` gera códigos criptográficos de seis caracteres hexadecimais maiúsculos. O gerador de IDs internos permanece distinto do gerador de códigos de confirmação.

### 10.2. Agrupamentos puros e arquivos operacionais

Domínio e aplicação podem importar os agrupamentos puros `contracts`, `constants` e `enums`.

Os demais arquivos preservados em `shared-kernel` têm responsabilidades operacionais: configuração de ambiente, lock de processo, implementações com relógio e criptografia, consulta de grupos e comando de migração.

Esses arquivos fazem I/O ou dependem de mecanismos externos. A permissão para importar contratos ou constantes não permite que um agregado importe configuração de ambiente ou uma implementação técnica de relógio.

No DDD estratégico, Shared Kernel designa uma parte do modelo compartilhada entre contextos com governança conjunta. A denominação local da pasta, que também contém suporte operacional, não estabelece sozinha esse padrão estratégico.

## 11. Assinatura, filtros e constantes separados

### 11.1. jobSignature como mapper

O cálculo fica em [job-signature-mapper.ts](<C:/Projetos/Whatsapp Bot/src/application/mappers/job-signature-mapper.ts>):

```typescript
function jobSignature(job: TrackedJobDto): string {
  return JSON.stringify(JOB_FIELDS.map((key) => job[key]))
}

export { jobSignature }
```

Ele transforma os dados em uma representação de comparação. Não grava o registro nem substitui os IDs dos agregados.

### 11.2. JobFilters no consumidor

`JobFilters` é declarado no arquivo de `QueryJobsHandler`:

```typescript
type JobFilters = Partial<TrackedJobDto>
```

É um tipo local à consulta, sem necessidade de um módulo global de modelos de aplicação.

### 11.3. Constantes e ordem preservadas

`REGIONS`, `STATUSES`, `CONSULTANCY` e `JOB_FIELDS` ficam em `shared-kernel/constants/job-constants.ts`.

As três primeiras derivam das enums de negócio. `JOB_FIELDS` deriva de `JobField`, localizado em `shared-kernel/enums/job-field.ts`. Assim, as constantes não precisam importar a aplicação.

A ordem de `JOB_FIELDS` foi preservada:

```text
id → title → region → company → consultancy → status → link
```

Preservar essa ordem mantém a representação das assinaturas usadas na detecção de alterações e nos cálculos de migração que dependem delas.

Após a distribuição dessas responsabilidades, `application/job-view.ts` deixou de ser necessário. As enums de negócio são importadas diretamente do domínio.

## 12. Bot: ciclo de vida orientado a objetos

[Bot](<C:/Projetos/Whatsapp Bot/src/api/bot.ts>) é o objeto responsável pelo ciclo de vida do executável. Mantém referências ao container, ao processador, ao serviço WhatsApp e à função de liberação do lock.

Sua API pública possui `start()` e `stop()`. A restrição de método público único continua pertencendo aos handlers, não a essa classe.

### 12.1. Inicialização

```text
Bot.start()
  → valida se a instância pode iniciar
  → carrega a configuração
  → adquire o lock de processo
  → cria DependencyInjection
  → executa IReadJobsHandler.handle()
  → resolve IMessageProcessor e IWhatsAppService
  → registra SIGINT e SIGTERM
  → inicia a comunicação WhatsApp
```

A consulta inicial acontece antes da conexão WhatsApp. O processamento e a comunicação chegam prontos pelo container, sem configuração de handlers dentro de `Bot`.

Se a inicialização da comunicação falha, sua interrupção é tentada e a falha de inicialização provoca liberação dos recursos adquiridos e do lock.

### 12.2. Encerramento

```text
Bot.stop()
  → impede repetição da sequência
  → pausa o recebimento
  → aguarda o processamento da fila
  → encerra o WhatsApp
  → remove os listeners pertencentes ao bot
  → fecha a persistência pelo container
  → libera o lock
```

O fechamento após a tentativa de parar o WhatsApp usa `finally`. A função de liberação do lock é retirada do estado antes da chamada para impedir uma segunda liberação.

Erros em `pause()` ou `drain()` ocorrem antes desse `finally`; esse trecho não garante a execução de todo o restante do encerramento se uma dessas etapas falhar. O tratamento de sinais registra a falha operacional e define o código de saída.

Uma mesma instância de `Bot` não inicia duas vezes. Chamadas repetidas de `stop()` não repetem a sequência.

### 12.3. Entrada mínima

[main.ts](<C:/Projetos/Whatsapp Bot/src/api/main.ts>) instancia e inicia o objeto:

```typescript
import { Bot } from './bot.js'

const bot = new Bot()

bot.start().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Falha ao iniciar.')
  process.exitCode = 1
})
```

A responsabilidade de composição fica em `DependencyInjection`; a de ciclo de vida fica em `Bot`; a entrada se limita a iniciar o executável e tratar a rejeição de inicialização.

## 13. Fluxo de execução combinado

```text
main.ts
  → Bot.start()
      → DependencyInjection
          → handlers, repositories e serviços configurados
      → WhatsAppService recebe uma mensagem autorizada
          → callback resolve IMessageProcessor
              → ProcessMessageService.enqueue()
                  → ledger e conversa
                  → consultas ou preparação de proposta
                  → apresentação, histórico e envio
```

O callback resolve o processador de maneira adiada. Isso permite que o processador receba o remetente WhatsApp sem provocar um ciclo durante a construção dos objetos.

Para uma alteração de status, o fluxo de domínio permanece:

```text
JobCommands.setStatus()
  → consulta por identificador externo
  → preparação da edição
  → proposta persistida no SQLite
  → resposta com código

Mensagem posterior: confirmar CÓDIGO
  → ConfirmProposalHandler.handle()
  → validação das precondições
  → Applying persistido antes da escrita
  → oportunidade e candidatura salvas nessa ordem
  → ReconcileProposalHandler.handle()
  → sucesso somente após conferir os estados finais
```

Na alteração exclusiva de status, a oportunidade permanece com os mesmos valores. A atualização remota efetiva modifica somente as células diferentes da candidatura, usando `RAW`.

Falhas ou resultados parciais mantêm a pendência incerta. A reconciliação consulta os resultados sem repetir automaticamente as gravações.

## 14. Convenções consolidadas

| Convenção                              | Aplicação                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------- |
| Nomes que revelam intenção             | `_messageLedger`, `_confirmationCodeGenerator`, `_applicationRepository`              |
| Propriedades privadas com `_`          | Estado de entidades, serviços e componentes de execução                               |
| Construtores explícitos                | Colaboradores recebidos individualmente, sem um recipiente genérico `Dependencies`    |
| Handlers com `handle`                  | Uma operação pública por handler e auxiliares privados                                |
| Classes abstratas como identificadores | Resolução pública sem passar a implementação concreta                                 |
| Factories privadas na API              | Montagem dos handlers fora dos próprios casos de uso                                  |
| DTOs somente de dados                  | Sem regras de domínio, persistência ou envio                                          |
| Mappers próximos da responsabilidade   | Formatos externos dentro do serviço; conversões de aplicação em `application/mappers` |
| Complexidade máxima 7                  | Métodos criados ou refatorados, medidos por CodeMetrics quando disponível             |
| Formatação compartilhada               | Prettier combinado às regras de estilo do projeto                                     |

O limite 7, o prefixo `_`, o nome `handle` e o formato exato das pastas são convenções locais. Clean Code orienta nomes claros, coesão e funções compreensíveis; não impõe esses detalhes numericamente.

DDD orienta a modelagem e seus limites. Não exige que contratos específicos de handlers sejam classes abstratas ou que o container tenha um nome específico.

## 15. Comandos atualizados

| Comando                      | Entrada                                     |
| ---------------------------- | ------------------------------------------- |
| `npm run dev`                | `src/api/main.ts`                           |
| `npm start`                  | `dist/api/main.js`                          |
| `npm run whatsapp:groups`    | `src/shared-kernel/list-whatsapp-groups.ts` |
| `npm run migrate:aggregates` | `src/shared-kernel/migrate-aggregates.ts`   |

Os caminhos do script de implantação também foram ajustados para a entrada compilada da API. Atualizar esses arquivos não executou implantação, conexão real ou migração de dados.

## 16. Validações realizadas e seus limites

As refatorações utilizaram os arquivos de teste existentes, sem adicionar novos arquivos de teste. Foram acrescentados cenários de composição e ciclo de vida ao teste de integração já existente.

| Etapa                                              | Resultado registrado              |
| -------------------------------------------------- | --------------------------------- |
| Composição, handlers e contratos abstratos         | 45 testes direcionados aprovados  |
| Organização inicial de shared-kernel               | 117 testes selecionados aprovados |
| Contratos locais, filtros, constantes e assinatura | 71 testes selecionados aprovados  |
| Classe Bot e arquitetura                           | 12 testes aprovados               |

Essas contagens pertencem a execuções com escopos diferentes e sobrepostos. Não devem ser somadas como uma quantidade única de testes.

Os cenários cobriram resolução pelo contrato abstrato, cache por container, isolamento entre containers, registro ausente, ciclo de resolução, compartilhamento de persistência, confirmação, deduplicação e encerramento idempotente.

Para `Bot`, foram exercitados preflight antes da conexão, ordem de encerramento, remoção de listeners, falha ao iniciar WhatsApp e falha na leitura inicial. Não houve comunicação real com os fornecedores nesses testes.

A complexidade dos métodos refatorados foi mantida no limite 7. Na classe `Bot` e na entrada, a medição registrou máximo 4.

As últimas verificações de tipos continuaram apontando imports ausentes da integração Google legada em arquivos de migração e no teste da API antiga. O build também permaneceu bloqueado por referências legadas. A configuração ESLint ausente impediu as verificações globais de estilo; o estilo dos arquivos envolvidos foi conferido com configuração temporária compatível, sem restaurar permanentemente o arquivo removido.

A última execução completa anterior à classe `Bot` também registrou uma falha conhecida na orientação de confirmação em grupo. Esses bloqueios foram mantidos separados das refatorações, sem restaurar arquivos removidos ou ampliar o trabalho para corrigi-los.

Os resultados acima são registros das execuções durante a implementação. A criação deste documento não reexecutou a suíte nem comprova o funcionamento com credenciais ou serviços reais.

## 17. Relação com DDD e Clean Code

- **DDD tático:** agregados, entidades, objetos de valor, factories e repositories organizam identidade, invariantes e persistência do modelo.
- **Responsabilidade única:** comunicação externa, tradução de dados, caso de uso, processamento de mensagens, composição e ciclo de vida têm componentes distintos.
- **Nomes com intenção:** os nomes dos contratos e colaboradores tornam seu papel visível no ponto de uso.
- **Encapsulamento:** agregados protegem estado; o container esconde a construção concreta; `Bot` mantém o estado do ciclo de vida.
- **Dependências explícitas:** handlers recebem colaboradores pelos construtores e não usam o container como localizador de serviços.
- **Isolamento de mecanismos:** o núcleo não executa SDKs ou SQL; as exceções de dependência de fonte por imports de tipos estão explicitamente documentadas e verificadas.

Leituras de referência:

- Eric Evans, _Domain-Driven Design: Tackling Complexity in the Heart of Software_.
- Robert C. Martin, _Clean Code_.
- Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html).
- Martin Fowler, [DDD Aggregate](https://martinfowler.com/bliki/DDD_Aggregate.html), [Repository](https://martinfowler.com/eaaCatalog/repository.html) e [Data Transfer Object](https://martinfowler.com/eaaCatalog/dataTransferObject.html).

Essas referências fundamentam os princípios. A aplicação concreta descrita aqui deve continuar sendo entendida a partir das convenções e dos limites efetivamente adotados no projeto.
