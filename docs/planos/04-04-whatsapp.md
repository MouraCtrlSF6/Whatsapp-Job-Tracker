# 4.4 — Confirmar envios por trecho e encerrar falhas

[Índice e regras de entrega](./README.md) · Entrega 4

**Pré-requisito** — [4.3 · Recuperar chamadas e turnos da OpenAI](./04-03-openai.md)

Encerrar o envio somente depois de o servidor confirmar todos os trechos. Remover a intervenção manual quando a recuperação automática dos três serviços estiver validada.

## Pontos de entrada

- [whatsapp-service.ts](../../src/infrastructure/services/whatsapp/whatsapp-service.ts)
- [process-message-service.ts](../../src/application/service/message-processor/process-message-service.ts)
- [command-help.ts](../../src/application/handlers/conversation/commands/command-help.ts)
- [whatsapp-service.test.ts](../../tests/infrastructure/services/whatsapp/whatsapp-service.test.ts)

## Implementação

- [ ] Validar no Baileys instalado a origem do SERVER_ACK em privado e grupo. Caracterizar recibos positivos e negativos. Se o evento de alto nível não cobrir ambos, identificar o sinal correlacionável no transporte e isolá-lo no adapter. Não substituir a evidência por retorno de sendMessage.
- [ ] Correlacionar JID e ID de cada trecho. Preparar a escuta antes do envio para capturar confirmação imediata. Limpar listeners e temporizadores após término, reconexão ou encerramento. Não exigir leitura pelo destinatário.
- [ ] Esperar até 10 s por trecho. Ao expirar, consultar o estado observável e considerar recibos tardios. Sem prova de rejeição, não reenviar. Se houver falha transitória comprovada, repetir apenas o trecho afetado conforme 4.1. Não duplicar trechos anteriores.
- [ ] Após confirmação de todos os trechos finais, excluir apenas mensagens vinculadas à proposta concluída. Aplicar aos pedidos de exclusão a mesma regra de não repetir efeito incerto. Falha de limpeza não altera o resultado da gravação.
- [ ] Esgotadas as tentativas de envio, inclusive para um aviso, registrar falha operacional sem conteúdo sensível e encerrar. Não usar fila posterior, outro canal, novo aviso recursivo ou nova chamada de negócio.
- [ ] Com a recuperação validada, retirar `reconciliar` e `encerrar` da interface, aliases aplicáveis, ajuda, instruções, respostas de fallback e composição. Preservar a reconciliação interna. Revisar a transição do ledger antigo para que uma duplicata não reinicie automaticamente um envio terminal.

## Critérios de aceite

- [ ] Simular ACK antes do retorno do envio, atrasado, duplicado, de outro JID e ausente. Simular rejeição no segundo trecho e verificar que o primeiro não volta ao WhatsApp.
- [ ] Em grupos, a confirmação precisa corresponder à mensagem enviada. Não remover a discussão se o último trecho da confirmação falhar.
- [ ] Executar os cenários de Sheets e OpenAI com o transporte simulado. Uma falha no aviso não reabre a operação. Conferir que nenhuma resposta ainda orienta comandos removidos.

**Saída da entrega 4.** Documentar qual evento efetivamente comprova a aceitação em cada modo. Se a integração não conseguir demonstrar essa condição, registrar o bloqueio e não declarar a entrega validada. Os testes não enviam mensagens reais.

---

**Próxima tarefa** — [5.1 · Deduplicar por chave no Memcached](./05-01-idempotencia.md)
