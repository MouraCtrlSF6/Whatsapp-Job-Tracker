# 💬 Bot de candidaturas no WhatsApp

Assistente pessoal em **Node.js e TypeScript** para cadastrar, consultar e atualizar candidaturas por conversa, usando o **Google Sheets** como registro central.

## 🎯 Por que existe e como funciona

O projeto reduz o trabalho de preencher planilhas e acompanhar processos seletivos. Você envia um link ou uma mensagem; o bot interpreta os dados, apresenta uma proposta e só grava após receber **`confirmar CÓDIGO`**, válido por 15 minutos.

Consultas e mudanças de status também possuem comandos diretos. O modelo pode consultar e preparar propostas; a aplicação controla confirmação e escrita. Não há candidatura automática, exclusão de registros ou processamento de áudio e anexos.

## 🧰 Tecnologias e organização

| Tecnologia                        | Uso                                            |
| --------------------------------- | ---------------------------------------------- |
| Node.js >=22.16, TypeScript e tsx | Execução, tipos, build e desenvolvimento       |
| Baileys                           | WhatsApp e vinculação por QR code              |
| OpenAI Responses API              | Conversa, ferramentas e busca web opcional     |
| Google Sheets API                 | Candidaturas completas                         |
| Memcached                         | Rascunhos e propostas por conversa             |
| SQLite nativo                     | Histórico, deduplicação e limpeza de mensagens |
| Cheerio, ipaddr.js, Zod e dotenv  | HTML, proteções de rede e configuração         |
| Vitest e Prettier                 | Testes e verificações de código                |

`src/domain/` contém agregados e regras; `src/application/`, handlers, DTOs e apresentação; `src/infrastructure/`, integrações e persistência. A entrada em `src/api/main.ts` inicia a classe `Bot`, em `src/api/bot.ts`, responsável pelo ciclo de vida; `src/api/configuration/dependency-injection.ts` monta as instâncias por factories privadas e contratos abstratos. Contratos técnicos compartilhados ficam em `src/shared-kernel/contracts/`; configuração, implementações técnicas e comandos auxiliares permanecem nos demais arquivos de `src/shared-kernel/`. A aplicação importa somente os contratos desse agrupamento. Testes ficam em `tests/` e ferramentas em `tooling/`. Veja [AGENTS.md](AGENTS.md) para contribuir.

## 🚀 Configuração inicial

Após verificar um cadastro ou uma edição na planilha e enviar a confirmação final,
o bot tenta apagar para todos suas respostas intermediárias daquela proposta,
incluindo perguntas de coleta de dados. Mensagens enviadas manualmente pelo usuário
são preservadas, mesmo quando ele usa o mesmo número do bot: a limpeza usa somente
os IDs retornados nos envios da aplicação e registrados no SQLite. Consultas
independentes ficam fora da limpeza. Edições e mudanças de status também são
acompanhadas. O histórico interno do agente é mantido. A exclusão depende das regras do WhatsApp e pode
deixar avisos de mensagem apagada; falhas não desfazem a alteração nem geram
tentativas automáticas. Mensagens sem chaves registradas não são recuperadas para limpeza. O SQLite mantém um fluxo global de limpeza nesta etapa. O vínculo das respostas a cada proposta é parte da [tarefa 2A.4](docs/planos/02a-04-limpeza.md).

Requer Node compatível com [`.node-version`](.node-version), npm, chave OpenAI, conta WhatsApp e uma conta de serviço Google. No PowerShell:

```powershell
npm ci
Copy-Item .env.example .env
```

Habilite a **Google Sheets API**, salve o JSON da conta de serviço em `secrets/google-service-account.json` e compartilhe uma **cópia de teste da planilha** como Editor com seu `client_email`. Não é necessária a API do Drive.

Preencha o `.env` conforme [`.env.example`](.env.example):

