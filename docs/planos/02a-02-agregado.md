# 2A.2 — Modelar rascunhos e propostas por conversa

[Índice e regras de entrega](./README.md) · Entrega 2A

**Pré-requisito** — [2A.1 · Preparar o Memcached e os índices](./02a-01-cache.md)

Fazer de `ChangeProposal` a raiz da discussão desde a coleta parcial até o resultado da gravação. Preservar `JobApplication` como única raiz do acompanhamento.

## Pontos de entrada

- [change-proposal.ts](../../src/domain/change-proposals/change-proposal.ts)
- [proposal-values.ts](../../src/domain/change-proposals/proposal-values.ts)
- [change-proposal-factory.ts](../../src/domain/change-proposals/factories/change-proposal-factory.ts)
- [ichange-proposal-repository.ts](../../src/domain/change-proposals/repositories/ichange-proposal-repository.ts)

## Implementação

- [ ] Modelar snapshots discriminados por estado. Em `Draft`, aceitar dados parciais, ID interno e contexto da conversa, sem código. Não construir uma candidatura inválida para representar campos ausentes.
- [ ] Manter o escopo da planilha separado do JID. Preservar o ID da proposta ao avançar. Permitir várias propostas por JID, inclusive vários rascunhos. Para correções da mesma candidatura preservar `before`, acumular em `after` e manter um único `change`.
- [ ] Exigir dados completos para `Prepared`. Emitir código de seis caracteres único entre propostas ativas da conversa. Substituir o código em correções e recusar o anterior. Nunca reativar uma autorização consumida.
- [ ] Guardar no agregado referências imutáveis e deduplicadas dos trechos enviados, sem SDK ou texto. Reconstituir o estado sem gerar IDs, códigos ou datas novos.
- [ ] Substituir a pendência global por contrato assíncrono que liste por conversa, localize por ID ou código dentro do escopo, salve condicionalmente, localize operações iniciadas e remova a versão correta. Implementar o adapter Memcached e um substituto em memória.
- [ ] Salvar o snapshot completo a cada mudança. Na criação, mudança para outro estado ativo ou emissão de novo código, contar 15 minutos. Ao salvar referências, repetir tentativa ou reiniciar, preservar o vencimento absoluto. Nunca converter prazo vencido em TTL zero.
- [ ] Atualizar consumidores e composição em conjunto com as tarefas 2A.3 e 2A.4. Manter a recuperação manual disponível até a entrega 4.

## Critérios de aceite

- [ ] Com relógio simulado, confirmar que um rascunho incompleto não pode gravar. Uma correção renova somente a proposta afetada.
- [ ] Reidratar os quatro estados ativos após reinício. Um registro expirado não autoriza uma operação, mesmo se encontrado por índice.
- [ ] Alterar status e depois região resulta em uma proposta com ambos os campos, o estado inicial intacto e somente o último código válido. Duas confirmações concorrentes consomem a autorização uma vez.

## Ciclo de vida

| Estado    | Saída e efeito                                                                                                                                                 |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draft     | Completar, cancelar ou expirar                                                                                                                                 |
| Prepared  | Corrigir, cancelar, expirar ou validar o código e iniciar Applying                                                                                             |
| Applying  | Verificar a escrita e concluir ou passar a Uncertain                                                                                                           |
| Uncertain | Reconciliar antes de qualquer outra escrita e terminar ao obter resultado ou esgotar as tentativas                                                             |
| Encerrado | Sucesso, falha final, cancelamento ou expiração retiram o snapshot e os índices correspondentes. Separar as referências necessárias à limpeza antes da remoção |

Se o agregado expirar durante uma execução, não recriar a autorização nem iniciar uma segunda execução por falta do registro.

---

**Próxima tarefa** — [2A.3 · Integrar propostas, comandos e ferramentas](./02a-03-fluxos.md)
