# 4.1 — Definir tentativas, prazos e resultados

[Índice e regras de entrega](./README.md) · Entrega 4

**Pré-requisito** — [03 · Eliminar o histórico local](./03-historico.md)

Aplicar uma política de recuperação comum. Cada integração continua responsável por reconhecer o efeito de uma operação externa.

## Pontos de entrada

- [google-sheets-service.ts](../../src/infrastructure/services/spreadsheets/google-sheets/google-sheets-service.ts)
- [web-search-link-reader.ts](../../src/infrastructure/services/openai/web-search-link-reader.ts)
- [reconcile-proposal-handler.ts](../../src/application/handlers/reconcile-proposal/reconcile-proposal-handler.ts)
- [process-message-service.ts](../../src/application/service/message-processor/process-message-service.ts)

## Implementação

- [ ] Separar o estado do negócio do controle de tentativas. Injetar relógio e espera substituíveis. Distinguir sucesso, falha comprovada, execução parcial segura, conflito, operação em andamento e resultado desconhecido.
- [ ] Contar a primeira chamada no limite de três escritas por operação e três leituras por ciclo de verificação. Desativar ou contabilizar tentativas internas dos SDKs e impedir novas tentativas disfarçadas em camadas externas.
- [ ] Após erro de escrita, verificar imediatamente, inclusive depois da terceira escrita. Aguardar 2 s antes de repetir uma leitura ou escrita. Não esperar depois do último resultado. Uma escrita com sucesso comprovado não precisa de repetição.
- [ ] Repetir somente o efeito ausente quando a leitura confirmar que é seguro. Em caso de leitura inconclusiva, tentar verificar novamente dentro do limite. Não repetir gravações por timeout isolado, rejeição de negócio, conflito ou falta de autorização.
- [ ] Se três verificações não resolverem, avisar que o resultado é desconhecido. Se a última leitura confirmar execução incompleta, informar a pendência real. Encerrar, liberar novos pedidos e evitar novas operações automáticas. O usuário recebe apenas sucesso se houve recuperação.
- [ ] Se o cache falhar três vezes na leitura, interromper o pedido e enviar aviso sem consultar novamente o cache. Para falha de escrita no cache, verificar o efeito antes de repetir. Não contornar autorização nem deduplicação.

## Critérios de aceite

- [ ] Simular três leituras sem sucesso e medir 4 s de intervalos. Uma escrita seguida de falha nas três leituras não produz segunda escrita.
- [ ] Simular sucesso na terceira verificação depois da terceira escrita. Em um processo sem reinício são no máximo três escritas e nove leituras de verificação para um efeito, sem contar consultas de negócio distintas.
- [ ] Validar que o erro de um serviço não reinicia a operação anterior e que o aviso de erro não provoca recursão. Não registrar textos, sessões, códigos ou segredos.

## Prazos por tentativa

| Operação                                       | Limite |
| ---------------------------------------------- | ------ |
| Memcached                                      | 3 s    |
| WhatsApp, espera por SERVER_ACK de cada trecho | 10 s   |
| Google Sheets                                  | 20 s   |
| OpenAI, leitura de vagas por pesquisa          | 30 s   |
| OpenAI, conversação                            | 45 s   |

Os limites contam chamadas do processo atual. A [retomada após reinício](./04-02-sheets.md) começa com contadores zerados.

---

**Próxima tarefa** — [4.2 · Recuperar gravações no Google Sheets](./04-02-sheets.md)
