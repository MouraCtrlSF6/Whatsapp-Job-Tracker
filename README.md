# 💬 Bot de candidaturas no WhatsApp

Um assistente pessoal para **acompanhar candidaturas a vagas por conversa**, mantendo os registros em uma planilha do Google Sheets. Desenvolvido em Node.js e TypeScript, conecta o WhatsApp à Responses API da OpenAI para consultar vagas, preparar cadastros e editar informações com confirmação explícita.

## 🎯 Por que este projeto existe

Manter uma planilha de candidaturas exige registrar links, preencher dados e atualizar status ao longo do processo seletivo. O projeto busca reduzir esse trabalho manual: você conversa pelo WhatsApp e continua usando a planilha como lugar central para acompanhar suas vagas.

O objetivo é organizar o acompanhamento pessoal. Enviar candidaturas automaticamente, excluir registros e processar áudios, imagens ou anexos estão fora do escopo atual.

## 🔄 Como funciona

1. **Receber:** aceita mensagens de texto dos números autorizados, na conversa consigo mesmo, em conversas privadas com uma conta separada ou em um grupo configurado.
2. **Interpretar:** o modelo consulta registros ou prepara uma proposta; links públicos podem fornecer dados da vaga.
3. **Revisar:** o bot apresenta os dados finais e um código de confirmação válido por **15 minutos**.
4. **Confirmar:** você envia `confirmar ABCDEF`, com o código recebido. Só então a aplicação pode gravar no Sheets.
5. **Acompanhar:** consultas permitem filtrar vagas e contar candidaturas por campos como empresa, região e status.

```text
Você → WhatsApp → Aplicação ↔ OpenAI
                      ├── Google Sheets: candidaturas
                      ├── SQLite: histórico, propostas e deduplicação
                      └── Leitura de links públicos
```

Exemplos de mensagens:

> Cadastre esta vaga: https://exemplo.com/vagas/123
>
> Quais vagas estão pendentes no Brasil?
>
> Quantas candidaturas estão com status Aplicado?
>
> Atualize a vaga 00042 da Empresa Exemplo para Negativa.

O modelo não possui ferramenta de gravação nem de confirmação. O código enviado diretamente pelo usuário é processado pela aplicação. Revise a proposta: interpretação e extração podem conter erros.

## 🧰 Tecnologias usadas

| Tecnologia                            | Papel no projeto                                                  |
| ------------------------------------- | ----------------------------------------------------------------- |
| Node.js e TypeScript                  | Execução, tipagem e compilação em módulos ESM                     |
| OpenAI Responses API                  | Interpretação da conversa e chamadas de ferramentas               |
| Baileys e qrcode-terminal             | Conexão ao WhatsApp e vinculação por QR code                      |
| Google Sheets API                     | Consulta, cadastro e atualização de candidaturas                  |
| SQLite nativo (`node:sqlite`)         | Persistência operacional local                                    |
| Cheerio e ipaddr.js                   | Extração de HTML e suporte às proteções de rede                   |
| Zod e dotenv                          | Validação e carregamento da configuração                          |
| Pino                                  | Logger da integração WhatsApp                                     |
| Vitest                                | Testes automatizados, incluindo arquitetura e integração simulada |
| ESLint, Prettier e ferramentas locais | Verificação e aplicação das convenções de código                  |
| tsx                                   | Execução de TypeScript durante o desenvolvimento                  |

## 🚀 Instalação e configuração

### Pré-requisitos

- **Node.js >=22.16** e npm; a versão de referência está em [`.node-version`](.node-version). O projeto usa SQLite nativo e não roda em Node 20.
- Chave da API da OpenAI e modelo com suporte à Responses API e function calling, definido explicitamente no ambiente.
- Projeto Google Cloud com a Google Sheets API habilitada e uma conta de serviço com acesso à planilha.
- Uma conta WhatsApp para vincular ao programa. Pode ser **sua própria conta**, tanto na conversa “Você” quanto no grupo configurado; o modo privado usa uma conta separada.

No PowerShell:

```powershell
npm ci
Copy-Item .env.example .env
```

Preencha o `.env` localmente:

