# Evolução da arquitetura e convenções do projeto

> Referência histórica anterior ao agregado único. O modelo ativo está em
> [Unificação do acompanhamento](<C:/Projetos/Whatsapp Bot/docs/unificacao-acompanhamento.md>).

Este documento registra a progressão do rastreador pessoal de candidaturas desde a organização da camada de infraestrutura até a divisão dos casos de uso em handlers. Consolida as decisões adotadas, explica suas responsabilidades e apresenta exemplos corretos e incorretos para orientar novas implementações.

A base descritiva considera o código existente em 30 de novembro de 2026. As definições de serviços e adaptadores foram atualizadas em 1º de dezembro de 2026, conforme o documento `adapters.md`. Onde a organização definida ainda difere do código, o texto identifica o destino esperado, sem afirmar que a movimentação foi executada. Os exemplos ilustram convenções e, quando parciais, pressupõem os imports e colaboradores indicados pelo contexto. Exemplos incorretos são contraexemplos didáticos, não um inventário de implementações anteriores.

## 1. Progressão da arquitetura

A evolução ocorreu em torno de responsabilidades cada vez mais explícitas:

1. **Organização da infraestrutura:** concentrar comunicação com provedores, tradução de formatos e persistência fora das regras de negócio.
2. **Primitivas de domínio:** estabelecer identidade, igualdade por valor e raízes de agregado.
3. **Modelagem de planilhas:** representar `Spreadsheet` e suas entidades `Sheet` sem depender dos tipos do SDK do Google.
4. **Modelagem do acompanhamento:** separar oportunidades, candidaturas e propostas de alteração conforme suas identidades e ciclos de vida.
5. **Persistência por agregado:** introduzir contratos de repository no domínio e implementações em Sheets e SQLite na infraestrutura.
6. **Confirmação e recuperação:** representar a intenção de alteração antes da escrita externa e reconciliar resultados incertos.
7. **Organização da aplicação:** distinguir dados de transferência, mapeamentos, enums, interpretação da conversa e processamento de mensagens.
8. **Handlers por operação:** oferecer um único método público `handle` para cada caso de uso, com composição explícita e colaboradores nomeados.
9. **Definição dos limites de serviços e adaptadores:** estabelecer serviços especializados para comunicação externa, adaptadores de mapeamento dentro de cada serviço, SQLite na infraestrutura de persistência e apresentação na aplicação. Essa etapa define a organização das próximas refatorações; este documento não executa a reorganização do código.
10. **Composição na API:** introduzir `DependencyInjection` com factories privadas e contratos abstratos como identificadores em execução. A entrada da API consome instâncias prontas, enquanto os handlers preservam seus colaboradores explícitos e desconhecem o container.

O resultado é um núcleo que expressa o acompanhamento de candidaturas e uma infraestrutura que traduz esse núcleo para os serviços utilizados pelo sistema.

## 2. Camadas e direção das dependências

### Contratos técnicos compartilhados

A pasta anteriormente denominada `bootstrap` foi renomeada para `shared-kernel`. Os contratos `IdGenerator`, `Clock`, `IRandomCodeGenerator` e `OperationalLogger` deixaram `application/ports.ts` e ficam em arquivos próprios em `shared-kernel/contracts`. São consumidos por handlers, serviços, migrações e implementações técnicas; não são exclusivos das implementações desse agrupamento.

Os contratos não importam SDKs, aplicação, configuração ou I/O. Domínio e aplicação podem depender deles, mas não dos demais arquivos operacionais de `shared-kernel`, como configuração de ambiente, lock, implementações de relógio/UUID e comandos auxiliares. Os testes de arquitetura verificam essa separação.

No sentido estratégico de DDD, Shared Kernel designa uma parte do modelo compartilhada entre contextos com governança conjunta. A escolha local do nome da pasta não estabelece, por si só, esse relacionamento: o diretório também preserva suporte operacional herdado. As regras dos agregados e o isolamento de mecanismos externos continuam válidos.

### 2.1. Distribuição definida e situação atual

| Local definido                                   | Responsabilidade                                                                        | Exemplos                                                                 |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `src/domain`                                     | Identidades, valores, invariantes, transições e contratos de persistência dos agregados | `JobOpportunity`, `JobApplication`, `ChangeProposal`                     |
| `src/application`                                | Coordenação, portas, DTOs, encaminhamento e adaptação de apresentação                   | Handlers, `DispatchTools`, `ProcessMessageService`, apresentação textual |
| `src/infrastructure/services`                    | Serviços especializados na comunicação com sistemas externos                            | Planilhas, OpenAI, WhatsApp e leitura de links                           |
| `src/infrastructure/services/<servico>/adapters` | Tradução entre formatos externos e representações internas usados pelo serviço          | Mapeamento de respostas do provedor                                      |
| `src/infrastructure/persistence`                 | Mecanismos de persistência, estado SQLite e migrações                                   | `SqliteState`, diário e coordenador de migração                          |
| `src/infrastructure/repositories`                | Implementações dos contratos de persistência das raízes                                 | Repositories de oportunidades, candidaturas e propostas                  |
| `src/api`                                        | Entrada e composição por contratos abstratos                                            | `main.ts`, `configuration/dependency-injection.ts`                       |
| `src/shared-kernel`                              | Configuração e ferramentas de inicialização                                             | Relógio, geradores, lock e comandos auxiliares                           |

OpenAI, WhatsApp, links, SQLite e apresentação foram reorganizados segundo essas responsabilidades. A seção 3.3 registra os agrupamentos de origem e seus destinos; a entrada e a composição agora pertencem à camada API.

### 2.2. Regra de dependência

O domínio não importa aplicação, SDKs, configuração, ambiente ou mecanismos de I/O. A aplicação não importa implementações de repositories nem SDKs. As exceções aprovadas são imports exclusivamente de tipo dos contratos locais `LinkReader`, `HistoryStore`, `MessageLedger`, `ConversationAgent` e `MessageSender`, nas pastas de integração correspondentes. Essas referências não carregam serviços ou SDKs em execução. Os testes de arquitetura limitam os arquivos de contrato, símbolos e consumidores permitidos; a localização dos contratos não autoriza chamadas a implementações externas dentro do núcleo.

```text
Composição → implementações concretas e handlers
Serviços externos, persistência e seus adaptadores → contratos e tipos internos
Adaptadores de apresentação da aplicação → DTOs e contratos da aplicação
Aplicação → domínio
Domínio → regras e tipos do próprio domínio
```

O sentido das chamadas em execução pode atravessar uma interface e chegar ao Google ou SQLite. Isso não significa que o código da aplicação conheça essas implementações.

**Correto — colaborador definido pelo contrato do agregado:**

```typescript
class ReadJobsHandler extends IReadJobsHandler {
  constructor(
    private readonly _opportunityRepository: IJobOpportunityRepository,
    private readonly _applicationRepository: IJobApplicationRepository,
    private readonly _trackingScope: string,
  ) {
    super()
  }

  async handle(): Promise<TrackedJobSnapshotDto> {
    // Compõe o resultado usando os contratos dos repositories.
  }
}
```

O corpo acima foi omitido para destacar a assinatura e a direção das dependências.

