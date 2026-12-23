# Tracker: Docker, Git SSH, ECR e Lightsail

## Imagem e aplicação

A imagem contém Node.js 22.23.5, Git 2.40.0, OpenSSL CLI 1.1.1t, cliente SSH e os scripts de inicialização. As ferramentas Git/OpenSSL são compiladas de arquivos oficiais com SHA-256 fixado. O OpenSSL CLI permanece separado das bibliotecas do sistema e do Node. A conta `node` usa `1000:1000`; a conta `tracker` usa `999:988`, compatível com a VPS registrada. A entrada de usuário é necessária ao cliente SSH. Outro UID/GID de serviço exige construir a imagem com os argumentos `TRACKER_UID` e `TRACKER_GID` correspondentes.

As fontes, dependências e compilados do Tracker são obtidos na primeira preparação de `git@github.com:MouraCtrlSF6/Whatsapp-Job-Tracker.git`, branch `master`. O runtime confere `.node-version`, executa `npm ci --include=dev`, build e prune de desenvolvimento, e registra o commit em `/app/current/.tracker-revision`. Reiniciar ou recriar o container reutiliza essa preparação, sem Git ou npm.

O digest ECR identifica as ferramentas; o commit registrado identifica a aplicação. Alterações locais ainda não enviadas à `master` não são baixadas pelo container. Publicar a imagem não publica o código no Git.

## Sequência da implantação

1. A imagem é construída e validada no Docker local. A suíte usa repositório e dados fictícios, sem rede. A preparação SSH real é verificada separadamente, sem iniciar o bot.
2. Após aprovação, a imagem local validada é publicada no ECR por tag imutável. O digest é registrado.
3. Após outra aprovação, o administrador instala o Compose e os scripts na VPS e disponibiliza a chave SSH e um `known_hosts` previamente validado.
4. O bot é parado e os dados e a configuração recebem backup protegido. A imagem é baixada pelo digest usando token ECR temporário.
5. O código é preparado com `prepare`, mantendo o bot parado. O serviço é iniciado somente após essa preparação terminar com sucesso.
6. Os logs, a conexão WhatsApp, o commit e o estado do container são conferidos. A exceção SSH temporária é removida, preservando `lightsail-connect`.

Conta: `987653905830`; VPS `Bots`, zona `sa-east-1a`; ECR `987653905830.dkr.ecr.sa-east-1.amazonaws.com/tracker-bot`. Em 11/12/2026 foi implantada a imagem `release-tools-20261211T184116Z-bb997009da2d-dirty`, digest `sha256:049d73c2c8f1377db31f11419799355e901d71727e0ee8b57ab5846906fef4eb`, com o código da `master` no commit `44c3fde52388bdb239ff9d6ffaf584a6fbeff135`. Foram confirmados inicialização, conexão WhatsApp e zero reinícios após a troca. Os hashes do ambiente e da credencial Google foram preservados. O backup anterior à troca está em `/var/backups/tracker/tools-20261211T184116Z`, com dados, configuração, Compose e atualizador antigos, restrito a root. A imagem anterior era `sha256:c643e18b001248d320b3174412cc43c7eb63ba475d9ace84229c9300a506339b`.

## Persistência e configuração

| Host da VPS                                | Container / finalidade                                      |
| ------------------------------------------ | ----------------------------------------------------------- |
| `/var/lib/tracker-runtime`                 | `/app`: releases, dependências, compilados e cache npm      |
| `/var/lib/tracker`                         | `/var/lib/tracker`: SQLite, sessão WhatsApp e trava         |
| `/etc/tracker/tracker.env`                 | Configuração carregada pelo Compose                         |
| `/etc/tracker/google-service-account.json` | `/run/secrets/google-service-account.json`, somente leitura |
| `/etc/tracker/git/tracker`                 | `/run/secrets/tracker-git-key`, somente leitura             |
| `/etc/tracker/git/known_hosts`             | `/run/secrets/tracker-git-known-hosts`, somente leitura     |
| `/etc/tracker/deploy.env`                  | Digest e UID/GID para o Compose                             |

O código usa um bind mount separado dos dados. Ambos sobrevivem à recriação do container. Os caminhos podem ser configurados com as variáveis de `deploy/compose.env.example`; esse exemplo não contém segredos. Na VPS, utilize `id -u tracker` e `id -g tracker`, não os IDs do computador local.

Com a chave e o `known_hosts` já transferidos por canal privado, o administrador prepara os caminhos:

```sh
sudo install -d -o tracker -g tracker -m 0700 /var/lib/tracker-runtime
sudo install -d -o root -g tracker -m 0750 /etc/tracker/git
sudo chown root:tracker /etc/tracker/git/tracker /etc/tracker/git/known_hosts
sudo chmod 0640 /etc/tracker/git/tracker /etc/tracker/git/known_hosts
```