| Variáveis                            | Configuração                                                          |
| ------------------------------------ | --------------------------------------------------------------------- |
| `OPENAI_API_KEY`, `OPENAI_MODEL`     | Chave e modelo com Responses API e ferramentas                        |
| `AUTHORIZED_PHONE`                   | Números autorizados separados por vírgula, com país e DDD, só dígitos |
| `WHATSAPP_MODE`                      | `self` (padrão), `private` ou `group`                                 |
| `WHATSAPP_GROUP_ID`                  | ID terminado em `@g.us`, obrigatório em `group`                       |
| `GOOGLE_APPLICATION_CREDENTIALS`     | Caminho do JSON da conta de serviço                                   |
| `GOOGLE_SPREADSHEET_ID`              | ID da sua planilha; substitua o exemplo                               |
| `GOOGLE_APPLICATIONS_SHEET_NAME`     | Padrão `CandidaturasV2`                                               |
| `DATABASE_PATH`, `WHATSAPP_AUTH_DIR` | Padrões `./data/bot.sqlite` e `./data/whatsapp`                       |
| `LINK_WEB_SEARCH_ENABLED`            | Busca paga alternativa; padrão `false`                                |

O bot usa o Memcached para preparar, confirmar e reconciliar propostas. O Compose
inicia o serviço. Ao executar o bot fora do Compose, use uma instância acessível.
Os padrões locais são `MEMCACHED_HOST=localhost`, `MEMCACHED_PORT=11211`,
`MEMCACHED_TIMEOUT_MS=3000` e `CACHE_ENVIRONMENT=development`.

### Preparar a aba de candidaturas

O acompanhamento usa uma única raiz `JobApplication`, contendo `Opportunity` como
objeto de valor, e um repository. `ChangeProposal` permanece como agregado separado.
A aba ativa, configurada por `GOOGLE_APPLICATIONS_SHEET_NAME` (padrão
`CandidaturasV2`), possui oito colunas nesta ordem:

```text
APPLICATION_ID, EXTERNAL_ID, TITLE, REGION, COMPANY, CONSULTANCY, STATUS, LINK
```

Também são aceitos os cabeçalhos em português, na mesma ordem:

```text
ID, ID EXTERNO, TÍTULO, REGIÃO, EMPRESA, CONSULTORIA, STATUS, LINK
```

Nessa estrutura de oito colunas, `ID` é a identidade interna da candidatura;
`ID EXTERNO` é o identificador publicado pela empresa. Os adaptadores reconhecem
cabeçalhos com variações de capitalização, espaços nas extremidades e Unicode
equivalente, sem renomear as colunas.

Regiões e status podem conter os emojis usados nas mensagens, como `⚽ Brasil`
e `🚨 PENDENTE`; os valores simples continuam aceitos, assim como `Sim`/`SIM` e
`Não`/`NÃO` na consultoria. Emojis desconhecidos ou contraditórios são rejeitados.
O domínio mantém os valores canônicos. Novos registros e campos alterados usam
emojis para região/status e caixa alta para status/consultoria. Células sem mudança
de conteúdo preservam seu texto e sua formatação, mesmo com apresentação diferente.

`APPLICATION_ID` é a identidade interna estável. `EXTERNAL_ID` é o identificador
opcional publicado pela empresa e preserva zeros à esquerda. Para uma instalação
nova, crie manualmente a aba com os cabeçalhos acima. Ao iniciar, o bot valida a aba
configurada e exige um `APPLICATION_ID` único por candidatura existente.

Regiões: `Brasil`, `América do Norte`, `EMEA`. Consultoria: `Sim` ou `Não`. Status: `Não se aplica`, `Pendente`, `Aplicado`, `Negativa`, `Positiva`. O cadastro exige título, região, empresa, consultoria e link; status inicial é `Pendente`.

### Vincular o WhatsApp

Execute `npm run dev` e escaneie o QR em **Aparelhos conectados**. O bot valida a planilha antes de conectar.

`Bot iniciado` confirma a inicialização da aplicação. Aguarde `WhatsApp conectado`
para confirmar a conexão. Se houver interrupção, o aviso informa o código, uma
descrição do motivo e o intervalo até a próxima tentativa. Esses avisos não incluem
o conteúdo do erro retornado pelo provedor, mensagens ou credenciais.

