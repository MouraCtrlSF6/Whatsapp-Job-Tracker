# 5.2 — Retirar o SQLite e preservar a exclusividade do processo

[Índice e regras de entrega](./README.md) · Entrega 5

**Pré-requisito** — [5.1 · Deduplicar por chave no Memcached](./05-01-idempotencia.md)

Encerrar a dependência operacional do SQLite sem perder a sessão do WhatsApp ou permitir dois processos sobre o mesmo diretório de autenticação.

## Pontos de entrada

- [bot.ts](../../src/api/bot.ts)
- [process-lock.ts](../../src/shared-kernel/process-lock.ts)
- [list-whatsapp-groups.ts](../../src/shared-kernel/list-whatsapp-groups.ts)
- [config.ts](../../src/shared-kernel/config.ts)
- [verify-container.mjs](../../tooling/verify-container.mjs)
- [README.md](../../deploy/README.md)

## Implementação

- [ ] Usar a mesma localização de lock para o bot e `npm run whatsapp:groups`, derivada da sessão configurada. Manter criação exclusiva, validação de host e PID, recuperação de lock obsoleto e liberação segura. Evitar remover arquivos de autenticação.
- [ ] Remover SqliteState, adapters e inicialização remanescentes, imports de node:sqlite, DATABASE_PATH, configurações de exemplo, disposers e testes exclusivos da implementação antiga. Preservar testes de comportamento e dependências.
- [ ] Revisar Compose, Dockerfile, preparação e transferência do ambiente, fixtures e scripts de deploy. Preservar o volume de autenticação, permissões e bloqueio. Separar o ciclo do cache dos deploys de código.
- [ ] Tratar os dados descartados das etapas anteriores de forma restrita ao armazenamento identificado do bot. Não excluir volumes, backups, diretórios compartilhados ou dados de outras aplicações. Não introduzir importação de chaves antigas.
- [ ] Sincronizar documentação de arquitetura e operação com os novos contratos. Descrever expiração, perda de cache, falha de confirmação de envio, ativação da rotina e reversão de versão.

## Critérios de aceite

- [ ] Iniciar com dados fictícios e sem DATABASE_PATH. O bot e o utilitário de grupos não podem abrir a mesma sessão simultaneamente. Verificar erro de inicialização, desligamento normal, sinal de encerramento e lock obsoleto.
- [ ] Demonstrar em ambiente isolado que recriar o bot preserva autenticação e chaves do cache. Simular cache vazio e indisponível como cenários distintos.
- [ ] Executar `npm run check` e as verificações de container com fixtures. Conferir que código ativo, scripts operacionais e variáveis obrigatórias não dependem de SQLite. Nenhum teste se conecta a serviços reais.

**Saída final.** Entregar as evidências por etapa, os desvios encontrados e as verificações de infraestrutura que ainda exigem ambiente autorizado. Reverter código não recupera históricos descartados, chaves antigas ou escritas sem registro.

---

[Voltar ao índice para a validação final](./README.md)
