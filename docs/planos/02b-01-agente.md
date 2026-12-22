# 2B.1 — Integrar o agente com sessões por JID

[Índice e regras de entrega](./README.md) · Entrega 2B

**Pré-requisito** — [2A.4 · Vincular mensagens à proposta e concluir a transição](./02a-04-limpeza.md)

Usar uma sessão remota da OpenAI por conversa e deixar os comandos diretos sob controle do bot.

## Pontos de entrada

- [conversation-agent.ts](../../src/infrastructure/services/openai/agents/conversation/conversation-agent.ts)
- [iconversation-agent.ts](../../src/infrastructure/services/openai/agents/conversation/iconversation-agent.ts)
- [dependency-injection.ts](../../src/api/configuration/dependency-injection.ts)
- [conversation-agent.test.ts](../../tests/infrastructure/services/openai/conversation-agent.test.ts)

## Implementação

- [ ] Antes da troca, avaliar as alterações locais em package.json, lockfile e alt-conversation-agent.ts. Preservar o trabalho existente. Verificar no SDK instalado o modelo, ambiente, criação de sessões, eventos, ferramentas locais e retorno final com simulações de contrato.
- [ ] Definir a porta de sessões com busca por conversa, publicação, seleção da vigente e retirada por ID. Salvar um registro por sessão com data de criação e prazo fixo de 30 dias. Manter um índice por conversa e outro para a renovação.
- [ ] A cada mensagem dirigida ao agente, consultar o Memcached. Selecionar o registro válido mais recente por criação. Não manter ID entre chamadas na instância. Se a leitura confirmar ausência, criar nova sessão sem histórico ou resumo. Se a leitura falhar, seguir a política de indisponibilidade.
- [ ] Serializar criação, envio e renovação pelo mesmo JID. Compartilhar a sessão entre autorizados de um grupo. Descartar eventos intermediários da apresentação final. Correlacionar o turno com o pedido e impedir a execução repetida de ferramentas.
- [ ] Adaptar as ferramentas de consulta, leitura de links e preparação ao protocolo de sessão. Manter validações, limites de chamadas, proteções SSRF e o contexto confiável da conversa. Encaminhar respostas determinísticas de ferramentas sem deixá-las ser reinterpretadas como confirmação.
- [ ] Consultar planilha e propostas por ferramentas. Não reenviar comandos diretos, `request.history` nem resultado presumido de uma confirmação. Manter o leitor separado de links sem histórico.

## Critérios de aceite

- [ ] Dois JIDs intercalados não compartilham contexto. Dois participantes autorizados do mesmo grupo compartilham apenas a sessão desse grupo.
- [ ] Duas sessões no cache retornam a mais recente. Reinício e reconexão não renovam o prazo. Chave ausente cria sessão vazia e preserva propostas disponíveis. Cache indisponível não cria sessão.
- [ ] Simular chamada de ferramenta, turno interrompido, evento duplicado, texto intermediário e resposta final. Uma edição após confirmação consulta o registro real. Um modelo nunca executa uma escrita direta.

**Referência de integração.** Conferir os [helpers de sessões da OpenAI](https://github.com/openai/openai-node/blob/main/docs/agents/helpers.md) e a versão instalada. Verificar a viabilidade de ferramentas locais antes de ativar o novo agente. A remoção física do contrato antigo fica na etapa 3.

---

**Próxima tarefa** — [2B.2 · Resumir e renovar sessões no bot](./02b-02-renovacao.md)