O usuário do serviço precisa ler esses arquivos. Na preparação, o runtime copia a chave para `/tmp` em memória e aplica `0600`; a cópia é removida ao terminar. A chave original não é modificada. A verificação SSH é estrita, usa apenas a identidade fornecida e não aceita hosts automaticamente. Nenhuma chave entra na imagem, no Git ou nos logs.

O arquivo do bot continua externo, com escape da interpolação do Compose. SQLite, sessão e credencial Google mantêm seus caminhos anteriores. Use `docker compose config --quiet`; a configuração completa pode revelar segredos do bot.

O Compose mantém usuário sem root, root filesystem somente leitura, capabilities removidas, `no-new-privileges`, `init`, reinício `unless-stopped`, encerramento de 120 segundos e logs limitados. Somente `/app`, os dados e o tmpfs `/tmp` recebem escritas. Não há portas publicadas nem socket Docker montado.

O Memcached usa uma rede interna compartilhada com o bot. A comunicação é via TCP, com UDP desativado. O Compose configura `MEMCACHED_HOST=memcached`, `MEMCACHED_PORT=11211`, `MEMCACHED_TIMEOUT_MS=3000` e `CACHE_ENVIRONMENT=production`. O cache é volátil. Reiniciar o Memcached descarta os itens.

Os limites iniciais são 64 MiB para itens e 96 MiB para o container inteiro.
Antes da implantação, confira se a memória disponível na VPS comporta esse
consumo com margem para o bot, o sistema e o Docker.

O entrypoint mantém `flock` exclusivo em `/var/lib/tracker/container.lock` durante preparação, atualização e execução. Uma segunda cópia retorna código 75. Processos nativos e o bot local devem estar desligados antes de transferir a mesma sessão ou operar o mesmo grupo. Não remova a trava externa.

## Validação local

```powershell
npm run typecheck
npm test
npm run build
docker build --platform linux/amd64 -t tracker-bot:deployment .
$env:TRACKER_TEST_IMAGE = 'tracker-bot:deployment'
node tooling/verify-container.mjs
./tooling/fixtures/publish-check.ps1
```

O verificador funciona no Windows e no Linux com Docker disponível. Ele cria somente containers e volumes temporários com nomes próprios, removidos ao final. Verifica ferramentas e isolamento da imagem, preparação em Git local fictício, atualização segura, falhas, SQLite, exclusividade, SIGTERM, queda e recriação. O fluxo administrativo é exercitado com Docker e systemctl simulados dentro de outro container. Não conecta ao WhatsApp, OpenAI ou Sheets e não usa a chave real.

Para preparação SSH real pelo Compose, copie `deploy/compose.env.example` para um arquivo ignorado em `secrets/` e ajuste os caminhos para diretórios novos de teste. Use UID/GID 1000, a imagem local e a chave `C:/Users/Lucas Moura/.ssh/tracker`, com o `known_hosts` local validado. Disponibilize um arquivo de ambiente vazio e uma credencial Google fictícia `{}`; use somente a ação `prepare`:

```powershell
docker compose -p tracker-local --env-file secrets/compose-local.env config --quiet
docker compose -p tracker-local --env-file secrets/compose-local.env run --rm --no-deps tracker prepare
```

Não use `up` com essa configuração fictícia. A preparação instala dependências e precisa de espaço livre. Em 11/12/2026, a preparação em bind mount Windows inicialmente falhou com EIO quando o C: tinha cerca de 76 MiB livres. Após o espaço voltar a ficar disponível, a preparação do zero pelo Compose passou. O checkout SSH, a instalação e o build também passaram com a identidade de produção `999:988`, em volumes locais novos. O commit real da `master`, `44c3fde52388bdb239ff9d6ffaf584a6fbeff135`, passou em tipos, build e 312 testes dentro do container, sem rede. O checkout local passou em tipos, build e 332 testes. A formatação global apontou 155 arquivos fora do padrão, sem ocorrências entre os arquivos modificados nesta tarefa.

## Publicar a imagem aprovada

As funções existentes `TrackerEcrPublish` e `TrackerEcrPull` usam sessões temporárias na conta Tracker. A primeira publica no repositório; a segunda baixa dele. `ecr:GetAuthorizationToken` exige recurso `*`; as operações de imagem ficam restritas ao repositório. Não coloque access keys AWS na VPS.

Após aprovação da publicação, use o perfil local correspondente e a imagem já validada:

```powershell
./deploy/publish-image.ps1 -Profile tracker-ecr-publish -LocalImage tracker-bot:deployment
```

