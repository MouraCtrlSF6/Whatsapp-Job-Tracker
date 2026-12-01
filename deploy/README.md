# Hospedagem do Tracker no Lightsail

## VPS preparada

| Configuração | Valor                                                        |
| ------------ | ------------------------------------------------------------ |
| Conta        | `987653905830`                                               |
| Organização  | `o-bvw7dqdead`                                               |
| Instância    | `tracker-bot`                                                |
| Zona         | `sa-east-1a`                                                 |
| Imagem       | Ubuntu 24.04 LTS (`ubuntu_24_04`)                            |
| Plano        | `micro_3_1`: 1 GB de RAM, 40 GB SSD e 1 TB de tráfego        |
| Preço base   | US$ 7/mês, antes de impostos, excedentes e serviços externos |

Abra a instância no [console Lightsail](https://lightsail.aws.amazon.com/ls/webapp/sa-east-1/instances/tracker-bot/connect) e use o SSH do navegador. O IPv4 é automático: confira o endereço no console antes de conectar, pois pode mudar depois de parar e iniciar a instância.

O firewall final permite somente TCP 22 pela origem `lightsail-connect`, usada pelo SSH do console. O bot usa conexões de saída; não precisa de portas HTTP ou HTTPS abertas. Acesso por SSH/SCP externo exige liberar temporariamente somente o IP público do operador (`/32`), usando uma chave válida, e remover essa regra ao terminar. Não abra SSH para `0.0.0.0/0` ou `::/0`.

O script [lightsail-bootstrap.sh](lightsail-bootstrap.sh) prepara Node.js na versão de `.node-version`, npm, Git, certificados, atualizações, swap de 1 GiB, limite de 100 MiB para o journal e o serviço `tracker.service`. O payload usa um invólucro Bash explícito porque o Lightsail pode executar o launch script com `sh`. O download do Node.js é validado com o SHA-256 publicado na distribuição oficial. Ao atualizar `.node-version`, ajuste também `NODE_VERSION` no script.

O bootstrap não instala o bot nem transfere segredos. O serviço permanece parado e desabilitado; falta de aplicação ou configuração impede sua inicialização. Use uma única réplica e não execute novamente o bootstrap em um servidor ativo: ele é destinado à preparação inicial.

| Caminho                               | Uso                                                      | Permissões                                        |
| ------------------------------------- | -------------------------------------------------------- | ------------------------------------------------- |
| `/opt/tracker`                        | Aplicação e dependências, somente leitura para o serviço | `root:tracker`, `0750`                            |
| `/etc/tracker`                        | Configuração e credenciais                               | Diretório `root:tracker`, `0750`; arquivos `0640` |
| `/var/lib/tracker`                    | SQLite e sessão do WhatsApp                              | `tracker:tracker`, `0700`                         |
| `/etc/systemd/system/tracker.service` | Unidade systemd                                          | Serviço executa como `tracker`, sem sudo          |

O serviço usa `NODE_ENV=production`, reinício após falha com intervalo de 10 segundos, até cinco tentativas em cinco minutos e encerramento por `SIGTERM` com prazo de 120 segundos. O sistema de arquivos fica protegido contra escrita, exceto `/var/lib/tracker`; `/tmp` e `/var/tmp` também ficam somente para leitura.

## Publicação posterior da aplicação

Execute os comandos de desenvolvimento no checkout revisado, com a versão de Node.js indicada no projeto:

```sh
npm ci
npm run check
```

Transfira somente os fontes necessários ao build, `package.json`, `package-lock.json` e as configurações TypeScript para um diretório de staging do usuário administrador. Não inclua `.git`, `.env`, `secrets`, `data` ou `node_modules` do Windows. Instale e compile no Linux, como usuário sem privilégios:

```sh
npm ci
npm run build
npm prune --omit=dev
```

Com o serviço parado, publique `dist`, `node_modules`, `package.json` e `package-lock.json` em `/opt/tracker`. Para uma atualização, preserve uma cópia protegida da versão anterior e substitua completamente os diretórios `dist` e `node_modules`, evitando misturar versões. Aplique proprietário `root:tracker`, leitura e execução de diretórios para o grupo e nenhuma permissão para outros usuários. Não permita que o usuário `tracker` modifique o código.

## Configuração e migração dos dados

1. Pare o bot no computador de origem e confirme que não existe outro processo usando o banco ou a sessão. Resolva pendências de gravações incertas antes da migração, sempre que possível.
2. No servidor, copie `/etc/tracker/tracker.env.example` para `/etc/tracker/tracker.env` e preencha os valores a partir da configuração autorizada. Preserve números autorizados, modelo, modo do WhatsApp, grupo e planilha. Não imprima segredos no terminal ou nos logs.
3. Transfira a credencial Google para `/etc/tracker/google-service-account.json`. Ambos os arquivos devem pertencer a `root:tracker`, com modo `0640`.
4. Configure estes caminhos absolutos no arquivo de ambiente:

```dotenv
GOOGLE_APPLICATION_CREDENTIALS=/etc/tracker/google-service-account.json
DATABASE_PATH=/var/lib/tracker/bot.sqlite
WHATSAPP_AUTH_DIR=/var/lib/tracker/whatsapp
```

5. Com o bot de origem desligado, transfira o banco e eventuais arquivos `-wal` e `-shm` remanescentes juntos, além do diretório de sessão do WhatsApp. Outra opção é gerar um backup consistente pelo SQLite. Não copie apenas o arquivo principal durante uma gravação e não transfira o arquivo `.lock` do host antigo.
6. Aplique proprietário `tracker:tracker` nos dados; use modo `0700` nos diretórios e `0600` nos arquivos. O estado contém dados pessoais e credenciais da sessão. Mantenha cópias protegidas para recuperação.
7. Se não houver sessão válida, faça a vinculação posteriormente. O QR de autenticação é sensível e pode aparecer no journal durante essa etapa; restrinja o acesso e não o publique.

A busca paga permanece desativada no exemplo (`LINK_WEB_SEARCH_ENABLED=false`). O serviço não usa o diretório de trabalho para carregar um `.env`: mantenha a configuração em `/etc/tracker/tracker.env`, sem duplicá-la em `/opt/tracker`.

## Ativação e operação

Somente depois da instalação, configuração e migração, com o bot de origem desligado:

```sh
sudo systemd-analyze verify /etc/systemd/system/tracker.service
sudo systemctl start tracker.service
sudo systemctl status tracker.service --no-pager
sudo journalctl -u tracker.service -n 100 --no-pager
```

Confirme o acesso ao Sheets e a conexão WhatsApp. Um teste de leitura pode usar `help` ou `contar`, sem alterar a planilha. A vinculação ou um teste real de mensagem deve fazer parte da etapa posterior de ativação, não da preparação da VPS.

Após confirmar o funcionamento, habilite a inicialização automática:

```sh
sudo systemctl enable tracker.service
```

Para manutenção, use `sudo systemctl stop tracker.service`. Aguarde o encerramento antes de copiar dados. Para retomar, use `sudo systemctl start tracker.service`. Após corrigir uma falha que tenha atingido o limite de reinícios, execute `sudo systemctl reset-failed tracker.service` antes de iniciar.

Se for preciso voltar à versão anterior, pare o serviço e restaure o código/dependências preservados. Não restaure automaticamente um banco antigo depois de uma escrita no Sheets: isso pode perder o estado de reconciliação de uma operação já executada.

## Verificações do servidor preparado

Na preparação de 30/11/2026, a VPS foi criada com IP automático `54.20.58.234`. Foram confirmados: `cloud-init` concluído sem erros após reboot, checksum do Node.js `22.23.5`, npm `10.9.9`, SQLite em memória executado como usuário `tracker`, swap de 1 GiB, permissões dos diretórios, configuração de journal, validação da unidade systemd e serviço `inactive`/`disabled`. A API confirmou exclusivamente TCP 22 com `cidrListAliases=["lightsail-connect"]`, sem origens IPv4/IPv6 adicionais. Não foram instalados o código do bot, credenciais ou dados pessoais. O bootstrap inicial precisou ser corrigido para execução explícita com Bash; a configuração foi reaplicada na mesma VPS e validada depois da reinicialização.

```sh
sudo cloud-init status --long
sudo cat /var/lib/tracker-provisioning/status.txt
node --version
npm --version
sudo -u tracker node --input-type=module -e 'import { DatabaseSync } from "node:sqlite"; const db = new DatabaseSync(":memory:"); db.close(); console.log("SQLite OK")'
swapon --show
sudo stat -c '%U:%G %a %n' /opt/tracker /etc/tracker /var/lib/tracker
sudo systemd-analyze verify /etc/systemd/system/tracker.service
systemctl is-active tracker.service
systemctl is-enabled tracker.service
```

Antes da instalação da aplicação, os últimos comandos devem retornar `inactive` e `disabled` (seus códigos de saída são diferentes de zero nesse estado). Validações do ambiente não comprovam acesso real à OpenAI, Sheets ou WhatsApp. O disco persiste entre reinícios e paradas, mas excluir a VPS pode excluir os dados: mantenha backups consistentes antes de operações destrutivas.

## Formato do acompanhamento após a unificação

Esta versão usa a aba única `CandidaturasV2` por padrão. Configure
`GOOGLE_APPLICATIONS_SHEET_NAME` no arquivo de ambiente do serviço. O runtime não
usa `GOOGLE_OPPORTUNITIES_SHEET_NAME` nem `GOOGLE_SHEET_NAME`. Antes de ativar,
converta as duas abas anteriores seguindo [a migração no README](../README.md#preparar-ou-migrar-as-abas),
com bot parado, backup e simulação. Resolva propostas ou migrações versão 1 pendentes
no código anterior. A preparação da VPS não executa essa conversão.
