# 💬 Bot de candidaturas no WhatsApp

Um assistente pessoal para **acompanhar candidaturas a vagas por conversa**, mantendo os registros em uma planilha do Google Sheets. Desenvolvido em Node.js e TypeScript, conecta o WhatsApp à Responses API da OpenAI para consultar vagas, preparar cadastros e editar informações com confirmação explícita.

## 🎯 Por que este projeto existe

Manter uma planilha de candidaturas exige registrar links, preencher dados e atualizar status ao longo do processo seletivo. O projeto busca reduzir esse trabalho manual: você conversa pelo WhatsApp e continua usando a planilha como lugar central para acompanhar suas vagas.

O objetivo é organizar o acompanhamento pessoal. Enviar candidaturas automaticamente, excluir registros e processar áudios, imagens ou anexos estão fora do escopo atual.

## 🔄 Como funciona

1. **Receber:** aceita mensagens de texto do número pessoal autorizado, usando uma conta separada para o bot.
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
- Uma **conta WhatsApp separada para o bot**; seu número pessoal será o remetente autorizado.

No PowerShell:

```powershell
npm ci
Copy-Item .env.example .env
```

Preencha o `.env` localmente:

| Variável                         | Configuração                                                       |
| -------------------------------- | ------------------------------------------------------------------ |
| `OPENAI_API_KEY`                 | Chave da API da OpenAI                                             |
| `OPENAI_MODEL`                   | Identificador do modelo disponível na sua conta                    |
| `AUTHORIZED_PHONE`               | Seu número pessoal, somente dígitos, com país e DDD                |
| `GOOGLE_APPLICATION_CREDENTIALS` | Caminho do JSON da conta de serviço                                |
| `GOOGLE_SPREADSHEET_ID`          | ID da sua cópia de teste da planilha; substitua o valor do exemplo |
| `GOOGLE_SHEET_NAME`              | Nome exato da aba; opcional quando só existe uma aba compatível    |
| `DATABASE_PATH`                  | Banco operacional; padrão `./data/bot.sqlite`                      |
| `WHATSAPP_AUTH_DIR`              | Diretório da sessão; padrão `./data/whatsapp`                      |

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

### Vincular e executar

```powershell
npm run dev
```

O bot verifica acesso e cabeçalhos da planilha antes de exibir o QR code. Escaneie-o no WhatsApp da **conta do bot**, em **Aparelhos conectados**. Depois, envie mensagens para essa conta a partir do número autorizado.

Para executar a versão compilada:

```powershell
npm run build
npm start
```

Encerre com `Ctrl+C`: o processo deixa de receber novos eventos, conclui a fila e fecha os recursos. A sessão permanece no diretório configurado para as próximas conexões.

## ⌨️ Comandos

| Comando                | Finalidade                                             |
| ---------------------- | ------------------------------------------------------ |
| `npm ci`               | Instalar as versões registradas em `package-lock.json` |
| `npm run dev`          | Executar TypeScript com reinício ao editar             |
| `npm run build`        | Compilar a aplicação em `dist/`                        |
| `npm start`            | Executar `dist/main.js`                                |
| `npm run typecheck`    | Verificar tipos do código e dos testes                 |
| `npm run lint`         | Verificar estilo e restrições de dependência           |
| `npm run format`       | Aplicar Prettier e correções de estilo do ESLint       |
| `npm run format:check` | Verificar o resultado da mesma rotina sem escrever     |
| `npm test`             | Executar os testes automatizados                       |
| `npm run test:watch`   | Executar testes em modo de observação                  |
| `npm run check`        | Executar tipos, lint, formatação, testes e build       |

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
- [ ] Conferir que outro número não recebe resposta nem provoca alterações.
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

| Mensagem           | Efeito                                                       |
| ------------------ | ------------------------------------------------------------ |
| `confirmar ABCDEF` | Autoriza a proposta atual com o código recebido              |
| `cancelar`         | Descarta uma proposta ainda não executada                    |
| `verificar`        | Relê a planilha para reconciliar uma gravação incerta        |
| `encerrar ABCDEF`  | Encerra uma pendência incerta após o fluxo de revisão manual |

Responder apenas `sim` não autoriza gravações. Corrigir uma proposta gera outro código. Se o resultado de uma escrita for incerto, a intenção permanece no SQLite, inclusive após reinício, e não é repetida automaticamente.

Nesse caso, envie `verificar`. Se a incerteza persistir, confira a planilha manualmente e envie `cancelar` para receber o código de `encerrar ABCDEF`. Encerrar libera novos pedidos sem repetir a escrita anterior nem declarar seu sucesso ou falha.

Antes de editar, o bot relê a planilha e identifica o registro pelos dados completos. Mudanças desde a proposta exigem nova confirmação. **Evite editar ou ordenar manualmente durante uma confirmação:** não há transação conjunta entre Sheets e SQLite nem comparação condicional de células; uma alteração concorrente ainda pode ocorrer entre leitura e escrita.

Outras proteções e limites:

- Valores são enviados ao Sheets como `RAW`; apenas células alteradas são atualizadas, preservando cabeçalhos e formatação existente. Confira a herança de estilos nas novas linhas.
- Páginas e células são dados não confiáveis. A leitura de links possui proteções contra SSRF; páginas com login, bloqueios ou conteúdo dependente de JavaScript podem exigir dados copiados para a conversa.
- `.env`, `secrets/`, `data/`, bancos e logs são excluídos pelo `.gitignore`. Não publique chaves, QR codes, sessão ou mensagens pessoais.
- O SQLite armazena conteúdo pessoal. Proteja o diretório e os backups. O contexto usa as últimas 20 mensagens; registros concluídos de deduplicação com mais de 30 dias são removidos na inicialização. Pendências incertas exigem resolução explícita.
- O terminal registra eventos operacionais e o QR de vinculação, sem payloads pessoais ou segredos.

## 📦 Operação e hospedagem

Use **uma instância por banco e diretório de sessão**. O banco possui lock de processo; não compartilhe SQLite por sistema de arquivos de rede. Locks de processos encerrados podem ser recuperados no mesmo computador. Antes de remover um lock vindo de outro host, confirme que a instância original está parada.

Não há deploy configurado. Para hospedar, use Node compatível, execute o build, forneça variáveis por secrets do provedor e mantenha armazenamento persistente para banco e sessão. Pare a instância local antes de transferir os dados e copie-os com o processo desligado. Execute uma única réplica.

Se a sessão for encerrada pelo WhatsApp, pare o bot, confira o vínculo em Aparelhos conectados e mova o diretório de autenticação para um backup protegido antes de vincular novamente. Preserve o banco e suas pendências.

Baileys é uma integração não oficial e sua versão de pré-lançamento está fixada no lockfile. Atualizações exigem nova validação da conexão.