`-LocalImage` publica a imagem existente, sem reconstruí-la. Sem essa opção o script constrói uma nova imagem, que deve passar novamente pela validação. As tags padrão são `release-tools-<UTC>-<revisão-das-ferramentas>`, com sufixo `dirty` quando houver alterações locais. O script retorna o digest confirmado no ECR e descarta a autenticação temporária.

Uma imagem exportada por outro Engine pode ser publicada com `-ImageArchive` e `-CranePath`, em vez de `-LocalImage`. Nunca use `latest`. A limpeza existente por `prune-images.ps1` deve proteger os digests ativo e anterior; ela não gerencia os releases de código em `/app`.

## Atualizar a imagem na VPS

Após aprovação da VPS, disponibilize `compose.yaml` em `/opt/tracker/compose.yaml`, `deploy/update-container.sh` como `/usr/local/sbin/tracker-update-container` e `deploy/update-code.sh` como `/usr/local/sbin/tracker-update-code`, scripts executáveis pertencentes a root. Preserve configuração e dados existentes, com backup e bot parado. O serviço nativo `tracker.service` permanece desabilitado.

```powershell
aws ecr get-login-password --region sa-east-1 --profile tracker-ecr-pull |
  ssh ubuntu@IP_DA_VPS 'sudo /usr/local/sbin/tracker-update-container 987653905830.dkr.ecr.sa-east-1.amazonaws.com/tracker-bot@sha256:DIGEST_APROVADO'
```

Acrescente os parâmetros privados de SSH. O script administrativo valida o repositório e o digest, exige os arquivos persistentes e SSH, baixa a imagem do bot e descarta o token do ECR. Se a imagem fixa do Memcached estiver ausente, o script também a baixa. Em seguida para o bot, executa `prepare`, aguarda a verificação de saúde do Memcached e só então salva os metadados e inicia o bot. A imagem nova reutiliza o código já preparado; atualizar a imagem não busca automaticamente a `master`.

Se a preparação falhar, o bot fica parado e os metadados ativos anteriores são mantidos. Inspecione a causa antes de repetir. A primeira adoção desse fluxo cria `/app/current`; imagens antigas com código embutido continuam identificadas pelos metadados anteriores.

## Atualizar somente o código

Registre o alvo atual para eventual recuperação:

```sh
sudo readlink /var/lib/tracker-runtime/current
```

Pare o bot, prepare a nova `master` e reinicie somente se a atualização passar:

```sh
sudo /usr/local/sbin/tracker-update-code
```

`update` instala e compila em um diretório separado, registra o commit e troca o symlink `current` por rename atômico no mesmo armazenamento. A versão anterior é preservada. Repetir o mesmo commit cria uma preparação independente. Falhas de SSH, versão do Node, instalação ou build mantêm o código ativo anterior e não iniciam o bot. A atualização de código reinicia somente o bot e preserva os itens em memória no Memcached. Não há migração de dados automática.

## Conferência e recuperação

Use `ps` para verificar a saúde do Memcached. Consulte apenas os contadores de
expulsões e saturação de conexões para acompanhá-los ao longo do tempo.

```sh
sudo docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml exec -T memcached \
  sh -c "printf 'stats\r\nquit\r\n' | nc -w 2 127.0.0.1 11211 | grep -E '^STAT (evictions|listen_disabled_num) '"
```

Um aumento em `evictions` indica itens expulsos para liberar espaço. Um aumento
em `listen_disabled_num` indica que o servidor atingiu o limite de conexões. Se a
sondagem falhar, confira a saúde do serviço no Compose.

```sh
sudo docker compose --env-file /etc/tracker/deploy.env -f /opt/tracker/compose.yaml ps
sudo docker inspect tracker-tracker-1 --format '{{.State.Status}} {{.RestartCount}}'
sudo cat /var/lib/tracker-runtime/current/.tracker-revision
sudo docker logs --tail 100 tracker-tracker-1
```

Logs podem conter QR codes: consulte-os em terminal privado. Após uma implantação, confira inicialização e conexão WhatsApp; o operador pode testar comandos de leitura. Testes isolados não comprovam essa integração real.

Para recuperar código, pare o bot, confira o release anterior anotado e substitua `current` por um symlink temporário seguido de `mv -Tf`, no mesmo diretório. Reinicie somente após conferir o alvo. Para recuperar a imagem, confira `/etc/tracker/deploy.previous.env` e use seu digest com o código compatível. Não restaure automaticamente SQLite ou sessão antigos: isso pode perder intenções de gravação e chaves recentes.

Para transferência inicial de dados, `tooling/stage-runtime.mjs` exige bot local parado, pasta nova em `secrets/`, backup consistente e validação de compatibilidade. Nunca use limpeza global do Docker, exclusão de volumes ou remoção automática de releases como atualização.