Antes de abrir o socket, o serviço consulta a revisão do cliente recomendada na
referência pública do Baileys, com timeout de 10 segundos. A revisão é informada
no terminal. Se a consulta falhar ou retornar um formato inválido, há um aviso
explícito e o serviço usa a versão incluída na biblioteca. A sessão existente é
reutilizada. O código 405 pode indicar que a revisão anunciada foi recusada;
a confirmação da recuperação é a mensagem `WhatsApp conectado`.

- **`self`:** use sua conta na conversa “Você”; inclua seu número entre os autorizados.
- **`private`:** vincule uma conta separada e converse com ela pelo número autorizado.
- **`group`:** configure um grupo específico. Com sessão vinculada e bot parado, `npm run whatsapp:groups` lista os IDs. Use `!tracker` antes de cada pedido ou mencione a conta vinculada pelo seletor do WhatsApp.

Todos os autorizados compartilham a **planilha e o histórico** nesta etapa. As
propostas ficam restritas à conversa em que foram preparadas. No grupo configurado,
os participantes veem as respostas e os autorizados podem confirmar propostas
do grupo com o código.

## 💬 Comandos na conversa

Exemplos abaixo usam o prefixo obrigatório para comandos em grupo; em `self` e `private`, envie apenas o texto após `!tracker`.

| Mensagem                                                     | Ação                                            |
| ------------------------------------------------------------ | ----------------------------------------------- |
| `!tracker Cadastre esta vaga: https://exemplo.com/vagas/123` | Preparar cadastro pelo assistente               |
| `!tracker verificar 00042`                                   | Consultar pelo ID externo exato                 |
| `!tracker listar pendente` / `!tracker contar aplicado`      | Listar ou contar; status é opcional             |
| `!tracker aplicar 00042`                                     | Propor status Aplicado                          |
| `!tracker aprovar 00042` / `!tracker rejeitar 00042`         | Propor Positiva ou Negativa                     |
| `!tracker confirmar ABCDEF`                                  | Gravar a proposta com o código atual            |
| `!tracker cancelar`                                          | Cancelar proposta preparada                     |
| `!tracker reconciliar`                                       | Conferir gravação incerta sem repeti-la         |
| `!tracker encerrar ABCDEF`                                   | Liberar pendência após revisão manual orientada |
| `!tracker help`                                              | Exibir ajuda                                    |

As listagens mostram **ID interno** (coluna `ID`/`APPLICATION_ID`) e **ID externo**
(coluna `ID EXTERNO`/`EXTERNAL_ID`) separadamente. Se o identificador da empresa
estiver vazio, aparece `ID externo: (não informado)`; a identidade interna continua
visível. Os comandos `verificar`, `aplicar`, `aprovar` e `rejeitar` procuram primeiro pelo
ID externo e, quando não há correspondência, pelo ID interno. O assistente também
pode selecionar registros pelo ID interno após consultar os dados.

Envie `confirmar CÓDIGO` na conversa da proposta. Uma correção atualiza a mesma
proposta e troca o código. Uma conversa pode ter várias propostas preparadas.
`cancelar` sem argumentos atua quando há uma única pendência. Se uma escrita ficar
incerta, use `reconciliar`. Quando houver várias gravações incertas na conversa,
envie `confirmar CÓDIGO` para verificar uma delas. Consulte a planilha antes de
usar `encerrar CÓDIGO` para descartar uma pendência cujo resultado continua incerto.

O agregado usa quatro estados ativos, `Draft`, `Prepared`, `Applying` e
`Uncertain`. O armazenamento admite rascunhos. As ferramentas atuais preparam
propostas com dados completos, e a continuidade dos rascunhos pelo agente faz parte
da [tarefa 2A.3](docs/planos/02a-03-fluxos.md). Cada alteração do agregado renova
o prazo para 15 minutos. O encerramento remove a proposta ativa do cache.

### Leitura de links

