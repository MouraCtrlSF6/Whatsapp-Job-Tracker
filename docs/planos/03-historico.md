# 03 — Eliminar o histórico local

[Índice e regras de entrega](./README.md) · Entrega 3

**Pré-requisito** — [2B.3 · Disparar a renovação pela rede privada](./02b-03-agendamento.md)

Eliminar o histórico conversacional do SQLite e retirar o código de montagem e persistência de turnos locais. As sessões remotas já devem estar ativas.

## Pontos de entrada

- [sqlite-state.ts](../../src/infrastructure/persistence/sqlite/sqlite-state.ts)
- [process-message-service.ts](../../src/application/service/message-processor/process-message-service.ts)
- [conversation-handler.ts](../../src/application/handlers/conversation/conversation-handler.ts)
- [dependencies.test.ts](../../tests/architecture/dependencies.test.ts)

## Implementação

- [ ] Remover `history()`, `remember()` e a criação de `history`. Retirar HistoryStore, TurnDto e TurnRole após confirmar que os papéis do SDK estão encapsulados na infraestrutura.
- [ ] Eliminar a dependência dos construtores, o campo history de IConversationAgent e as injeções duplicadas de SqliteState. Manter o fechamento único da conexão usada por MessageLedger.
- [ ] Descartar a tabela e os registros de history nos arquivos ativos com remoção idempotente e específica. Não importar mensagens, gerar resumos legados nem reiniciar sessões remotas já válidas. Não tocar no diretório de autenticação ou nos backups.
- [ ] Adaptar fakes, fixtures, testes de composição, processamento, conversação, persistência, limpeza e integração. Remover as exceções de arquitetura exclusivas de HistoryStore e atualizar documentação de retenção.
- [ ] Manter `messages` e a reentrega existente até a tarefa 5.1. Preservar a filtragem de eventos históricos do WhatsApp, que tem finalidade independente.

## Critérios de aceite

- [ ] Abrir SQLite temporário com as duas tabelas e dados fictícios. Verificar que history desaparece, messages permanece funcional e a segunda abertura não recria history.
- [ ] Iniciar do zero sem criar a tabela. Intercalar duas conversas, reiniciar e verificar que a continuidade depende apenas das respectivas sessões remotas.
- [ ] Garantir que histórico legado não aparece em requisições, logs ou resumos. Validar autorização, limpeza e deduplicação na versão intermediária.

**Saída da entrega 3.** Conferir o diff de dependências e o resultado de `npm run check`. A remoção dos dados antigos é irreversível no banco atualizado.

---

**Próxima tarefa** — [4.1 · Definir tentativas, prazos e resultados](./04-01-politica.md)
