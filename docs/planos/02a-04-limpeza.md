# 2A.4 — Vincular mensagens à proposta e concluir a transição

[Índice e regras de entrega](./README.md) · Entrega 2A

**Pré-requisito** — [2A.3 · Integrar propostas, comandos e ferramentas](./02a-03-fluxos.md)

Limpar as mensagens intermediárias de cada proposta concluída e retirar a persistência independente do fluxo de limpeza.

## Pontos de entrada

- [bot-reply.ts](../../src/application/dtos/bot-reply.ts)
- [message-cleanup-service.ts](../../src/application/service/message-cleanup-service/message-cleanup-service.ts)
- [sqlite-message-cleanup-store.ts](../../src/infrastructure/persistence/sqlite/sqlite-message-cleanup-store.ts)
- [whatsapp-service.ts](../../src/infrastructure/services/whatsapp/whatsapp-service.ts)
- [message-cleanup.test.ts](../../tests/application/services/message-cleanup.test.ts)

A tarefa 2A.2 já usa Memcached como repositório de propostas por conversa. Até a
transição de limpeza, seus vínculos continuam no `SqliteMessageCleanupStore` e o
fluxo permanece global.

## Implementação

- [ ] Permitir uma sequência ordenada de respostas por entrada. Cada mensagem relacionada a uma proposta identifica exatamente uma proposta. Separar opções de esclarecimento e respostas de pedidos múltiplos antes de fragmentar textos longos.
- [ ] Capturar no envio as chaves reais dos trechos desde Draft. Verificar JID, origem do bot e associação antes de registrar no agregado. Ignorar chaves ausentes, inválidas ou alheias. Não confiar só em `fromMe` para identificar mensagens automáticas.
- [ ] Manter as referências nas correções. Ao verificar o sucesso da gravação, separar em memória as chaves necessárias antes de remover o snapshot terminal. Nunca anexar a resposta final à lista de exclusão.
- [ ] O agente identifica o fluxo. A aplicação coordena o envio e a exclusão via adaptador do WhatsApp, sem conceder ao modelo poder de excluir mensagens arbitrárias. Preservar a espera pelo envio completo e, na etapa 4.4, exigir SERVER_ACK de todos os trechos finais.
- [ ] Desativar `MessageCleanupStore` e seu adapter SQLite. Preservar o ledger e o histórico até as respectivas entregas. Remover dependências exclusivas, ajustar DI e testes.
- [ ] Antes da troca, resolver escritas em Applying ou Uncertain com a versão anterior. Descartar pendências globais sem confirmação e seus vínculos de limpeza. Não migrar códigos antigos nem inferir JIDs.

## Critérios de aceite

- [ ] Uma entrada gera respostas para duas propostas. Após concluir a primeira, somente os trechos intermediários dela são excluídos. Preservar consultas, mensagens manuais e confirmação final.
- [ ] Simular expiração, cancelamento, falha no último trecho, chave inválida, falha em uma exclusão e evento duplicado. Nenhum desses casos pode repetir a gravação.
- [ ] Validar a troca usando SQLite temporário. Código global antigo não funciona na nova versão. O cadastro novo funciona e as candidaturas anteriores permanecem intactas.

**Saída da entrega 2A.** Executar os testes integrados de autorização, proposta, cache e limpeza. Não publicar um intervalo em que o bot leia propostas de dois repositórios.

---

**Próxima tarefa** — [2B.1 · Integrar o agente com sessões por JID](./02b-01-agente.md)
