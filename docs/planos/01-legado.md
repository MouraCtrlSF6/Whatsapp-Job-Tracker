# 01 — Remover o migrador e a compatibilidade legada

[Índice e regras de entrega](./README.md) · Entrega 1

**Pré-requisito** — Início da sequência

Descontinuar a conversão das abas antigas, que nunca receberam candidaturas reais. O bot continua operando sobre uma aba de oito colunas. Esta entrega ainda usa SQLite.

## Pontos de entrada

- [migrate-aggregates.ts](../../src/shared-kernel/migrate-aggregates.ts)
- [migrations](../../src/infrastructure/persistence/migrations)
- [sqlite-change-proposal-repository.ts](../../src/infrastructure/repositories/sqlite/sqlite-change-proposal-repository.ts)
- [sheet-table.ts](../../src/infrastructure/repositories/sheets/sheet-table.ts)
- [stage-runtime.mjs](../../tooling/stage-runtime.mjs)

## Implementação

- [ ] Rastrear importações e testes de `migrate:aggregates`. Remover o script do pacote, a entrada de linha de comando, o diário, leitores, conversores, destino e contratos exclusivos de migração.
- [ ] Retirar a leitura de `settings.pending`, a criação de `settings` se não tiver consumidores e o tratamento especial de v1. Manter a validação de versão 2, o payload `change` singular e a rejeição genérica de versões desconhecidas.
- [ ] Substituir mensagens que mandam executar uma migração indisponível por orientações sobre nomes, ordem e quantidade de colunas. Preservar normalização, IDs, zeros à esquerda e representações de região, status e consultoria.
- [ ] Eliminar testes exclusivos da ferramenta e migrar para os adaptadores ativos qualquer cobertura compartilhada. Atualizar README, ajuda, AGENTS.md, referências de arquitetura, documentação de testes e instruções de deploy. Remover apenas dependências comprovadamente exclusivas.
- [ ] Revisar a preparação do ambiente para que não dependa do diário. Preservar verificações de sessão, backup e dados ainda utilizados.

## Critérios de aceite

- [ ] Inicialização simulada aceita os cabeçalhos PT e EN de oito colunas. Sete colunas, IDs ausentes ou duplicados continuam sendo rejeitados.
- [ ] Abrir um banco temporário anterior, ler uma pendência v2 e rejeitar uma versão desconhecida. Nenhum registro antigo é apagado ao iniciar.
- [ ] Executar `npm run check` e conferir que nenhum comando ativo ou instrução operacional ainda depende do migrador.

**Limite da entrega.** Não rodar a migração, converter a planilha ou apagar o banco. A retirada física do histórico e do ledger ocorre nas etapas 3 e 5.

---

**Próxima tarefa** — [2A.1 · Preparar o Memcached e os índices](./02a-01-cache.md)