**Incorreto — caso de uso condicionado ao mecanismo de armazenamento:**

```typescript
class ChangeApplicationStatusHandler {
  constructor(private readonly _googleClient: GoogleSheetsService) {}

  async handle(status: string): Promise<void> {
    await this._googleClient.update([
      {
        range: 'Candidaturas!C12',
        values: [[status]],
      },
    ])
  }
}
```

Nesse exemplo, a aplicação conhece o fornecedor, a aba, a coluna e a linha física. A troca do armazenamento exige modificar o caso de uso.

A fundamentação é a [regra de dependência da Clean Architecture, descrita por Robert C. Martin](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html): os detalhes externos dependem das políticas internas.

## 3. Serviços de infraestrutura e adaptadores

### 3.1. Responsabilidades separadas

A comunicação com planilhas ficou organizada em três responsabilidades:

- **`SpreadsheetsService`:** ponto de acesso utilizado pela infraestrutura de persistência, encapsulando a escolha do provedor.
- **`GoogleSheetsService`:** comunicação com a API do Google, incluindo requisições de leitura, atualização e inclusão.
- **Adaptadores de formato:** conversão entre respostas do provedor e representações internas.

O [SpreadsheetsService](<C:/Projetos/Whatsapp Bot/src/infrastructure/services/spreadsheets/spreadsheets-service.ts>) constrói internamente o cliente Google. O bootstrap não precisa construir esse cliente e entregá-lo ao serviço.

**Correto — composição sem escolher o cliente Google:**

```typescript
const spreadsheetsService = new SpreadsheetsService()

const opportunityRepository = new SheetsJobOpportunityRepository(
  spreadsheetsService,
  configuration.opportunitiesSheetName,
)
```

**Incorreto para a convenção adotada — propagação da escolha do provedor:**

```typescript
const googleSheetsService = new GoogleSheetsService(spreadsheetId)

const spreadsheetsService = new SpreadsheetsService(googleSheetsService)
```

Esse segundo exemplo exigiria que o chamador conhecesse o provedor concreto. O objetivo local é permitir que a substituição do provedor seja resolvida dentro da infraestrutura de planilhas.

Isso não torna o serviço completamente independente do Google: sua implementação atual conhece esse cliente. O isolamento preservado é o dos seus consumidores. Uma substituição ainda precisa implementar as operações exigidas pelo contrato.

### 3.2. Tradução do formato externo

O adaptador [spreadsheet-from-google.ts](<C:/Projetos/Whatsapp Bot/src/infrastructure/services/spreadsheets/google-sheets/adapters/spreadsheet-from-google.ts>) traduz os dados do SDK para `Spreadsheet` e `Sheet`.

O tipo `sheets_v4.Schema$Spreadsheet` pertence à integração. Não deve aparecer como estado ou argumento de um agregado de negócio.

**Correto:** o adaptador conhece o SDK e constrói uma representação interna.

**Incorreto:** uma entidade de domínio recebe o objeto completo do SDK e percorre `properties`, `gridData` e estruturas do Google para aplicar uma regra de candidatura.

Essa tradução se aproxima do papel de uma camada anticorrupção: impede que o vocabulário do fornecedor determine o modelo interno. Não implica que exista um subsistema completo de Anti-Corruption Layer em todo o projeto.

### 3.3. Serviços de comunicação externa e seus limites

Um serviço de comunicação externa coordena a interação com um fornecedor ou mecanismo externo. Pode organizar chamadas ao SDK, requisições, conexão, tratamento de falhas e instruções específicas da integração. Um adaptador de mapeamento tem uma responsabilidade mais restrita: traduzir os dados recebidos ou enviados para o formato exigido pelo outro lado da fronteira.

**Correto:** um serviço solicita uma resposta ao provedor e usa um adaptador local para convertê-la em DTOs do projeto.

**Incorreto:** classificar como simples mapper uma classe que mantém conexão, envia requisições e coordena a comunicação com uma API.

A organização adotada na refatoração é:

| Origem encontrada           | Destino definido                        | Responsabilidade a preservar ou concentrar                                                |
| --------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------- |
| `src/adapters/openai`       | `src/infrastructure/services/openai`    | Comunicação do `OpenAIAgent`, prompts, instruções e ferramentas específicas da integração |
| `src/adapters/whatsapp`     | `src/infrastructure/services/whatsapp`  | Serviço especializado em comunicação, conexão, recepção e envio pelo WhatsApp             |
| `src/adapters/links`        | `src/infrastructure/services/links`     | Serviço especializado em leitura de páginas e coordenação das estratégias de leitura      |
| `src/adapters/sqlite`       | `src/infrastructure/persistence/sqlite` | Estado e operações SQLite, incluindo histórico e ledger de mensagens                      |
| `src/adapters/presentation` | `src/application/adapters/presentation` | Conversão de respostas da aplicação em texto de apresentação                              |

Os caminhos da coluna de origem identificam a organização anterior, e os destinos descrevem a localização atual. Os repositories de agregados continuam em `infrastructure/repositories`, inclusive o repository SQLite de propostas.

#### OpenAI

`OpenAIAgent` participa de um serviço de integração, pois comunica com a OpenAI e coordena seu protocolo. Prompts, instruções de pesquisa e definições de ferramentas específicas do fornecedor ficam próximos ao serviço. Os mapeamentos de respostas externas para os contratos internos ficam em `adapters/` dentro desse serviço.

Os contratos consumidos pela aplicação não passam a depender dos tipos do SDK. Também não se atribui ao serviço a autoridade para confirmar propostas ou gravar os agregados: as permissões das ferramentas permanecem restritas à consulta e preparação.

#### WhatsApp

A comunicação atualmente distribuída por arquivos da integração deve ser coordenada por um serviço especializado. Conexão, envio e recepção têm uma entrada coesa; detalhes auxiliares podem permanecer próximos quando ajudam a separar responsabilidades.

Concentrar a coordenação não significa colocar todo o código em uma classe ou arquivo. Manter métodos privados e auxiliares coesos, preservando autorização, filtragem de mensagens, identidade dos remetentes e comportamento do ciclo de conexão. O processamento ordenado e a deduplicação continuam em `ProcessMessageService`.

#### Leitura de links

O serviço de leitura coordena obtenção de conteúdo e estratégias de leitura. Funções de extração, conversão e validação técnica podem permanecer em auxiliares locais. A localização de um arquivo deve seguir sua função: mapeamentos pertencem a `adapters/`; nem todo helper precisa ser denominado adaptador.

Preservar proteções SSRF, validação de DNS e redirecionamentos, limites de tamanho e tempo e tratamento de conteúdo não confiável. Concentrar a comunicação não autoriza remover essas proteções nem transformar conteúdo da página em instruções de execução.

#### SQLite

O estado SQLite é um mecanismo de persistência utilizado pela aplicação, e sua implementação pertence a `infrastructure/persistence`. A aplicação depende dos contratos de histórico e ledger, sem executar SQL ou importar o driver.

**Correto:** `ProcessMessageService` recebe `HistoryStore` e `MessageLedger`, implementados por um componente de persistência SQLite.

**Incorreto:** mover `SqliteState` para `application` apenas porque seus dados são usados pelos casos de uso.

