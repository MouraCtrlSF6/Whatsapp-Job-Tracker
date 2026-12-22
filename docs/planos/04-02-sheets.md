# 4.2 — Recuperar gravações no Google Sheets

[Índice e regras de entrega](./README.md) · Entrega 4

**Pré-requisito** — [4.1 · Definir tentativas, prazos e resultados](./04-01-politica.md)

Recuperar uma gravação confirmada sem duplicar candidaturas ou substituir alterações de terceiros. A evidência de sucesso é a correspondência entre a candidatura persistida e o resultado aprovado.

## Pontos de entrada

- [confirm-proposal-handler.ts](../../src/application/handlers/confirm-proposal/confirm-proposal-handler.ts)
- [reconcile-proposal-handler.ts](../../src/application/handlers/reconcile-proposal/reconcile-proposal-handler.ts)
- [sheets-job-application-repository.ts](../../src/infrastructure/repositories/sheets/sheets-job-application-repository.ts)
- [sheet-table.ts](../../src/infrastructure/repositories/sheets/sheet-table.ts)

## Implementação

- [ ] Antes de gravar, conferir identidade, código, escopo e validade. Revalidar o estado anterior e a unicidade. Salvar Applying e tornar o código inutilizável. Se essa transição não for confirmada, não iniciar a escrita.
- [ ] Preservar o APPLICATION_ID da proposta. Consultar a linha pelo ID a cada verificação, sem confiar no número de linha original. Comparar campos normalizados e verificar a equivalência da oportunidade. Nunca reenviar append se a primeira solicitação ainda puder concluir.
- [ ] Conferir o resultado após salvar, inclusive em falha de comunicação, e registrar Uncertain se inconclusivo. Aplicar a tabela abaixo com os limites da tarefa 4.1. Usar RAW e modificar apenas células pendentes. Separar falha de formatação da persistência dos valores.
- [ ] Ao iniciar, localizar Applying e Uncertain ainda disponíveis no cache. Revalidar a versão e o JID, serializar por candidatura e começar pela leitura com contadores zerados. Não renovar o TTL por reinício nem reusar o código. Encaminhar o resultado para a conversa de origem.
- [ ] Remover pendências terminais dos índices e do cache sem afetar as demais. Acionar a limpeza só após o envio confirmado do sucesso. Se houver falha de entrega, não reexecutar a operação.
- [ ] Manter os comandos manuais durante a integração até a validação final de 4.4. Registrar os cenários críticos em testes dos handlers e do adapter.

## Critérios de aceite

- [ ] Simular erro antes da escrita, sucesso seguido de timeout, linha parcialmente alterada, exclusão concorrente da linha, ID duplicado, campo divergente e falha de formatação. Não duplicar append.
- [ ] Reiniciar após duas tentativas. Se o resultado já existe, realizar zero escritas. Se o efeito ausente for comprovado, permitir até três novas tentativas. Três falhas de leitura encerram sem escrever.
- [ ] Uma operação em A não reutiliza proposta de B. Testar duas propostas de conversas diferentes para a mesma candidatura e rejeitar a segunda quando o estado anterior mudar.

## Como interpretar a leitura

| Estado observado                                                      | Ação                                                                                           |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Igual a `after`                                                       | Confirmar sucesso e omitir a falha transitória                                                 |
| Igual a `before` ou inclusão ausente                                  | Só repetir se a tentativa anterior terminou sem aplicar o efeito e a unicidade está preservada |
| Mistura dos valores de `before` e `after`                             | Revalidar e completar apenas o que falta, se a linha for inequívoca e for seguro escrever      |
| Valor alheio à proposta, identidade inválida ou alteração concorrente | Interromper sem sobrescrever e explicar o conflito                                             |
| Leitura falhou ou não permite excluir efeito tardio                   | Continuar apenas a verificação dentro do limite                                                |

**Limite técnico.** O cache pode perder uma proposta antes da retomada. O bot não deve reconstruir uma autorização a partir da conversa ou de uma chave ausente.

---

**Próxima tarefa** — [4.3 · Recuperar chamadas e turnos da OpenAI](./04-03-openai.md)
