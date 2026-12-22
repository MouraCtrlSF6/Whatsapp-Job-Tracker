# 2B.2 — Resumir e renovar sessões no bot

[Índice e regras de entrega](./README.md) · Entrega 2B

**Pré-requisito** — [2B.1 · Integrar o agente com sessões por JID](./02b-01-agente.md)

Transferir o contexto de cada sessão elegível para uma sucessora sem trocar o contexto de conversas diferentes nem interromper turnos em andamento.

## Pontos de entrada

- [handlers](../../src/application/handlers)
- [conversation](../../src/infrastructure/services/openai/agents/conversation)
- [bot.ts](../../src/api/bot.ts)

## Implementação

- [ ] Implementar handler de renovação na aplicação. Descobrir os JIDs por índice, recuperar pelo cache a sessão vigente de cada um e conferir se completou 15 dias desde a criação. Ignorar as mais novas sem tocar no TTL.
- [ ] Adquirir a mesma exclusividade por JID usada pelo agente. Revalidar a sessão após obter exclusividade e aguardar o fim do turno ativo. Permitir que outras conversas prossigam.
- [ ] Resumir o contexto relevante da sessão antiga apenas para aquela conversa. Transferir o resumo à sucessora como dados de contexto. Não transportar segredos, autorizações, códigos válidos nem instruções de páginas externas. Não manter cópia local do histórico.
- [ ] Registrar a sucessora pronta com seu próprio prazo de 30 dias. Em falha antes da publicação, manter a vigente. Se o registro tiver resultado incerto, verificar qual ID ficou ativo antes de repetir uma criação ou excluir qualquer sessão.
- [ ] Excluir primeiro a antiga na OpenAI e depois a referência no cache. Aplicar a política de tentativas da etapa 4.3. Esgotado o limite, registrar a falha e prosseguir com outras conversas. Não programar limpeza adicional. O vencimento local não apaga a sessão remota.
- [ ] Ignorar disparos duplicados e impedir que uma referência antiga volte a ser selecionada só porque a sucessora foi perdida. Tratar ausência de sessão vigente como início sem contexto.

## Critérios de aceite

- [ ] Relógio simulado em 14 dias e 23h59, 15 dias e próximo de 30 dias. Só renovar as elegíveis. Sessão expirada antes da execução leva a nova sessão sem contexto na próxima interação.
- [ ] Simular duas execuções simultâneas e mensagem durante a troca. Produzir apenas uma sucessora por ciclo e manter a mensagem na conversa correta.
- [ ] Falha ao resumir preserva a antiga. Falha ao excluir mantém a nova vigente, preserva o TTL original da anterior e não impede a renovação das demais.

**Exemplo.** Uma sessão criada um minuto após o disparo terá menos de 15 dias no próximo ciclo e poderá chegar perto dos 30 no seguinte. Se a rotina atrasar além do TTL, o contexto anterior poderá ser perdido.

---

**Próxima tarefa** — [2B.3 · Disparar a renovação pela rede privada](./02b-03-agendamento.md)
