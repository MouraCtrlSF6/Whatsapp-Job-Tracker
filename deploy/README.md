# Tracker em Docker, ECR e Lightsail

## Ambiente

| Item                | Valor                                                        |
| ------------------- | ------------------------------------------------------------ |
| Conta / organização | `987653905830` / `o-bvw7dqdead`                              |
| VPS / zona          | `Bots` / `sa-east-1a`                                        |
| Registro privado    | `987653905830.dkr.ecr.sa-east-1.amazonaws.com/tracker-bot`   |
| Plano               | `micro_3_1`: US$ 7/mês, 1 GB RAM, 40 GB SSD, 1 TB de tráfego |
| Entrada             | `node dist/api/main.js`                                      |
| Execução            | Docker Compose: projeto `tracker`, serviço `tracker`         |

A publicação inicial de 01/12/2026 usa `release-20261201T190749Z`, digest `sha256:d876fd67401c630507721e7361cef97dd44142726ca74b6634c259d3d58152ce`. Em 04/12/2026, a VPS `tracker-bot` foi substituída por `Bots`, preservando a imagem, a configuração, o SQLite e a sessão WhatsApp. O IP automático observado é `54.207.64.112`; confira o endereço no [console Lightsail](https://lightsail.aws.amazon.com/ls/webapp/sa-east-1/instances/Bots/connect), pois pode mudar depois de parar/iniciar a VPS. Preços excluem impostos, excedentes, ECR e OpenAI.

A substituição utilizou o snapshot consistente `bots-cutover-20261204`, criado após encerrar o Tracker e desabilitar o Docker na origem. A integridade e o hash do SQLite foram conferidos antes da ativação na nova VPS. A conexão WhatsApp foi validada antes de remover a original. O snapshot fornecido pelo operador, `bots-1796414905`, também foi preservado. Snapshots retidos continuam sujeitos à cobrança de armazenamento.

## Descrição sequencial da implantação

Última atualização: em 05/12/2026, a revisão `d2de236252a0633174c6dc870bd7862afe743eac` foi publicada como `release-20261205-d2de236252a0`, digest `sha256:c643e18b001248d320b3174412cc43c7eb63ba475d9ace84229c9300a506339b`, e ativada em `Bots`. Passaram tipos, lint, build, 312 testes e a verificação isolada do container; `format:check` encontrou 176 arquivos fora do padrão. O SQLite foi validado e os dados, a sessão e a configuração foram preservados em `/var/backups/tracker/release-20261205-d2de236`. Os logs confirmaram inicialização e conexão WhatsApp, sem reinícios inesperados. O container `jornal-de-vagas` foi preservado. Comandos reais pelo WhatsApp não foram enviados como validação.

1. O projeto passa por tipos, lint, testes e build. O Dockerfile constrói para Linux/amd64, compila o TypeScript e mantém somente Node.js e dependências de produção na imagem final. A versão é conferida contra `.node-version`. O contexto de build usa uma lista de inclusão que exclui segredos e dados locais.
2. A imagem é validada sem rede, sem root e com dados temporários. São exercitados SQLite persistente, execução exclusiva, encerramento por sinal e recuperação após queda.
3. O computador assume `TrackerEcrPublish`, autentica o cliente do registro e publica uma tag imutável. O digest retornado pelo ECR identifica a imagem aprovada. O token de publicação é descartado depois da operação.
4. A VPS recebe Docker Engine e Compose pelo repositório oficial do Docker. O daemon é habilitado no boot; o serviço nativo `tracker.service` permanece parado e desabilitado.
5. O bot local é desligado. Uma trava impede seu início enquanto a ferramenta de preparação valida o SQLite e cria um backup consistente, preservando também o diário de migração. Configuração, credencial Google e sessão WhatsApp são copiadas separadamente. O deploy não executa migrações de formato nem grava no Sheets.
6. O Compose, os dados e as credenciais são instalados nos diretórios persistentes com acesso restrito. Uma cópia protegida do estado inicial é preservada antes da ativação.
7. O computador assume `TrackerEcrPull` e envia somente um token temporário por SSH. A VPS baixa a imagem pelo digest, descarta o token e inicia uma única cópia pelo Compose.
8. A leitura do Sheets, a conexão WhatsApp e a recuperação após reinício são verificadas. O operador valida comandos de leitura. O SSH temporário é removido; o firewall final permite somente `lightsail-connect`.

O Docker Desktop estava bloqueado por virtualização/WSL2 no deploy inicial. A imagem foi construída no Docker Engine da VPS, exportada e publicada pelo computador com o `crane` oficial v0.22.1, validado por SHA-256. A credencial de publicação não foi enviada à VPS. O script de publicação também suporta esse caminho alternativo por `-ImageArchive`.

## Configuração e persistência

| Caminho na VPS                             | Uso                                               |
| ------------------------------------------ | ------------------------------------------------- |
| `/opt/tracker/compose.yaml`                | Serviço Docker, sem credenciais                   |
| `/etc/tracker/deploy.env`                  | Digest e UID/GID de `tracker`                     |
| `/etc/tracker/deploy.previous.env`         | Identificação da versão anterior                  |
| `/etc/tracker/tracker.env`                 | Configuração do bot, carregada pelo Compose       |
| `/etc/tracker/google-service-account.json` | Credencial montada somente para leitura           |
| `/var/lib/tracker`                         | SQLite, sessão e locks persistentes               |
| `/var/backups/tracker/initial-20261201`    | Backup protegido do estado inicial e configuração |

O container usa o UID/GID de `tracker`. Os dados pertencem a esse usuário, com diretórios `0700` e arquivos `0600`. Credenciais pertencem a `root:tracker`, modo `0640`; metadados de implantação e backups ficam restritos ao administrador. A configuração atual usa a aba `Painel`, com oito colunas compatíveis com a candidatura completa versão 2.

O Compose fixa os caminhos abaixo e preserva modelo, autorizados, modo WhatsApp, grupo, busca e `GOOGLE_APPLICATIONS_SHEET_NAME`:

```dotenv
DATABASE_PATH=/var/lib/tracker/bot.sqlite
WHATSAPP_AUTH_DIR=/var/lib/tracker/whatsapp
GOOGLE_APPLICATION_CREDENTIALS=/run/secrets/google-service-account.json
```

O arquivo do bot é serializado para `env_file`, com escape da interpolação do Compose. Alterar suas variáveis exige recriar o container, sem reconstruir a imagem. Não mantenha `.env` dentro da imagem e não execute `docker compose config` sem `--quiet`: a saída completa pode revelar segredos.

O container usa `init`, root filesystem somente para leitura, capabilities removidas, `no-new-privileges`, reinício `unless-stopped`, prazo de 120 segundos para `SIGTERM` e rotação de três logs de 10 MiB. Não há portas publicadas ou socket Docker montado.

O entrypoint adquire um `flock` exclusivo em `/var/lib/tracker/container.lock` antes de remover somente o lock PID residual e iniciar o bot. O kernel libera a trava após queda. Todos os containers devem usar esse entrypoint. Processos nativos não participam da trava: mantenha o serviço antigo e o bot local desligados. Nunca remova o arquivo da trava externa.

## Publicação e autenticação ECR

O repositório usa AES256 e tags imutáveis. `TrackerEcrPull` obtém token e baixa somente esse repositório. `TrackerEcrPublish` também publica, consulta e exclui imagens desse repositório. `ecr:GetAuthorizationToken` exige recurso `*`; as demais ações são restritas ao ARN do repositório.

As funções confiam em `arn:aws:iam::987653905830:role/managed/AccountFullAccessRole`. Para uso recorrente, configure perfis locais sobre uma sessão administrativa temporária autenticada na conta Tracker:

```ini
[profile tracker-ecr-publish]
role_arn = arn:aws:iam::987653905830:role/TrackerEcrPublish
source_profile = tracker-admin
region = sa-east-1

[profile tracker-ecr-pull]
role_arn = arn:aws:iam::987653905830:role/TrackerEcrPull
source_profile = tracker-admin
region = sa-east-1
```

Não use o perfil de outro projeto. Nenhuma access key AWS fica na VPS ou no bot. O token ECR vale até 12 horas e só é necessário para novos downloads; o container reinicia com a imagem já disponível localmente.

No PowerShell, depois das verificações do projeto:

```powershell
./deploy/publish-image.ps1 -Profile tracker-ecr-publish
```

O script valida a conta, constrói para Linux/amd64 e publica `release-<UTC>`. Para uma imagem exportada por outro Docker Engine:

```powershell
./deploy/publish-image.ps1 -Profile tracker-ecr-publish -ImageArchive ./secrets/tracker-image.tar -CranePath ./secrets/tracker-crane/crane.exe
```

O diretório temporário de autenticação local é removido no encerramento. Consulte o digest no ECR antes de implantar; não use `latest`. Após validar a implantação, simule a limpeza:

```powershell
./deploy/prune-images.ps1 -Profile tracker-ecr-publish -ActiveDigest sha256:DIGEST_ATIVO -PreviousDigest sha256:DIGEST_ANTERIOR
```

Acrescente `-Execute` somente após revisar. A limpeza protege a imagem ativa, a anterior e outras três mais recentes. Na primeira implantação, omita a anterior. Uma política automática por contagem pode excluir a imagem ativa; por isso a retenção considera os digests implantados.

## Migração e ativação

Após `npm run build`, com o bot local parado:

```powershell
node tooling/stage-runtime.mjs secrets/tracker-runtime-NOVA_DATA
```

A ferramenta exige um diretório novo dentro de `secrets/`, verifica integridade e propostas incompatíveis, usa o backup nativo do SQLite e copia sessão e configuração. Ela mantém o lock de origem até receber uma entrada no stdin ou sinal de encerramento. Preserve o backup e nunca transfira o `.lock` do host antigo. Não execute `migrate:aggregates` automaticamente no deploy.

O administrador libera SSH temporariamente apenas para seu IP (`/32`) e obtém chave/certificado do Lightsail. Certificados temporários podem expirar durante uma implantação longa; renove-os sem criar outra VPS. Verifique a chave do host e não abra SSH para `0.0.0.0/0` ou `::/0`.

Depois de instalar o Compose, as credenciais e os dados, disponibilize `update-container.sh` como `/usr/local/sbin/tracker-update-container`. O deploy recebe o token de leitura por stdin:

```powershell
aws ecr get-login-password --region sa-east-1 --profile tracker-ecr-pull |
  ssh ubuntu@IP_DA_VPS 'sudo /usr/local/sbin/tracker-update-container 987653905830.dkr.ecr.sa-east-1.amazonaws.com/tracker-bot@sha256:DIGEST'
```

Acrescente os parâmetros de chave/certificado do seu acesso. O script recusa outro repositório, exige os dados e o serviço nativo inativo, baixa a imagem, apaga o token temporário em `/run`, valida o Compose e preserva metadados anteriores antes de recriar o container. Confira o resultado antes de repetir uma operação que falhou.

## Validação e recuperação

```sh
sudo docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml config --quiet
sudo docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml ps
sudo docker inspect tracker-tracker-1 --format '{{.State.Status}} {{.RestartCount}}'
sudo docker stats --no-stream tracker-tracker-1
```

Logs podem conter QR codes; consulte-os somente em terminal privado. O operador testa `help`, `contar` e uma consulta de leitura ao agente; em grupos, utiliza `!tracker`. Não use comandos de gravação na validação.

`tooling/verify-container.mjs`, executado com `sudo node` no host Linux, valida a imagem com rede desativada e SQLite temporário. `TRACKER_TEST_IMAGE` permite escolher outra imagem. No deploy inicial passaram tipos, lint, build, 293 testes Vitest e os testes isolados do container. O `format:check` global já falhava antes da alteração por 198 arquivos fora do padrão; a implantação não reformata o repositório inteiro.

Para parar, execute `sudo docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml stop`. Para rollback, pare a execução atual, confira `/etc/tracker/deploy.previous.env` e recrie o serviço com esse arquivo e `--pull never`. Se a imagem não estiver local, autentique e baixe-a antes. Preserve o SQLite e a sessão mais recentes: restaurar automaticamente um banco antigo pode perder a intenção de uma escrita já realizada no Sheets.

Nunca execute cópias local e remota simultaneamente. Não use limpeza global do Docker ou exclusão de volumes como atualização. Preserve os dados e os backups antes de excluir a VPS. Atualizações do Node.js devem manter `.node-version` e o argumento de build sincronizados.

Para testar localmente depois de operar na VPS, prefira um vínculo exclusivo:
configure `WHATSAPP_AUTH_DIR=./data/whatsapp-local` no `.env` local e vincule pelo
QR code. A sessão copiada anteriormente para a VPS pode estar desatualizada no
computador: as chaves mudam durante o uso e parar o container não as sincroniza.
Não reutilize essa cópia antiga nem sobrescreva a sessão atual sem backup. Se
precisar transferir o mesmo vínculo, pare as duas instâncias e transfira o estado
mais recente de forma consistente, incluindo SQLite e sessão WhatsApp. Mantenha
somente uma instância atendendo o grupo durante o teste, mesmo com vínculos distintos.