| Variável                         | Configuração                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| `OPENAI_API_KEY`                 | Chave da API da OpenAI                                                               |
| `OPENAI_MODEL`                   | Identificador do modelo disponível na sua conta                                      |
| `LINK_WEB_SEARCH_ENABLED`        | `true` habilita busca paga após falhas elegíveis da leitura direta; padrão `false`   |
| `AUTHORIZED_PHONE`               | Lista de números autorizados, separados por vírgula, com país e DDD, somente dígitos |
| `WHATSAPP_MODE`                  | `self` (padrão), `private` ou `group`                                                |
| `WHATSAPP_GROUP_ID`              | ID completo do grupo, terminado em `@g.us`; obrigatório no modo `group`              |
| `GOOGLE_APPLICATION_CREDENTIALS` | Caminho do JSON da conta de serviço                                                  |
| `GOOGLE_SPREADSHEET_ID`          | ID da sua cópia de teste da planilha; substitua o valor do exemplo                   |
| `GOOGLE_SHEET_NAME`              | Nome exato da aba; opcional quando só existe uma aba compatível                      |
| `DATABASE_PATH`                  | Banco operacional; padrão `./data/bot.sqlite`                                        |
| `WHATSAPP_AUTH_DIR`              | Diretório da sessão; padrão `./data/whatsapp`                                        |

### Preparar o Google Sheets

1. Habilite a **Google Sheets API** no projeto Google Cloud.
2. Crie uma conta de serviço, sem papéis administrativos nem delegação de domínio.
3. Salve sua chave JSON em `secrets/google-service-account.json`.
4. Compartilhe uma **cópia de teste da planilha**, como Editor, com o `client_email` da conta de serviço.
5. Configure no `.env` o caminho da chave e o ID da cópia.

O cliente usa o escopo `https://www.googleapis.com/auth/spreadsheets`. A API do Drive não é necessária; um link compartilhado sozinho não autentica o bot.

Os cabeçalhos devem ocupar **A1:G1**, nesta ordem:

| ID  | TÍTULO | REGIÃO | EMPRESA | CONSULTORIA | STATUS | LINK |
| --- | ------ | ------ | ------- | ----------- | ------ | ---- |

| Campo            | Valores e regras                                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------------------- |
| ID               | Opcional; mantenha como texto para preservar zeros à esquerda                                                   |
| TÍTULO e EMPRESA | Textos obrigatórios                                                                                             |
| REGIÃO           | `Brasil`, `América do Norte` ou `EMEA`                                                                          |
| CONSULTORIA      | `Sim` ou `Não`                                                                                                  |
| STATUS           | `Não se aplica`, `Pendente`, `Aplicado`, `Negativa` ou `Positiva`; padrão `Pendente` quando omitido no cadastro |
| LINK             | URL HTTP ou HTTPS obrigatória                                                                                   |

Linhas vazias são ignoradas. A linha de orientações do template é preservada quando reconhecida na linha 2. Um registro preenchido inválido interrompe a leitura com indicação da linha a corrigir.

### Leitura alternativa de vagas

O leitor tenta primeiro baixar o HTML público, sem executar JavaScript. Opcionalmente, o bot pode usar a busca web da OpenAI quando a leitura direta recebe HTTP 403, 429, 5xx, timeout ou falha temporária de conexão:

```dotenv
OPENAI_MODEL=gpt-6-luna
LINK_WEB_SEARCH_ENABLED=true
```

A alternativa usa `OPENAI_MODEL` e a mesma chave da API; o modelo precisa suportar `web_search` na Responses API. O padrão é `false`. Reinicie o bot após mudar o `.env`; use `false` para desativar a busca sem alterar a leitura direta.

