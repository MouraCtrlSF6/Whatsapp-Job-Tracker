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

- [x] Modelar snapshots discriminados por estado. Em `Draft`, aceitar dados parciais, ID interno e contexto da conversa, sem código. Não construir uma candidatura inválida para representar campos ausentes.
- [x] Manter o escopo da planilha separado do JID. Preservar o ID da proposta ao avançar. Permitir várias propostas por JID, inclusive vários rascunhos. Para correções da mesma candidatura preservar `before`, acumular em `after` e manter um único `change`.
- [x] Exigir dados completos para `Prepared`. Emitir código de seis caracteres único entre propostas ativas da conversa. Substituir o código em correções e recusar o anterior. Nunca reativar uma autorização consumida.
- [x] Guardar no agregado referências imutáveis e deduplicadas dos trechos enviados, sem SDK ou texto. Reconstituir o estado sem gerar IDs, códigos ou datas novos.
- [x] Substituir a pendência global por contrato assíncrono que liste por conversa, localize por ID ou código dentro do escopo, salve condicionalmente, localize operações iniciadas e remova a versão correta. Implementar o adapter Memcached e um substituto em memória.
- [x] Salvar o snapshot completo a cada mudança. Na criação, mudança para outro estado ativo ou emissão de novo código, contar 15 minutos. Ao acrescentar uma referência, renovar o prazo da proposta. Ao repetir uma tentativa de persistência ou reconstituir o snapshot, preservar o vencimento absoluto. Nunca converter prazo vencido em TTL zero.
- [x] Usar `Date.now()` em `ProposalExpiration` e controlar o tempo com Vitest nos testes.
- [x] Atualizar os handlers e a composição para usar Memcached. Propagar o JID de destino autorizado aos comandos e às ferramentas existentes. Manter a recuperação manual disponível até a entrega 4.

Os handlers atuais lidam com propostas preparadas e os comandos de recuperação
manual. A integração dos rascunhos aos comandos e ferramentas continua em
[2A.3](./02a-03-fluxos.md). O histórico, o ledger e o fluxo global de limpeza
continuam no SQLite. O vínculo de mensagens ao agregado fica em
[2A.4](./02a-04-limpeza.md).

Antes do corte, resolver gravações `Applying` e `Uncertain` na versão que criou
as pendências. A nova composição usa somente o Memcached para propostas, e exige
novos pedidos para emitir códigos no JID autorizado. As propostas antigas ficam
fora do fluxo após a atualização. A entrega 2A depende das duas próximas tarefas
para publicação.

## Critérios de aceite

- [x] Com relógio simulado, confirmar que um rascunho incompleto não pode gravar. Uma correção renova somente a proposta afetada.
- [x] Reidratar os quatro estados ativos após reinício. Um registro expirado não autoriza uma operação, mesmo se encontrado por índice.
- [x] Alterar status e depois região resulta em uma proposta com ambos os campos, o estado inicial intacto e somente o último código válido. Duas confirmações concorrentes consomem a autorização uma vez.

## Ciclo de vida

| Estado    | Saída e efeito                                                                                                                                                 |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draft     | Completar, cancelar ou expirar                                                                                                                                 |
| Prepared  | Corrigir, cancelar, expirar ou validar o código e iniciar Applying                                                                                             |
| Applying  | Verificar a escrita e concluir ou passar a Uncertain                                                                                                           |
| Uncertain | Reconciliar antes de outra escrita sobre a mesma proposta ou candidatura. Pedidos independentes podem prosseguir.                                              |
| Encerrado | Sucesso, falha final, cancelamento ou expiração retiram o snapshot e os índices correspondentes. Separar as referências necessárias à limpeza antes da remoção |

Se o agregado expirar durante uma execução, não recriar a autorização nem iniciar uma segunda execução por falta do registro.

---

**Próxima tarefa** — [2A.3 · Integrar propostas, comandos e ferramentas](./02a-03-fluxos.md)