#### Apresentação

`TextPresenter` é um adaptador de apresentação: recebe uma resposta interna e produz texto. Sua organização definida é `application/adapters/presentation`, sem comunicação direta com WhatsApp, banco ou outros fornecedores. A interface que implementa fica nessa mesma pasta; seus consumidores importam o contrato local. O detalhe e os exemplos estão na seção 10.5.

O padrão de serviços e adaptadores é uma decisão organizacional deste projeto. Ele aplica responsabilidade única e isolamento de detalhes externos sem exigir classes genéricas, uma interface para cada helper ou um método público único nos serviços. A restrição de único método público `handle` continua específica de handlers.

## 4. Primitivas de DDD

As primitivas ficam em [domain/primitives](<C:/Projetos/Whatsapp Bot/src/domain/primitives>).

### 4.1. Entity: identidade ao longo do tempo

Uma entidade continua sendo a mesma entidade quando seus dados descritivos mudam. A primitiva `Entity` mantém a identidade e implementa igualdade considerando o tipo concreto e o ID.

Consequências:

- Duas oportunidades com títulos iguais não são necessariamente a mesma oportunidade.
- Mudar o status não muda a identidade da candidatura.
- Reordenar uma linha no Sheets não cria outro registro de domínio.

**Correto:** procurar uma candidatura pelo `applicationId` persistido.

**Incorreto:** tratar o número da linha, o título ou a assinatura de conteúdo como identidade permanente.

`Sheet` acrescenta o ID da planilha à comparação, pois o ID de uma aba é interpretado dentro da planilha à qual pertence.

### 4.2. ValueObject: significado e igualdade por valor

Um objeto de valor representa um conceito sem identidade própria. A implementação compara componentes imutáveis e exige o mesmo tipo concreto.

O projeto utiliza, entre outros:

- `Company`: nome e indicador de consultoria.
- `ExternalOpportunityId`: identificador publicado pela empresa.
- `OpportunityLink`: link informado e representação canônica para comparação.

**Correto — dados relacionados no mesmo conceito:**

```typescript
const company = new Company('Empresa Exemplo', Consultancy.No)

const name = company.name

const consultancy = company.consultancy
```

**Incorreto — atribuir identidade e persistência independentes sem necessidade do sistema:**

```typescript
const company = new CompanyEntity(companyId)

await companyRepository.save(company)
```

O rastreador não administra o ciclo de vida de empresas. Nesse contexto, nome e consultoria descrevem um valor da oportunidade. Isso é uma decisão de modelagem do sistema, não uma afirmação de que empresas nunca possam ser entidades em outros domínios.

