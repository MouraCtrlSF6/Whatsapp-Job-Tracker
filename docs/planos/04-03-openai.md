# 4.3 — Recuperar chamadas e turnos da OpenAI

[Índice e regras de entrega](./README.md) · Entrega 4

**Pré-requisito** — [4.2 · Recuperar gravações no Google Sheets](./04-02-sheets.md)

Recuperar o resultado de um turno existente e preservar a ordem das interações quando o fluxo da OpenAI for interrompido.

## Pontos de entrada

- [conversation-agent.ts](../../src/infrastructure/services/openai/agents/conversation/conversation-agent.ts)
- [tool-executor.ts](../../src/infrastructure/services/openai/agents/conversation/tools/tool-executor.ts)
- [web-search-link-reader.ts](../../src/infrastructure/services/openai/web-search-link-reader.ts)
- [conversation-agent.test.ts](../../tests/infrastructure/services/openai/conversation-agent.test.ts)

## Implementação

- [ ] Mapear os identificadores e eventos disponíveis na versão instalada para criação, envio, consulta de turno, resultados de ferramentas, pesquisa e exclusão. Demonstrar a correlação com dados simulados antes de habilitar repetição.
- [ ] Manter um escritor por sessão. Capturar a referência do turno anterior e o identificador da execução atual quando disponível. Se perder o fluxo, consultar eventos, turnos ou itens da própria sessão. Só associar uma resposta que corresponda inequivocamente ao pedido.
- [ ] Recuperar resultado concluído. Se o turno ainda estiver ativo, consultar novamente dentro do limite. Não reenviar a entrada se a aceitação estiver incerta. Não confundir a ausência imediata de um turno com rejeição definitiva.
- [ ] Controlar a execução por identificador da chamada de ferramenta. Não duplicar rascunhos, versões ou respostas ao receber um evento repetido. Preservar a separação entre consulta, preparação e confirmação humana.
- [ ] Distinguir pesquisa sem histórico de operação persistente. Preservar validação da URL, fonte e limites. Quando a API não oferecer consulta por ID, não prometer recuperação de uma resposta perdida.
- [ ] Aplicar a mesma verificação a criação e exclusão de sessões. Confirmar o ID da sucessora antes de excluir a antiga. Esgotado o limite de exclusão, registrar e seguir sem nova rotina de limpeza.

## Critérios de aceite

- [ ] Simular perda antes do ID, após submissão e após conclusão. Não atribuir ao usuário o texto de um turno anterior nem submeter de novo uma entrada inconclusiva.
- [ ] Simular chamada de ferramenta duplicada, falha ao entregar seu resultado, respostas intermediárias e turno com estado terminal sem sucesso. Conferir efeitos únicos e limite real de chamadas.
- [ ] Timeout de conversa em 45 s e de pesquisa em 30 s. Confirmar que as tentativas internas não multiplicam os limites e que a rotação de uma conversa não bloqueia as demais.

**Aceite de segurança.** Sucesso, falha conhecida e incerteza precisam ser distinguíveis. Ausência de uma consulta confiável impede repetição automática de uma escrita incerta.

---

**Próxima tarefa** — [4.4 · Confirmar envios por trecho e encerrar falhas](./04-04-whatsapp.md)