O bot lê HTML público sem executar JavaScript. `LINK_WEB_SEARCH_ENABLED=true` permite busca OpenAI após falhas elegíveis, como 403, 429, 5xx e timeout; requer modelo com `web_search` e tem **custo adicional**. Reinicie após mudar o ambiente.

A busca recebe a URL sem histórico e exige fonte correspondente ao link original. Possui limites e cache em memória, mas não estabelece orçamento mensal. Proteções SSRF continuam ativas. Se a leitura falhar ou faltar informação, forneça os dados por texto e revise a proposta.

## ⌨️ Desenvolvimento e validações

| Comando                                   | Finalidade                                       |
| ----------------------------------------- | ------------------------------------------------ |
| `npm ci` / `npm run dev`                  | Instalar dependências / desenvolver com reinício |
| `npm run build` / `npm start`             | Compilar em `dist/` / executar compilado         |
| `npm run typecheck`                       | Verificar tipos                                  |
| `npm run format` / `npm run format:check` | Aplicar / verificar Prettier                     |
| `npm test` / `npm run test:watch`         | Testar com Vitest / observar alterações          |
| `npm run check`                           | Tipos, formatação, testes e build                |

Os testes usam portas em memória, SQLite temporário e APIs simuladas. Cobrem regras, autorização, confirmação, expiração, deduplicação, falhas externas, reconciliação e arquitetura. Não há limiar de cobertura nem acesso a planilhas ou mensagens reais nos testes.

Para testar a integração com Memcached, use uma instância isolada, local ou de
staging, dedicada a dados fictícios e descartáveis. O teste só roda quando
`MEMCACHED_INTEGRATION_PORT` está definida. `MEMCACHED_HOST` é opcional e usa
`127.0.0.1` por padrão.

```powershell
$env:MEMCACHED_INTEGRATION_PORT = '11211'
$env:MEMCACHED_HOST = '127.0.0.1'
npm test -- tests/infrastructure/services/cache/memcached-integration.test.ts
Remove-Item Env:MEMCACHED_INTEGRATION_PORT, Env:MEMCACHED_HOST
```

A estrutura por camadas e a matriz de comportamentos estão em [tests/README.md](tests/README.md). Os cenários E2E futuros, suas prioridades e os requisitos de ambiente estão em [tests/e2e/README.md](tests/e2e/README.md).

Antes do uso definitivo, execute `npm run check` e valide numa cópia da planilha: consulta, cadastro, edição, correção de proposta, cancelamento, recuperação após reinício e rejeição de remetente não autorizado. Confira dados e formatação. Testes simulados não comprovam conexão com os serviços reais.

## 🛡️ Dados e operação

- Preserve IDs e referências. Escritas usam `RAW` e atualizam somente células alteradas. O Memcached guarda a intenção de gravação antes da escrita no Sheets. Em caso de resultado incerto, confira a planilha e use a reconciliação manual.
- Não publique `.env`, JSON de credenciais, QR codes, sessão ou banco. Páginas e células são dados não confiáveis; proteja também os backups e o histórico pessoal no SQLite.
- Execute uma instância por banco/sessão. Pare com `Ctrl+C`; transfira dados somente com o processo desligado e mantenha armazenamento persistente.
- Baileys é uma integração não oficial; atualizações exigem validar novamente a conexão.

Antes de atualizar uma instalação que ainda guarda propostas no SQLite, resolva
`Applying` e `Uncertain` na versão anterior. A nova versão inicia com propostas
no Memcached e códigos novos. Mantenha o SQLite para histórico, ledger e limpeza.

Para VPS, consulte o [guia de Docker, ECR e Lightsail](deploy/README.md). A imagem contém as ferramentas e os scripts de inicialização. O código é baixado da `master` por SSH e preparado em armazenamento persistente na primeira execução; as atualizações seguintes são manuais. Configuração, chaves, SQLite e sessão WhatsApp permanecem externos à imagem. O digest identifica as ferramentas e o commit registrado identifica a aplicação. O Compose executa uma única cópia do bot, enquanto o serviço nativo fica desabilitado.