Cada busca tem **custo adicional de ferramenta e tokens**, descontado do saldo da API. O bot limita a uma requisição de busca por URL por mensagem, com uma chamada de ferramenta, contexto `low`, raciocínio `low`, até 2.000 tokens de saída, prazo de 30 segundos e sem repetição automática. Esses controles não fixam o preço por vaga nem estabelecem um limite financeiro mensal. Consulte os [preços atuais da API](https://developers.openai.com/api/docs/pricing).

A pesquisa recebe somente a URL e instruções de extração, sem histórico da conversa, números de telefone ou dados da planilha. O domínio é restringido ao hostname enviado. O resultado só é aceito com citação da **mesma URL**, confirmada pelos metadados das fontes consultadas; a comparação ignora fragmentos, mas preserva caminho e parâmetros. Outro anúncio ou outra página da empresa não substituem o link original. Uma citação validada identifica a fonte, mas não garante que a síntese esteja completa, correta ou atualizada: revise a proposta e informe dados ausentes ou contraditórios.

O resultado é uma síntese de busca, não o HTML original. Ele continua sendo tratado como dado não confiável e nunca autoriza gravações. Se a fonte não puder ser validada, o modelo não concluir ou a busca estiver indisponível/sem créditos, o bot pede os dados por texto e informa o motivo. A busca pode não recuperar vagas bloqueadas ou removidas.

Não há pesquisa para endereços privados, URLs inválidas, certificados inválidos, redirecionamentos inseguros, páginas grandes demais, formatos incompatíveis ou HTTP 401, 404 e 410. DNS e redirecionamentos continuam sujeitos às proteções existentes; a URL é validada novamente antes de ser enviada ao serviço. HTML 200 lido com dados insuficientes mantém o pedido de informações ao usuário.

O cache de busca fica apenas em memória, com até 100 entradas e remoção das menos usadas: sucessos duram 15 minutos e falhas, 5 minutos. Repetições na mesma mensagem reutilizam a primeira tentativa mesmo após esse prazo; mensagens seguintes podem consultar novamente após a expiração. Reiniciar o processo limpa o cache. Nenhuma tabela nova é criada no SQLite. Nos próximos pedidos, a leitura direta é feita novamente antes de aproveitar a busca em cache, preservando a validação de segurança atual.

O evento `link_web_search` registra apenas resultado, duração, tentativas de requisição e, quando disponíveis, chamadas de busca e tokens reportados pela API. A ausência de contagem/tokens após uma falha significa que o servidor não informou o consumo; não significa custo zero. O log não inclui URL, conteúdo ou credenciais.

### Vincular e executar

```powershell
npm run dev
```

O bot verifica acesso e cabeçalhos da planilha antes de exibir o QR code. Escaneie-o no WhatsApp da **conta que será usada pelo programa**, em **Aparelhos conectados**. Para usar seu número atual, vincule sua própria conta e inclua esse número em `AUTHORIZED_PHONE`.

#### Escolher onde conversar

Os modos são exclusivos: apenas o destino previsto pelo modo selecionado será atendido. O prefixo `!tracker` é exigido apenas no grupo, como alternativa à menção ao bot.

| Modo      | Comportamento                                                                                                                                                                                       |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `self`    | Responde somente às mensagens que você envia na conversa “Você”, pela conta vinculada e autorizada. Ignora seus envios para outros contatos e grupos.                                               |
| `private` | Usa uma conta separada e responde às mensagens privadas dos números autorizados. Ignora grupos e mensagens enviadas pela própria conta vinculada.                                                   |
| `group`   | Responde somente no grupo configurado, a pedidos de números autorizados iniciados por `!tracker` ou com menção real à conta vinculada. Aceita seus próprios comandos quando a conta do bot é a sua. |

Todas as respostas começam com `🤖 Tracker`. Cada parte de uma resposta longa recebe essa marca, que impede o processamento dos ecos do bot mesmo após reiniciar. Mensagens históricas/offline recebidas como `append` não são executadas; envie um novo comando após a conexão.

Para conversar consigo mesmo:

```dotenv
AUTHORIZED_PHONE=5511999999999
WHATSAPP_MODE=self
```

Para usar um grupo com seu próprio número e, opcionalmente, outros participantes autorizados:

```dotenv
AUTHORIZED_PHONE=5511999999999,5511888888888
WHATSAPP_MODE=group
WHATSAPP_GROUP_ID=120363123456789@g.us
```

Inclua seu número na lista e substitua os exemplos pelos valores reais. Cada item deve conter país e DDD, sem `+`, espaços internos ou pontuação. Um único número continua válido; espaços ao redor das vírgulas e números repetidos são normalizados.

O ID do grupo é o **JID**, não o nome nem o link de convite. Para descobri-lo:

1. Vincule sua própria conta inicialmente no modo `self`, usando `npm run dev` e o QR code.
2. Encerre o bot com `Ctrl+C`. A conta vinculada deve participar do grupo desejado.
3. Execute `npm run whatsapp:groups`. O comando usa a sessão existente e lista nomes e IDs dos grupos no terminal, sem enviar mensagens de conversa nem acessar a planilha.
4. Copie o `id` correto para `WHATSAPP_GROUP_ID`, selecione `WHATSAPP_MODE=group` e execute `npm run dev` novamente.

No grupo, envie por exemplo:

```text
!tracker Quais vagas estão pendentes?
!tracker Cadastre esta vaga: https://exemplo.com/vagas/123
!tracker confirmar ABCDEF
!tracker cancelar
!tracker reconciliar
!tracker encerrar ABCDEF
```

Substitua `ABCDEF` pelo código atual recebido. Também é possível selecionar a conta vinculada no seletor de menções do WhatsApp e enviar, por exemplo, `@conta confirmar ABCDEF`. Digitar apenas o número como texto não cria uma menção. Como a conta do bot será a sua, o prefixo `!tracker` permite enviar seus comandos sem mencionar a si mesmo.

**Todos os números autorizados compartilham a mesma planilha, histórico e proposta pendente.** Qualquer um deles pode corrigir, cancelar ou confirmar a proposta atual com seu código. Não há isolamento por pessoa. No modo de grupo, todos os participantes veem as respostas, mesmo os que não podem enviar comandos. O bot não responde a pedidos sem gatilho ou de números não autorizados.

Para mudar de conta no futuro, pare o bot e configure outro `WHATSAPP_AUTH_DIR`, como `./data/whatsapp-outra-conta`, antes de escanear o QR com a nova conta. Selecione `private` para uma conta separada ou `group` para usá-la no grupo. Preserve `DATABASE_PATH` e a configuração do Sheets para continuar com os mesmos dados. Pendências continuam existentes; confira-as ao trocar de modo ou conta.

Para executar a versão compilada:

```powershell
npm run build
npm start
```

Encerre com `Ctrl+C`: o processo deixa de receber novos eventos, conclui a fila e fecha os recursos. A sessão permanece no diretório configurado para as próximas conexões.

## ⌨️ Comandos

| Comando                   | Finalidade                                                             |
| ------------------------- | ---------------------------------------------------------------------- |
| `npm ci`                  | Instalar as versões registradas em `package-lock.json`                 |
| `npm run dev`             | Executar TypeScript com reinício ao editar                             |
| `npm run whatsapp:groups` | Listar nomes e IDs dos grupos da sessão já vinculada, com o bot parado |
| `npm run build`           | Compilar a aplicação em `dist/`                                        |
| `npm start`               | Executar `dist/main.js`                                                |
| `npm run typecheck`       | Verificar tipos do código e dos testes                                 |
| `npm run lint`            | Verificar estilo e restrições de dependência                           |
| `npm run format`          | Aplicar Prettier e correções de estilo do ESLint                       |
| `npm run format:check`    | Verificar o resultado da mesma rotina sem escrever                     |
| `npm test`                | Executar os testes automatizados                                       |
| `npm run test:watch`      | Executar testes em modo de observação                                  |
| `npm run check`           | Executar tipos, lint, formatação, testes e build                       |

Use a rotina de formatação do projeto: executar apenas Prettier não aplica todas as convenções locais.

## ✅ Validações

### Automatizadas

Execute antes de entregar alterações:

```powershell
npm run check
```

Os testes usam **Vitest**, portas em memória, APIs simuladas e SQLite temporário. Não enviam mensagens nem alteram planilhas reais. Não há limiar de cobertura configurado.

A suíte cobre regras de candidaturas, confirmação, cancelamento, expiração, correções, duplicidades, mensagens repetidas, retomada após reinício, alterações e ordenação da planilha, falhas externas, contratos dos adaptadores, autorização e limites da leitura de links. Testes de arquitetura verificam dependências voltadas para dentro e ausência de ciclos.

As ferramentas de estilo também possuem testes em `tests/tooling/`. O resultado automatizado não comprova autenticação, conexão ou comportamento dos serviços reais.

### Manual, antes do uso real

- [ ] Configurar credenciais e uma cópia de teste da planilha.
- [ ] Executar `npm run check`, iniciar o bot e vincular a conta pelo QR.
- [ ] Consultar vagas, cadastrar uma vaga e conferir proposta e confirmação.
- [ ] Conferir valores, ID, formatação, validações de células e ausência de duplicidades.
- [ ] Editar um status e verificar que só as células esperadas mudaram.
- [ ] Corrigir uma proposta, confirmar com o novo código e testar `cancelar`.
- [ ] Reiniciar com proposta pendente e conferir recuperação e reconexão.
- [ ] Conferir que números fora de `AUTHORIZED_PHONE` não provocam respostas nem alterações.
- [ ] No modo `self`, testar a conversa “Você” e conferir que envios para outros contatos e grupos são ignorados.
- [ ] No modo `group`, testar `!tracker`, menção, confirmação com prefixo, remetentes não autorizados e outros grupos. Conferir que respostas do bot não geram ciclos.
- [ ] Configurar a planilha definitiva após concluir essas verificações.

Essa etapa exige credenciais e interação com o WhatsApp. Registre separadamente o que foi validado com serviços reais.

## 🧱 Estrutura e arquitetura

```text
src/
  domain/         Regras e validação de candidaturas
  application/    Casos de uso, portas e processamento de mensagens
  adapters/
    google/       Sheets API e mapeamento de células
    openai/       Responses API e ferramentas do modelo
    whatsapp/     Baileys, autorização e conexão
    sqlite/       Histórico, propostas e deduplicação
    links/        Leitura de HTML público e proteções de rede
    presentation/ Respostas apresentadas ao usuário
  bootstrap/      Configuração, relógio, códigos e lock de processo
  main.ts         Composição e inicialização
tests/            Domínio, aplicação, adaptadores, arquitetura e integração simulada
tooling/          Rotina de formatação e regras locais de estilo
```

As dependências apontam **dos adaptadores para a aplicação e o domínio**. O núcleo não importa SDKs, SQLite, variáveis de ambiente ou relógio global; recebe as capacidades externas por interfaces. Isso permite testar regras em memória e substituir integrações sem mudar o domínio.

O estilo usa dois espaços, aspas simples, ausência de ponto e vírgula, blocos expandidos, imports no início e exports no final. Veja [AGENTS.md](AGENTS.md) e as configurações do ESLint e Prettier para as demais convenções.

## 🛡️ Confirmação, recuperação e segurança

Os comandos abaixo são processados diretamente, sem chamadas ao agente. Use o prefixo `!tracker` na conversa ou no grupo configurado, por exemplo `!tracker verificar 00042`.

| Comando           | Efeito                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `verificar ID`    | Busca uma vaga pelo ID exato e apresenta todos os seus campos                                                                  |
| `listar [STATUS]` | Lista todas as vagas e sua contagem, sem limite de 40; filtra pelo status opcional, ignorando caixa e espaços nas extremidades |
| `contar [STATUS]` | Retorna somente a contagem de vagas, com o mesmo filtro opcional de `listar`                                                   |
| `aplicar ID`      | Prepara a mudança para ✨ APLICADO                                                                                             |
| `aprovar ID`      | Prepara a mudança para 🎉 POSITIVA                                                                                             |
| `rejeitar ID`     | Prepara a mudança para 🤡 NEGATIVA                                                                                             |
| `help` ou `ajuda` | Mostra os comandos, sintaxe e descrição                                                                                        |

Exemplo de filtro: `!tracker listar não se aplica`. Os comandos de status exigem confirmação com código antes de gravar. IDs repetidos exigem selecionar a vaga pela conversa. Listagens longas são divididas em mensagens pelo adaptador do WhatsApp. Outros pedidos são encaminhados ao agente.

| Mensagem           | Efeito                                                       |
| ------------------ | ------------------------------------------------------------ |
| `confirmar ABCDEF` | Autoriza a proposta atual com o código recebido              |
| `cancelar`         | Descarta uma proposta ainda não executada                    |
| `reconciliar`      | Relê a planilha para reconciliar uma gravação incerta        |
| `encerrar ABCDEF`  | Encerra uma pendência incerta após o fluxo de revisão manual |

Responder apenas `sim` não autoriza gravações. Corrigir uma proposta gera outro código. Se o resultado de uma escrita for incerto, a intenção permanece no SQLite, inclusive após reinício, e não é repetida automaticamente.

Nesse caso, envie `reconciliar`. Se a incerteza persistir, confira a planilha manualmente e envie `cancelar` para receber o código de `encerrar ABCDEF`. Encerrar libera novos pedidos sem repetir a escrita anterior nem declarar seu sucesso ou falha.

Antes de editar, o bot relê a planilha e identifica o registro pelos dados completos. Mudanças desde a proposta exigem nova confirmação. **Evite editar ou ordenar manualmente durante uma confirmação:** não há transação conjunta entre Sheets e SQLite nem comparação condicional de células; uma alteração concorrente ainda pode ocorrer entre leitura e escrita.

Novos registros usam Status e Consultoria em **negrito e caixa alta**. Status recebe as cores da paleta do Sheets: `🧐 NÃO SE APLICA` em cinza-claro-3 sobre roxo padrão; `✨ APLICADO` em preto sobre amarelo-claro-1; `🤡 NEGATIVA` em cinza-claro-3 sobre vermelho-escuro-1; `🎉 POSITIVA` em preto sobre verde. `🚨 PENDENTE` usa preto sobre branco. Região recebe os prefixos `⚽ Brasil`, `🍟 América do Norte` e `🥖 EMEA`. Edições aplicam esse padrão apenas aos campos alterados; registros antigos continuam legíveis sem migração.

Os valores continuam sendo enviados como `RAW`. A formatação é uma chamada separada, limitada às células gravadas; uma falha nessa etapa pode deixar os dados salvos sem o estilo. A reconciliação verifica os dados e evita repetir a inclusão, mas não verifica nem reaplica a formatação.

Outras proteções e limites:

- Valores são enviados ao Sheets como `RAW`; apenas células alteradas são atualizadas, preservando cabeçalhos e formatação existente. Confira a herança de estilos nas novas linhas.
- Páginas e células são dados não confiáveis. A leitura de links possui proteções contra SSRF; páginas com login, bloqueios ou conteúdo dependente de JavaScript podem exigir dados copiados para a conversa.
- `.env`, `secrets/`, `data/`, bancos e logs são excluídos pelo `.gitignore`. Não publique chaves, QR codes, sessão ou mensagens pessoais.
- O SQLite armazena conteúdo pessoal. Proteja o diretório e os backups. O contexto usa as últimas 20 mensagens; registros concluídos de deduplicação com mais de 30 dias são removidos na inicialização. Pendências incertas exigem resolução explícita.
- O terminal do bot registra eventos operacionais e o QR de vinculação, sem payloads pessoais ou segredos. O comando explícito `whatsapp:groups` lista nomes e IDs dos seus grupos apenas no terminal local.

## 📦 Operação e hospedagem

Use **uma instância por banco e diretório de sessão**. O banco possui lock de processo; não compartilhe SQLite por sistema de arquivos de rede. Locks de processos encerrados podem ser recuperados no mesmo computador. Antes de remover um lock vindo de outro host, confirme que a instância original está parada.

Há um bootstrap de VPS e um [guia de hospedagem no Lightsail](deploy/README.md). A preparação instala o ambiente e deixa o serviço parado e desabilitado; a publicação do bot, as credenciais e a migração dos dados são etapas posteriores. Mantenha armazenamento persistente para banco e sessão. Pare a instância local antes de transferir os dados e copie-os com o processo desligado. Execute uma única réplica.

Se a sessão for encerrada pelo WhatsApp, pare o bot, confira o vínculo em Aparelhos conectados e mova o diretório de autenticação para um backup protegido antes de vincular novamente. Preserve o banco e suas pendências.

Baileys é uma integração não oficial e sua versão de pré-lançamento está fixada no lockfile. Atualizações exigem nova validação da conexão.
