# 2A.3 — Integrar propostas, comandos e ferramentas

[Índice e regras de entrega](./README.md) · Entrega 2A

**Pré-requisito** — [2A.2 · Modelar rascunhos e propostas por conversa](./02a-02-agregado.md)

Permitir vários pedidos intercalados com autorização e seleção de proposta restritas à conversa. Preparar o contrato para a troca do agente na etapa 2B.

## Pontos de entrada

- [authorize-incoming.ts](../../src/infrastructure/services/whatsapp/authorize-incoming.ts)
- [process-message-service.ts](../../src/application/service/message-processor/process-message-service.ts)
- [conversation-handler.ts](../../src/application/handlers/conversation/conversation-handler.ts)
- [tool-executor.ts](../../src/infrastructure/services/openai/agents/conversation/tools/tool-executor.ts)

A tarefa 2A.2 já passa o JID de destino autorizado aos handlers, aos comandos
de status e às ferramentas existentes. A validação do participante antecede
essa propagação no modo grupo. Qualquer autorizado do grupo pode agir sobre as
propostas desse grupo. O runtime fornece o JID ao executor de ferramentas.

## Implementação

- [ ] Adaptar `iniciar_proposta` para criar ou continuar um Draft pelo ID interno da conversa. Expor consulta das propostas vigentes com dados mínimos para identificação. Em caso de referência ambígua, apresentar uma opção por mensagem e aguardar esclarecimento.
- [ ] Separar correções de novos pedidos. Para uma única proposta aplicável, aceitar cancelamento ou correção sem código. Se várias Prepared forem plausíveis, solicitar o código. Em Draft ambíguo, esclarecer por contexto. Não escolher automaticamente a mais recente.
- [ ] Exigir `confirmar CÓDIGO` sempre. Verificar código, validade, escopo, versão, estado anterior da planilha e duplicidade. Persistir Applying com código consumido antes da escrita. Preservar a decisão de negócio no handler, fora do alcance das ferramentas do modelo.
- [ ] Durante a transição, direcionar a reconciliação e o encerramento existentes à proposta correta. Uma pendência não pode bloquear pedidos independentes. Impedir que uma segunda proposta aplique dados desatualizados à mesma candidatura.
- [ ] Adequar a apresentação e a ajuda aos novos fluxos de seleção. Atualizar os mappers e testes de arquitetura conforme necessário. Enquanto o agente antigo estiver ativo, impedir que o histórico global de outro JID seja enviado como contexto.

## Critérios de aceite

- [ ] Criar duas pendências em A e uma em B. Tentar confirmar o código de A em B sem revelar dados. Confirmar em A e comprovar que as demais continuam ativas.
- [ ] Intercalar dois rascunhos e uma resposta ambígua. Nenhum é alterado até a identificação. Testar correções, cancelamento e expiração individuais.
- [ ] Dois participantes autorizados do grupo colaboram. Um terceiro sem autorização não consegue confirmar nem consultar propostas. Confirmação concorrente em outra conversa revalida a planilha.

**Transição entre agentes.** Usar os rascunhos consultáveis para continuar o preenchimento na versão intermediária. Não atribuir a uma conversa as mensagens globais já armazenadas. O fluxo de consultas independentes continua disponível.

---

**Próxima tarefa** — [2A.4 · Vincular mensagens à proposta e concluir a transição](./02a-04-limpeza.md)