A distinção entre igualdade por identidade e por valor é discutida por Martin Fowler em [Value Object](https://martinfowler.com/bliki/ValueObject.html).

### 4.3. AggregateRoot: entrada para um limite de consistência

`AggregateRoot` especializa `Entity`. A classe base não implementa automaticamente as regras dos agregados nem oferece uma transação distribuída. Cada raiz concreta precisa proteger suas invariantes.

Um agregado pode conter apenas a raiz. Não é necessário adicionar entidades filhas para justificar sua existência.

Na definição de [DDD Aggregate, de Martin Fowler](https://martinfowler.com/bliki/DDD_Aggregate.html), a raiz protege a integridade do conjunto. No projeto, esse princípio orienta a mutação do estado e a persistência das raízes.

## 5. Organização dos agregados

O domínio passou a ser organizado por conceito, com arquivos relacionados próximos:

```text
domain/
  primitives/
  spreadsheets/
    spreadsheet.ts
    entities/
      sheet.ts
  job-opportunities/
    job-opportunity.ts
    opportunity-equivalence.ts
    opportunity-values.ts
    value-objects/
    factories/
    repositories/
  job-applications/
    job-application.ts
    application-status.ts
    factories/
    repositories/
  change-proposals/
    change-proposal.ts
    proposal-values.ts
    value-objects/
    factories/
    repositories/
```

Subpastas são criadas quando existe conteúdo correspondente. Não é necessário criar factories, repositories ou objetos de valor vazios para todos os agregados.

Esses agrupamentos expressam proximidade e responsabilidade. Uma pasta por agregado não estabelece, sozinha, um Bounded Context separado no sentido estratégico do DDD.

### 5.1. Spreadsheet e Sheet

`Spreadsheet` representa a planilha e contém as abas `Sheet`. A raiz valida, por exemplo, título, existência de abas e unicidade de IDs e títulos das abas.

Operações como `appendRow` e `updateCell` passam pela raiz. As linhas expostas pelas entidades são copiadas e protegidas contra alteração direta.

Esse modelo representa a estrutura tabular de integração. Ele não decide se uma vaga é duplicada, qual status uma candidatura recebe ou quando uma confirmação expira.

**Correto:** `Spreadsheet.updateCell(...)` altera a representação tabular em memória.

**Incorreto:** adicionar `approveJobApplication()` a `Sheet`, misturando armazenamento com acompanhamento de candidaturas.

Modificar esse objeto em memória também não significa que uma chamada remota tenha sido executada. Persistência é uma responsabilidade distinta.

### 5.2. JobOpportunity

A oportunidade tem identidade interna obrigatória e os seguintes dados: identificador externo opcional, título, região, empresa, consultoria e link.

O estado é declarado diretamente em propriedades privadas, como `_title`, `_company` e `_link`. O acesso a `snapshot` produz uma representação do estado para transferência e persistência.

**Correto — estado explícito e comportamento na raiz:**

```typescript
const opportunity = JobOpportunityFactory.rehydrate(savedOpportunity)

opportunity.revise({
  externalId: opportunity.externalId.value,
  title: 'Backend Engineer',
  region: opportunity.region,
  company: opportunity.company.name,
  consultancy: opportunity.company.consultancy,
  link: opportunity.link.value,
})
```

**Incorreto — atualização arbitrária de um objeto de dados interno:**

```typescript
opportunity._snapshot.title = ''
```

Além de violar o encapsulamento, essa abordagem permite contornar validações. A convenção adotada evita usar um `_snapshot` genérico como recipiente do estado da raiz; `snapshot` é uma representação calculada.

A revisão valida todos os novos dados antes de atribuí-los, evitando deixar a oportunidade parcialmente alterada se um campo for inválido.

### 5.3. Identificador externo e link

O identificador externo é texto. Assim, `00042` mantém seus zeros à esquerda e não é confundido com o UUID interno da oportunidade.

**Correto:** `new ExternalOpportunityId('00042')`.

**Incorreto:** `Number('00042')` como conversão para persistência ou identidade.

`OpportunityLink.value` mantém o valor validado informado. `canonical` oferece uma representação de comparação que remove fragmentos e parâmetros de rastreamento reconhecidos, ajusta barras finais e ordena os parâmetros.

Não se deve trocar silenciosamente o link de apresentação pela representação canônica.

Também há uma distinção importante: a igualdade do objeto de valor considera seus componentes, enquanto a política de equivalência usa explicitamente `canonical`. Comparar links canônicos e chamar `equals` não são operações necessariamente equivalentes.

### 5.4. Política de equivalência

A função pura `equivalentOpportunity` considera equivalentes:

1. Oportunidades com o mesmo link canônico; ou
2. Oportunidades com o mesmo identificador externo preenchido e a mesma empresa normalizada.

**Correto:** reutilizar essa política na seleção de candidatos à duplicidade.

**Incorreto:** implementar outra comparação em um comando, removendo parâmetros de URL com uma expressão regular diferente ou comparando somente o título.

A consulta aos registros pertence ao repository ou à coordenação do caso de uso. A comparação de domínio permanece sem I/O.

### 5.5. JobApplication

A candidatura tem identidade própria, `opportunityId` obrigatório e status. A referência à oportunidade é feita pelo ID, sem incorporar uma instância mutável de `JobOpportunity`.

Os status preservados são:

| Enum            | Valor externo   |
| --------------- | --------------- |
| `NotApplicable` | `Não se aplica` |
| `Pending`       | `Pendente`      |
| `Applied`       | `Aplicado`      |
| `Rejected`      | `Negativa`      |
| `Offered`       | `Positiva`      |

Uma nova candidatura começa como `Pendente`. Correções entre os status válidos são permitidas, sem impor uma sequência artificial de transições.

**Correto:**

```typescript
const application = JobApplicationFactory.create(applicationId, opportunityId)

application.changeStatus(ApplicationStatus.Applied)
```

**Incorreto:**

```typescript
opportunity.status = 'Aplicado'
application.opportunity = opportunity
```

O status pertence à candidatura. O rastreador permite uma candidatura por oportunidade; a existência da oportunidade e a unicidade são verificadas na coordenação e na persistência. Isso não oferece uma garantia transacional contra edições externas simultâneas na planilha.

### 5.6. ChangeProposal

Uma proposta representa uma intenção de alteração que precisa de confirmação. Ela possui identidade, código, escopo, expiração, estado e alterações ordenadas.

Os dados propostos e os estados anteriores usam identidades de domínio. Não carregam números de linha ou intervalos A1.

Os estados são `Prepared`, `Applying`, `Uncertain`, `Committed`, `Cancelled`, `Expired` e `Dismissed`. A validade de uma proposta preparada é de 15 minutos.

As transições passam por operações da raiz, como `begin`, `markUncertain`, `commit`, `cancel`, `expire` e `dismiss`.

**Correto:**

```typescript
proposal.begin(code, clock.now())
changeProposalRepository.save(proposal)
```

**Incorreto:**

```typescript
proposal.state = ProposalState.Committed
```

Uma proposta de criação mantém os IDs de oportunidade e candidatura gerados durante a preparação. Confirmação e reconciliação utilizam essas mesmas identidades.

Há uma única proposta pendente global. Uma proposta preparada pode ser substituída. Uma operação em andamento ou incerta bloqueia novos pedidos até sua resolução.

## 6. Factories: criar e reconstituir são operações distintas

As factories ficam no agrupamento do agregado correspondente.

| Operação    | Objetivo                       | Comportamento                                                      |
| ----------- | ------------------------------ | ------------------------------------------------------------------ |
| `create`    | Construir um novo agregado     | Aplicar os valores iniciais previstos pelo domínio                 |
| `rehydrate` | Reconstituir estado persistido | Preservar identidade e valores, validando a representação recebida |

O domínio recebe IDs e horários explicitamente. Não consulta `Date.now()`, não chama UUID por conta própria e não depende da configuração do processo.

**Correto — defaults somente na criação:**

```typescript
const application = JobApplicationFactory.create(applicationId, opportunityId)

const restored = JobApplicationFactory.rehydrate(savedApplication)
```

**Incorreto — mascarar persistência incompleta durante a leitura:**

```typescript
const restored = JobApplicationFactory.rehydrate({
  id: savedApplication.id || aggregateIdGenerator.next(),
  opportunityId: savedApplication.opportunityId,
  status: savedApplication.status || ApplicationStatus.Pending,
})
```

Gerar outro ID ou inventar um status durante a reconstituição esconde corrupção e altera o significado do registro.

No projeto, as verificações de snapshot ajudam a rejeitar dados persistidos cuja reconstituição exigiria alteração silenciosa de valores.

## 7. Repositories por raiz de agregado

Os contratos ficam em `domain/<agregado>/repositories`. As implementações ficam em `infrastructure/repositories`.

| Contrato                    | Implementação                    | Armazenamento       |
| --------------------------- | -------------------------------- | ------------------- |
| `IJobOpportunityRepository` | `SheetsJobOpportunityRepository` | Aba `Oportunidades` |
| `IJobApplicationRepository` | `SheetsJobApplicationRepository` | Aba `Candidaturas`  |
| `IChangeProposalRepository` | `SqliteChangeProposalRepository` | SQLite              |

O repository recebe e devolve agregados. Detalhes como conversão de linha, cabeçalhos e localização física ficam na implementação.

**Correto:**

```typescript
await applicationRepository.save(application)
```

**Incorreto como contrato de domínio:**

```typescript
await applicationRepository.updateCell('Candidaturas!C12', 'Aplicado')
```

Não há repository independente para `Sheet` ou para cada alteração interna da proposta. O repository representa a raiz, e não cada objeto contido nela.

A ideia de uma interface orientada a objetos de domínio, separada do mapeamento do armazenamento, está relacionada ao padrão [Repository, de Martin Fowler](https://martinfowler.com/eaaCatalog/repository.html).

### 7.1. Estrutura no Sheets

```text
Oportunidades
OPPORTUNITY_ID | EXTERNAL_ID | TITLE | REGION | COMPANY | CONSULTANCY | LINK

Candidaturas
APPLICATION_ID | OPPORTUNITY_ID | STATUS
```

As abas são configuráveis. O repository identifica o registro pelo ID interno; a linha é apenas o endereço encontrado para aquela operação de escrita.

Os adaptadores de linha ficam em `infrastructure/repositories/sheets/adapters`. `SheetTable` concentra leitura tabular, validação de cabeçalhos, localização por ID e cálculo das células alteradas.

As atualizações usam `RAW` e enviam apenas diferenças. Se nenhum valor mudou, o cliente Google não envia uma atualização de valores.

**Correto:** reler a tabela, localizar `APPLICATION_ID`, comparar valores e atualizar a célula de status.

**Incorreto:** guardar a linha 12 como identidade da candidatura ou regravar a linha inteira para alterar somente o status.

### 7.2. Persistência das propostas

O repository SQLite de propostas é separado das responsabilidades de histórico da conversa e deduplicação de mensagens.

A estrutura é versionada. A substituição de uma proposta preparada usa uma transação local. Propostas encerradas saem da pendência, sem introduzir um histórico adicional de propostas nesta entrega.

Uma transação SQLite não abrange as escritas remotas no Sheets. A recuperação depende da intenção persistida e da consulta posterior aos resultados.

## 8. Aplicação: coordenação, DTOs, mappers e enums

### 8.1. O modelo de negócio pertence ao domínio

A aplicação não declara outro modelo de oportunidade ou candidatura com regras concorrentes. Ela coordena agregados e define os dados necessários aos seus contratos de entrada e saída.

A composição de oportunidade e candidatura para apresentação usa DTOs. Isso não cria uma nova raiz de agregado.

### 8.2. DTOs

Os DTOs ficam em [application/dtos](<C:/Projetos/Whatsapp Bot/src/application/dtos>). Exemplos: `TrackedJobDto`, `TrackedJobRecordDto`, `TrackedJobSnapshotDto`, `ProposalDto` e `JobQueryResultDto`.

Os DTOs de registros são classes com propriedades públicas somente de leitura, sem comportamento de domínio. Contratos de resposta como `BotReply` e `ToolResult` usam uniões discriminadas para representar suas variantes.

**Correto — dados de transferência:**

```typescript
class TrackedJobDto {
  constructor(
    public readonly id: string,
    public readonly title: string,
    public readonly region: JobRegion,
    public readonly company: string,
    public readonly consultancy: Consultancy,
    public readonly link: string,
    public readonly status: ApplicationStatus,
  ) {}
}

export { TrackedJobDto }
```

**Incorreto — DTO responsável por persistência e regras de alteração:**

```typescript
class ApplicationDto {
  async apply(): Promise<void> {
    await googleClient.updateStatus(this.id, 'Aplicado')
  }
}
```

`TrackedJobDto.id` continua representando o identificador externo publicado pela empresa. `TrackedJobRecordDto` também transporta os IDs internos de oportunidade e candidatura, além da referência de conteúdo usada na seleção.

O padrão [Data Transfer Object](https://martinfowler.com/eaaCatalog/dataTransferObject.html) fundamenta a separação entre estruturas de transporte e objetos com comportamento. O projeto também utiliza DTOs entre componentes no mesmo processo; seu uso não exige uma chamada de rede em cada passagem.

### 8.3. Mappers

Conversões dos dados dos casos de uso ficam em `application/mappers`:

- `toTrackedJobDto`: reúne snapshots de oportunidade e candidatura para apresentação.
- `toProposalDto`: produz a representação da proposta exposta à conversa.
- `toProposedChanges`: converte os dados recebidos em estados de domínio validados pelas factories.
- `notice`: monta uma resposta de aviso.

O mapper não deve escolher uma linha de planilha, enviar mensagens ou executar SQL. Ao construir valores de domínio, deve reutilizar suas validações em vez de inventar regras paralelas.

Essa pasta não concentra todos os mapeamentos do sistema: formatos de provedores externos são traduzidos em `adapters/` dentro do serviço de infraestrutura responsável. A apresentação textual é um adaptador da aplicação, descrito na seção 10.5.

### 8.4. Enums

Enums da aplicação ficam em arquivos próprios em `application/enums`: `ConversationCommand`, `ReplyKind`, `ToolName`, `ToolResultKind`, `MessageState`, `TurnRole` e `LinkReadMethod`. `JobField` fica em `shared-kernel/enums/job-field.ts`, pois também define as constantes globais dos campos.

Enums de domínio permanecem no domínio: `ApplicationStatus`, `Consultancy`, `JobRegion`, `ProposalKind`, `ProposalState` e `ChangeTarget`.

**Correto:**

```typescript
application.changeStatus(ApplicationStatus.Applied)
```

**Incorreto — literal de negócio espalhado por vários componentes:**

```typescript
application.changeStatus('Aplicado')
```

Prefere-se enum para conjuntos nomeados de valores permitidos. Isso não exige transformar qualquer string isolada em enum ou modificar os tipos de bibliotecas externas.

### 8.5. Contratos próximos das implementações

Os contratos abaixo são declarados junto dos componentes de integração que os implementam, sem declarações duplicadas ou reexports em `application/ports.ts`:

| Contrato            | Localização                                            | Consumidores na aplicação                      |
| ------------------- | ------------------------------------------------------ | ---------------------------------------------- |
| `HistoryStore`      | `infrastructure/persistence/sqlite/history-store.ts`   | `ConversationHandler`, `ProcessMessageService` |
| `MessageLedger`     | `infrastructure/persistence/sqlite/message-ledger.ts`  | `ProcessMessageService`                        |
| `ConversationAgent` | `infrastructure/services/openai/conversation-agent.ts` | `ConversationHandler`                          |
| `MessageSender`     | `infrastructure/services/whatsapp/message-sender.ts`   | `ProcessMessageService`                        |
| `LinkReader`        | `infrastructure/services/links/link-reader.ts`         | `DispatchTools`                                |

Os consumidores usam `import type`. As definições dos contratos não fazem I/O e podem referenciar DTOs da aplicação. A declaração de `ConversationAgent` também referencia o contrato `ToolExecutor` da aplicação. A implementação concreta permanece escolhida pela configuração de injeção na API.

### 8.6. Assinatura, filtros e constantes globais

`jobSignature` é um mapper em `application/mappers/job-signature-mapper.ts`. Converte os valores de um `TrackedJobDto`, na ordem de `JOB_FIELDS`, em uma string JSON. A assinatura continua sendo referência de conteúdo para detecção de alterações, não identidade de persistência.

`JobFilters` é um tipo local de `QueryJobsHandler`, declarado no próprio arquivo como `Partial<TrackedJobDto>`. Não é um modelo global nem um contrato compartilhado por outros componentes.

`REGIONS`, `STATUSES`, `CONSULTANCY` e `JOB_FIELDS` ficam em `shared-kernel/constants/job-constants.ts`. Seus valores e sua ordem são preservados: as três primeiras constantes derivam das enums de negócio, e `JOB_FIELDS` deriva de `JobField`, em `shared-kernel/enums`. Esses agrupamentos são puros, sem dependência da aplicação ou de I/O.

O arquivo `application/job-view.ts` foi removido após a distribuição dessas responsabilidades. Consumidores importam as enums de negócio diretamente do domínio, constantes do shared-kernel e o cálculo de assinatura do mapper.

**Correto:** o handler importa `JOB_FIELDS` do shared-kernel e `jobSignature` do mapper, quando precisar dessas duas operações.

**Incorreto:** recriar um módulo que concentre filtros locais, assinatura, constantes globais e reexports de enums de diferentes agregados.

## 9. Handlers: um caso de uso e um método público

O contrato comum fica em [ihandler.ts](<C:/Projetos/Whatsapp Bot/src/application/handlers/ihandler.ts>):

```typescript
interface IHandler<T, R> {
  handle(prop: T): Promise<R> | R
}

export { IHandler }
```

Cada handler tem um contrato específico em classe abstrata e apenas um método público: `handle`. A classe abstrata implementa `IHandler<T, R>`, que permanece interface. Os nomes dos contratos e arquivos são preservados com prefixo `I`; métodos auxiliares pertencentes à mesma responsabilidade ficam privados na implementação.

```text
handlers/
  confirm-proposal/
    confirm-proposal-handler.ts
    iconfirm-proposal-handler.ts
```

**Correto:**

```typescript
abstract class IConfirmProposalHandler implements IHandler<string, BotReply> {
  abstract handle(code: string): Promise<BotReply>
}

export { IConfirmProposalHandler }
```

**Incorreto para a convenção local:**

```typescript
class ProposalHandler {
  prepare() {}
  confirm() {}
  reconcile() {}
  cancel() {}
}
```

A implementação concreta estende o contrato abstrato e chama `super()` no construtor. O contrato é importado como valor quando participa de `extends` ou de resolução pelo container; referências exclusivamente de tipagem podem continuar usando `import type`. Os contratos não conhecem factories nem implementações concretas.

O nome `handle`, a classe abstrata como identificador de injeção e a exigência de um único método público são convenções do projeto. DDD e Clean Code não obrigam essas escolhas. A relação com esses princípios está na delimitação de casos de uso e na responsabilidade única.

### 9.1. Operações de propostas

| Handler                        | Responsabilidade                                                             |
| ------------------------------ | ---------------------------------------------------------------------------- |
| `PrepareCreateProposalHandler` | Preparar cadastro, gerar identidades e verificar duplicidades                |
| `PrepareEditProposalHandler`   | Preparar edição, preservar identidades e registrar estados anteriores        |
| `ConfirmProposalHandler`       | Validar confirmação, persistir intenção e coordenar escritas                 |
| `ReconcileProposalHandler`     | Consultar o resultado das operações sem repetir gravações                    |
| `CancelProposalHandler`        | Cancelar proposta preparada ou encaminhar a verificação da pendência incerta |
| `DismissProposalHandler`       | Encerrar explicitamente uma pendência incerta com o código atual             |
| `GetPendingProposalHandler`    | Expor a pendência apropriada à conversa                                      |

Uma proposta preparada expirada não é oferecida ao agente. Operações em andamento ou incertas permanecem disponíveis para reconciliação mesmo depois do prazo original da preparação.

### 9.2. Operações de consultas

| Handler                      | Responsabilidade                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------- |
| `ReadJobsHandler`            | Combinar oportunidade e candidatura em registros de apresentação                   |
| `QueryJobsHandler`           | Aplicar filtros e limitar a resposta do agente a 40 registros                      |
| `ListJobsHandler`            | Listar todos os registros, com filtro opcional de status                           |
| `CountJobsHandler`           | Contar os resultados da listagem                                                   |
| `FindJobByExternalIdHandler` | Selecionar por ID externo e rejeitar ausência ou ambiguidade                       |
| `FindJobByRefHandler`        | Selecionar pela referência de conteúdo e rejeitar seleção desatualizada ou ambígua |

A listagem e a contagem dos comandos não ficam limitadas aos 40 resultados da ferramenta do agente.

Essa separação distingue leitura e alteração sem pressupor a implantação de Event Sourcing, barramento de mensagens ou uma infraestrutura completa de CQRS.

## 10. Conversa, ferramentas e processamento de mensagens

### 10.1. JobCommands

`JobCommands` traduz comandos em consultas e preparação de alterações. Ele não implementa persistência, filtros ou equivalência de oportunidades.

Por exemplo, `setStatus` encontra o registro pelo identificador externo e encaminha os mesmos dados com o novo status ao handler de preparação de edição.

### 10.2. ConversationHandler

Interpreta os comandos, encaminha para os colaboradores e consulta o agente quando a mensagem não é um comando direto.

Os comandos utilizam uma tabela de encaminhamento e métodos privados. O acesso à tabela verifica propriedades próprias, evitando interpretar nomes herdados, como `constructor`, como comandos válidos.

A conversa valida a sintaxe dos códigos e encaminha a confirmação ao handler correspondente. A validade efetiva da proposta continua sendo protegida pelo agregado e pela coordenação do caso de uso.

### 10.3. DispatchTools

Valida argumentos e encaminha as ferramentas permitidas: consultar vagas, ler links, preparar cadastro e preparar edição.

O agente pode consultar e preparar uma proposta. Ele não possui uma ferramenta para confirmar a proposta ou escrever diretamente na planilha.

### 10.4. ProcessMessageService

Ordena o processamento das mensagens e coordena:

1. Reserva da identidade da mensagem no ledger.
2. Verificação de duplicidade.
3. Execução da conversa e apresentação da resposta.
4. Registro no histórico e conclusão no ledger.
5. Envio da resposta.

Uma mensagem repetida não executa novamente o caso de uso. Quando possível, a resposta registrada é reutilizada. Uma reserva interrompida resulta em orientação de recuperação, não em repetição automática da operação.

Autorização de remetentes e regras de aceitação de mensagens continuam no fluxo de entrada do WhatsApp. Elas complementam a confirmação e não são substituídas por ela.

### 10.5. Adaptador de apresentação e contrato próximo

`TextPresenter` e sua interface `ReplyPresenter` ficam em `application/adapters/presentation`. O contrato é declarado junto da implementação, e os consumidores o importam de sua pasta proprietária, sem declaração em `application/ports.ts`.

**Correto — estrutura definida para a apresentação:**

```text
application/adapters/presentation/
  text-presenter.ts
  reply-presenter.ts
  job-value.ts
```

```typescript
interface ReplyPresenter {
  present(reply: BotReply): string
}

export type { ReplyPresenter }
```

O exemplo pressupõe o import de `BotReply` no início do módulo. `TextPresenter` importa `ReplyPresenter` do arquivo vizinho e implementa o contrato; `ProcessMessageService` importa esse mesmo contrato da pasta de apresentação.

**Incorreto para essa organização:** mover a implementação para a aplicação, mas continuar declarando `ReplyPresenter` no arquivo distante `application/ports.ts`, ou permitir que o presenter envie a mensagem diretamente pelo SDK do WhatsApp.

A apresentação transforma dados; o remetente envia; `ProcessMessageService` coordena as duas operações. `ConversationAgent`, `MessageSender`, `HistoryStore` e `MessageLedger` são declarados nas pastas dos seus serviços ou da persistência, conforme a seção 8.5, e importados exclusivamente como tipos pela aplicação. A apresentação continua na própria aplicação, com seu contrato local.

## 11. Fluxo completo: mudar o status até chegar ao Sheets

### 11.1. Preparação

```text
JobCommands.setStatus(externalId, status)
  → FindJobByExternalIdHandler.handle(externalId)
      → ReadJobsHandler.handle()
          → repositories de oportunidades e candidaturas
  → PrepareEditProposalHandler.handle({ ref, job })
      → FindJobByRefHandler.handle(ref)
      → conversão e validação dos estados propostos
      → verificação de alteração e duplicidade
      → ChangeProposalFactory.create(...)
      → SqliteChangeProposalRepository.save(proposal)
  → resposta com proposta e código
```

Essa etapa grava a proposta no SQLite. Não modifica as oportunidades ou candidaturas no Sheets.

### 11.2. Confirmação e escrita

```text
ConversationHandler.handle("confirmar CÓDIGO")
  → ConfirmProposalHandler.handle(code)
      → consulta a proposta pendente
      → valida código, expiração, escopo e precondições
      → proposal.begin(code, now)
      → salva Applying no SQLite
      → SheetsJobOpportunityRepository.save(opportunity)
      → SheetsJobApplicationRepository.save(application)
          → applicationToRow(application)
          → SheetTable.save(application.id, cells)
              → localiza a linha pelo ID interno
              → calcula somente as células alteradas
              → SpreadsheetsService.update(changes)
                  → GoogleSheetsService.update(changes)
                      → spreadsheets.values.batchUpdate com RAW
      → ReconcileProposalHandler.handle()
          → consulta os dois agregados
          → confirma somente se os estados finais conferirem
```

O fluxo de confirmação salva os dois agregados em ordem: oportunidade e candidatura. Na edição exclusiva do status, os valores da oportunidade são iguais aos persistidos e não produzem uma atualização remota de valores. A alteração efetiva ocorre na célula `STATUS` da candidatura.

### 11.3. Gravações incertas

**Correto — intenção durável antes da chamada externa:**

```typescript
proposal.begin(code, clock.now())
changeProposalRepository.save(proposal)

await opportunityRepository.save(opportunity)
await applicationRepository.save(application)
```

**Incorreto — janela em que houve escrita externa sem intenção registrada:**

```typescript
await opportunityRepository.save(opportunity)
await applicationRepository.save(application)

proposal.begin(code, clock.now())
changeProposalRepository.save(proposal)
```

Se uma operação falha ou tem resultado parcial, a proposta pode permanecer `Uncertain`. A reconciliação consulta oportunidade e candidatura pelos IDs registrados. Ela não repete as escritas.

Se somente a oportunidade foi criada, ainda não existe sucesso completo. Um timeout, por outro lado, pode ocorrer depois de uma escrita bem-sucedida; uma leitura posterior pode verificar o resultado e concluir a operação.

`Dismissed` libera a pendência explicitamente, mas não desfaz gravações nem afirma que a operação anterior falhou. Também não equivale a confirmar sucesso.

## 12. Composição e nomes de colaboradores

As instâncias e seus vínculos ficam em [DependencyInjection](<C:/Projetos/Whatsapp Bot/src/api/configuration/dependency-injection.ts>). A entrada [api/main.ts](<C:/Projetos/Whatsapp Bot/src/api/main.ts>) configura o ciclo de vida e consome instâncias prontas por contratos abstratos. Somente a configuração de injeção conhece as implementações concretas usadas para montar o grafo.

**Correto — resolução pública pelo contrato:**

```typescript
const conversation = dependencyInjection.getInstance(IConversationHandler)
```

O retorno é inferido como `IConversationHandler`. A forma explícita `getInstance<IConversationHandler>(IConversationHandler)` também é aceita. A classe abstrata existe em execução, ao contrário de uma interface puramente tipada, apagada na compilação.

**Incorreto — expor a implementação no identificador público:**

```typescript
const conversation = dependencyInjection.getInstance(ConversationHandler)
```

A classe concreta não é um registro público do container, mesmo quando já foi criada internamente. O container recusa contratos não registrados e ciclos e não tenta instanciar automaticamente classes recebidas como argumento.

Cada um dos 14 handlers possui um método factory privado dedicado dentro de `DependencyInjection`. Esses métodos montam colaboradores explicitamente pelos construtores. Os handlers não recebem nem consultam o container e continuam com apenas `handle` como método público.

As instâncias são criadas sob demanda e reutilizadas por container. Histórico e ledger usam a mesma instância de `SqliteState`; repositories, serviços, relógio, `RandomCodeGenerator` e gerador de IDs também são compartilhados. Containers distintos têm instâncias distintas. O contrato de geração de códigos chama-se `IRandomCodeGenerator` e fica em `shared-kernel/contracts/irandom-code-generator.ts`, junto dos demais contratos técnicos compartilhados.

`IWhatsAppService` expõe `start`, `pause`, `stop` e `send`; `IMessageProcessor` expõe `enqueue` e `drain`. Ambos são contratos abstratos que permitem à entrada operar sem importar as implementações de comunicação ou processamento. O callback do WhatsApp resolve o processador de forma adiada para evitar ciclo durante a construção.

O container não executa conexão com o WhatsApp ao resolver o serviço. A entrada verifica os registros antes da conexão. No encerramento, pausa recebimento, aguarda processamento, para WhatsApp, chama `dispose()` e libera o lock.

`dispose()` fecha somente os recursos SQLite já adquiridos, na ordem inversa, e é idempotente. Uma falha de fechamento não impede a tentativa de fechar os demais recursos. Depois do encerramento, novas resoluções são recusadas. Falhas de inicialização também liberam os recursos adquiridos. Não existem decorators, reflexão, biblioteca de DI ou método público de registro.

Os construtores usam nomes como `_changeProposalRepository`, `_confirmationCodeGenerator`, `_messageHistory` e `_messageSender`.

**Correto:** `constructor(private readonly _messageHistory: HistoryStore)`.

**Incorreto:** `constructor(private readonly _dependencies: Dependencies)`.

Um objeto de parâmetros pode fazer sentido quando representa um conceito coeso. A convenção rejeita recipientes genéricos que apenas escondem um conjunto heterogêneo de serviços.

A injeção explícita pode produzir construtores com vários parâmetros. A resposta adotada não é esconder esses parâmetros em um objeto: é verificar se cada colaborador pertence à responsabilidade da classe e reduzir a responsabilidade quando necessário.

A configuração de injeção instancia as integrações de OpenAI, WhatsApp e links a partir de `infrastructure/services`, o estado SQLite a partir de `infrastructure/persistence` e o presenter a partir da aplicação. A escolha do provedor de planilhas continua encapsulada em `SpreadsheetsService`.

## 13. Migração pertence à infraestrutura de persistência

O mecanismo de conversão do armazenamento fica em [infrastructure/persistence/migrations](<C:/Projetos/Whatsapp Bot/src/infrastructure/persistence/migrations>).

Nesse agrupamento ficam o coordenador, o plano de conversão, a leitura legada, a validação dos destinos e o diário SQLite. O comando de bootstrap seleciona o modo e comunica o resultado.

O fluxo usa diretamente as factories de domínio, sem depender dos handlers de propostas do funcionamento normal do bot.

As garantias preservadas são:

- Simulação antes da execução explícita.
- Validação integral da origem e interrupção diante de dados inválidos ou duplicidades.
- IDs registrados no manifesto antes da primeira escrita externa, inclusive criação de abas.
- Manifesto versionado, atualmente na versão 1.
- Retomada com os mesmos IDs após interrupção e conferência dos resultados existentes.
- Proteção contra destinos incompatíveis e ausência de mesclagem automática.
- Exigência de ausência de proposta pendente.
- Preservação da aba antiga como histórico, sem sincronização bidirecional.

```bash
npm run migrate:aggregates
npm run migrate:aggregates -- --execute
```

O primeiro comando simula; o segundo autoriza a execução do mecanismo. A existência desses comandos não significa que uma migração real tenha sido realizada nesta sequência de trabalho. Não foi executada migração em dados reais.

Registros legados podem carregar número de linha para leitura da origem. Os registros atuais da aplicação têm IDs internos obrigatórios e não precisam de linha sintética.

## 14. Convenções de Clean Code adotadas

### 14.1. Nomes que revelam intenção

O nome indica o papel do objeto ou da operação, não apenas sua categoria genérica.

| Preferir                     | Evitar quando ambíguo | Motivo                                         |
| ---------------------------- | --------------------- | ---------------------------------------------- |
| `_messageHistory`            | `_state`              | Expõe a responsabilidade de histórico          |
| `_applicationRepository`     | `_data`               | Indica o agregado persistido                   |
| `_confirmProposalHandler`    | `_jobs`               | Indica que o colaborador confirma uma proposta |
| `_confirmationCodeGenerator` | `_generator`          | Distingue código de confirmação de ID interno  |
| `findByOpportunityId`        | `find`                | Expõe o critério da busca                      |

Nomes curtos continuam válidos quando o contexto é inequívoco. O objetivo é reduzir a interpretação necessária para entender o código.

### 14.2. Propriedades privadas com `_`

```typescript
class JobApplication extends AggregateRoot {
  private readonly _opportunityId: string

  private _status: ApplicationStatus
}
```

Esse é um trecho parcial da declaração da classe. O prefixo é uma convenção local, não uma exigência do TypeScript, de DDD ou de Clean Code. Propriedades públicas de DTOs não recebem esse prefixo.

### 14.3. Responsabilidade única e nível de abstração

Um handler coordena uma operação. O agregado protege invariantes. O repository traduz persistência. O serviço do provedor realiza comunicação externa.

**Correto:** `ConfirmProposalHandler` expressa validação, início da operação, persistência da intenção, aplicação e reconciliação.

**Incorreto:** esse mesmo handler interpretar os detalhes de um objeto `gridData`, calcular letras de colunas, montar requisições HTTP e formatar a resposta do WhatsApp.

Extrair um método privado é apropriado quando o detalhe ainda pertence à mesma responsabilidade. Criar uma classe para cada linha de código não é um objetivo.

### 14.4. Complexidade máxima 7

Os métodos criados ou refatorados devem respeitar o limite 7 medido pela extensão CodeMetrics. O número é uma restrição local de legibilidade; não é uma regra numérica do DDD ou de Clean Code.

As estratégias adotadas são early returns, métodos privados com nomes claros e tabelas de encaminhamento.

**Correto — falhas evidentes e fluxo principal linear:**

```typescript
if (!proposal) {
  return notice('Não há alteração pendente.')
}

if (!proposal.matchesCode(code)) {
  return notice('Código diferente da proposta atual.')
}

return this.confirmOrReconcile(proposal, code)
```

**Incorreto — aninhamento que dificulta localizar os caminhos de erro:**

```typescript
if (proposal) {
  if (proposal.matchesCode(code)) {
    if (!proposal.isExpired(now)) {
      // Validações e gravações continuam aninhadas.
    }
  }
}
```

Reduzir a métrica não autoriza fragmentar regras coerentes em vários lugares nem remover validações.

### 14.5. Formatação

As convenções locais incluem:

- Dois espaços de indentação, aspas simples e ausência de ponto e vírgula como terminador.
- `const` como padrão; `let` apenas quando existe reatribuição; não usar `var`.
- Chaves obrigatórias e blocos expandidos, inclusive em condições de uma instrução.
- Separação vertical após declarações e blocos quando há outra instrução no mesmo nível.
- Uma propriedade por linha em objetos e interfaces com múltiplas propriedades.
- Um argumento por linha em chamadas com mais de dois argumentos.
- Imports no início do módulo e exports no final.
- Arquivos TypeScript em `kebab-case`, com nomes descritivos.

**Correto:**

```typescript
const application = await applicationRepository.findById(applicationId)

if (!application) {
  return
}

await recordResult(messageId, application.id, ApplicationStatus.Pending)
```

O exemplo também ilustra uma guarda válida: a busca por identidade pode não encontrar uma candidatura.

**Incorreto:**

```typescript
var application = createApplication()
if (!application) return
await recordResult(messageId, application.id, 'Pendente')
```

A rotina compartilhada combina Prettier e regras de ESLint. Prettier sozinho não representa todas as convenções de espaçamento e estrutura.

### 14.6. Comentários e repetição de regras

Comentários devem explicar uma restrição ou uma decisão que não fica clara no código. Por exemplo, registrar por que uma falha de leitura não pode apagar a intenção durável de escrita.

**Correto:** preservar o comentário que explica a proteção da intenção durante reconciliação.

**Incorreto:** comentar `// salva a candidatura` imediatamente antes de `applicationRepository.save(application)` sem acrescentar informação.

Reutilizam-se objetos de valor, factories, políticas de equivalência e mappers para evitar regras divergentes. A extração deve preservar coesão; uma pasta genérica de utilitários não deve se tornar o destino automático de qualquer método privado.

## 15. Validações e limites comprovados

Foram utilizados verificações de tipos, build, testes existentes e validações simuladas. A etapa de handlers adaptou os arquivos de teste já existentes sem criar novos arquivos de teste.

Os cenários exercitados ao longo da implementação abrangem criação e reconstituição, duplicidades, seleção ambígua, expiração, confirmação incorreta, substituição de proposta preparada, identidade estável, falha parcial, reconciliação, consultas, comandos, ferramentas, deduplicação e ordenação de mensagens.

Na última execução completa realizada antes deste documento:

- Typecheck e build passaram.
- Os métodos verificados na refatoração respeitaram complexidade máxima 7.
- A suíte apresentou 184 testes aprovados e três falhas já conhecidas.
- Duas falhas estavam relacionadas à ausência de `eslint.config.*`; a terceira, à orientação de confirmação em mensagens de grupo.
- O lint e a checagem global de formatação continuaram bloqueados pela configuração ESLint ausente.
- O estilo dos arquivos envolvidos foi conferido com uma configuração temporária recuperada da versão anterior à remoção, sem restaurá-la permanentemente no projeto.

Uma execução posterior dos testes de conversa, integração e arquitetura aprovou os 27 testes selecionados, e a verificação de tipos também passou.

Esses resultados descrevem as verificações feitas durante o trabalho, não uma garantia permanente sobre alterações posteriores. Integração simulada não comprova acesso real aos serviços, e os testes não enviaram mensagens nem alteraram planilhas reais.

## 16. Referências e relação com as decisões

| Referência                                                                                                               | Conceitos aplicados                                                                           |
| ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Eric Evans, _Domain-Driven Design: Tackling Complexity in the Heart of Software_                                         | Entidades, objetos de valor, agregados, factories, repositories e linguagem do domínio        |
| Robert C. Martin, _Clean Code_                                                                                           | Nomes com intenção, funções focadas, responsabilidade única, legibilidade e comentários úteis |
| Robert C. Martin, [The Clean Architecture](https://blog.cleancoder.com/uncle-bob/2012/08/13/the-clean-architecture.html) | Direção das dependências e independência de mecanismos externos                               |
| Martin Fowler, [DDD Aggregate](https://martinfowler.com/bliki/DDD_Aggregate.html)                                        | Raiz como entrada para o limite do agregado                                                   |
| Martin Fowler, [Value Object](https://martinfowler.com/bliki/ValueObject.html)                                           | Distinção entre identidade e igualdade por valor                                              |
| Martin Fowler, [Repository](https://martinfowler.com/eaaCatalog/repository.html)                                         | Abstração de persistência orientada ao domínio                                                |
| Martin Fowler, [Data Transfer Object](https://martinfowler.com/eaaCatalog/dataTransferObject.html)                       | Estruturas de transporte separadas dos objetos de comportamento                               |

Os princípios dessas referências orientam as decisões. Organização exata de pastas, prefixo `_`, enums em arquivos próprios, limite de complexidade 7 e contrato `handle` são convenções escolhidas para este projeto.
