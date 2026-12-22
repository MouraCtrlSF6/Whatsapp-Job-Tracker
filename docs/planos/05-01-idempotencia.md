# 5.1 — Deduplicar por chave no Memcached

[Índice e regras de entrega](./README.md) · Entrega 5

**Pré-requisito** — [4.4 · Confirmar envios por trecho e encerrar falhas](./04-04-whatsapp.md)

Substituir o ledger SQLite por uma reserva exclusiva no Memcached. O registro serve apenas para reconhecer uma mensagem recebida anteriormente.

## Pontos de entrada

- [message-ledger.ts](../../src/infrastructure/persistence/sqlite/message-ledger.ts)
- [process-message-service.ts](../../src/application/service/message-processor/process-message-service.ts)
- [processed-message-dto.ts](../../src/application/dtos/processed-message-dto.ts)
- [process-message-service.test.ts](../../tests/application/services/process-message-service.test.ts)

## Implementação

- [ ] Mover o contrato para uma porta independente de SQLite. Expor uma operação assíncrona de reserva que diferencie nova mensagem, duplicata e indisponibilidade. Adequar injeção, fakes e exceções arquiteturais.
- [ ] Após autorização e antes de qualquer efeito, reservar atomicamente uma chave derivada do escopo da conversa e do ID recebido. Usar inserção exclusiva com marcador mínimo e 24 horas fixas. Evitar a sequência de leitura seguida de gravação sem condição.
- [ ] Ignorar silenciosamente uma chave existente em qualquer fase. Não renovar o TTL, nem remover a chave após falha ou sucesso. Se o resultado da reserva for ambíguo, não processar sem comprovar posse. Interromper se o cache estiver indisponível.
- [ ] Retirar `complete()`, ProcessedMessageDto, armazenamento de texto e reentrega pelo ledger. Acompanhar envios e recibos apenas na memória da execução. A recuperação por proposta permanece independente da chave da mensagem.
- [ ] No corte, descartar os registros antigos sem importar IDs e sem consultar dois armazenamentos. Não limpar o Memcached inteiro. A tarefa 5.2 encerra o uso do arquivo SQLite.

## Critérios de aceite

- [ ] Duas entregas simultâneas da mesma mensagem resultam em uma única execução. Uma nova mensagem com ID diferente e texto igual é aceita.
- [ ] A duplicata não produz resposta durante o processamento, depois do ACK, após falha nem após reinício com chave preservada. Validar o limite de 24 horas com relógio controlado.
- [ ] Testar autorização anterior à reserva, indisponibilidade, perda de resposta da reserva e ausência de conteúdo sensível no cache. A troca não remove sessões ou propostas.

**Limites da garantia.** A chave pode desaparecer por perda do cache. Uma retransmissão anterior à troca pode parecer nova. Uma interrupção entre a reserva e o início do trabalho pode fazer o bot ignorar uma repetição sem ter concluído o pedido. Não prometer execução exatamente uma vez.

---

**Próxima tarefa** — [5.2 · Retirar o SQLite e preservar a exclusividade do processo](./05-02-sqlite.md)
