# Evolução do bot de WhatsApp

[Documento de decisões](https://chatgpt.com/space/page_2c453762955081918fa0f14520b03970) · 5 objetivos · 6 entregas · 15 tarefas

O bot passará a usar sessões da OpenAI por conversa, propostas simultâneas e recuperação automática de falhas. O Memcached guarda os rascunhos e propostas por JID desde a tarefa 2A.2. Histórico, ledger e fluxo de limpeza seguem no SQLite até suas etapas de substituição. A planilha continua sendo a fonte das candidaturas e o volume do WhatsApp guarda a autenticação.

## Ordem de execução

Seguir a lista de cima para baixo. Os arquivos são planos de trabalho. As caixas assinalam verificações para quem executar cada tarefa. Publicar somente ao concluir uma entrega inteira e validar as dependências indicadas abaixo.

### 1 — Retirada do legado

- [ ] [01 · Remover o migrador e a compatibilidade legada](./01-legado.md)

### 2A — Propostas por conversa e cache

- [ ] [2A.1 · Preparar o Memcached e os índices](./02a-01-cache.md)
- [x] [2A.2 · Modelar rascunhos e propostas por conversa](./02a-02-agregado.md)
- [ ] [2A.3 · Integrar propostas, comandos e ferramentas](./02a-03-fluxos.md)
- [ ] [2A.4 · Vincular mensagens à proposta e concluir a transição](./02a-04-limpeza.md)

### 2B — Agente e renovação de sessões

- [ ] [2B.1 · Integrar o agente com sessões por JID](./02b-01-agente.md)
- [ ] [2B.2 · Resumir e renovar sessões no bot](./02b-02-renovacao.md)
- [ ] [2B.3 · Disparar a renovação pela rede privada](./02b-03-agendamento.md)

### 3 — Histórico local

- [ ] [03 · Eliminar o histórico local](./03-historico.md)

### 4 — Recuperação automática

- [ ] [4.1 · Definir tentativas, prazos e resultados](./04-01-politica.md)
- [ ] [4.2 · Recuperar gravações no Google Sheets](./04-02-sheets.md)
- [ ] [4.3 · Recuperar chamadas e turnos da OpenAI](./04-03-openai.md)
- [ ] [4.4 · Confirmar envios por trecho e encerrar falhas](./04-04-whatsapp.md)

### 5 — Deduplicação e retirada do SQLite

- [ ] [5.1 · Deduplicar por chave no Memcached](./05-01-idempotencia.md)
- [ ] [5.2 · Retirar o SQLite e preservar a exclusividade do processo](./05-02-sqlite.md)

## Dependências de publicação

| Entrega | Condição para avançar                                                                                                                                            |
| ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1       | A aba atual funciona sem o migrador. Propostas v2 e bancos existentes continuam legíveis.                                                                        |
| 2A      | Disponibilizar cache, agregado, contratos, handlers e limpeza juntos. Resolver escritas antigas incertas antes da troca. Manter a recuperação manual provisória. |
| 2B      | Validar o agente antes de retirar o histórico. O endpoint só pode receber disparos autenticados pela rede privada.                                               |
| 3       | Descartar o histórico sem afetar a tabela de deduplicação. Nenhum dado legado entra na sessão nova.                                                              |
| 4       | Retirar os comandos manuais só depois de validar a recuperação por serviço. A gravação no Sheets não depende do sucesso no WhatsApp.                             |
| 5       | Reservar a chave antes de processar. Desacoplar o lock antes de remover DATABASE_PATH. Preservar autenticação e demais chaves.                                   |

As etapas 2A e 2B já precisam das regras de indisponibilidade e de repetição segura para os novos adapters. Usar a [política da tarefa 4.1](./04-01-politica.md) desde o primeiro acesso. A entrega 4 consolida essa política para os serviços existentes.

## Estado e validade

| Dado                                            | Local                                      | Prazo e comportamento                                                                |
| ----------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------------------------------ |
| Proposta, alterações e referências de mensagens | Memcached                                  | 15 minutos desde a criação ou a última mutação do agregado. Remover no encerramento. |
| Sessão por JID                                  | ID e data no Memcached, contexto na OpenAI | 30 dias fixos. A cada 15 dias, renovar apenas sessões com pelo menos 15 dias.        |
| ID da mensagem recebida                         | Memcached                                  | 24 horas desde a reserva, inclusive em caso de erro. Sem resposta armazenada.        |
| Contadores de tentativas e resposta em envio    | Memória do processo                        | Reiniciar a contagem ao recuperar proposta ainda disponível.                         |
| Candidaturas                                    | Google Sheets                              | Preservar IDs e gravar somente os campos alterados com `RAW`.                        |

O Memcached é volátil. A perda de uma chave pode interromper a continuidade da conversa, a deduplicação ou a recuperação de uma operação. Indisponibilidade e ausência de chave têm tratamentos distintos.

## Validação comum a todas as entregas

- [ ] Conferir [AGENTS.md](../../AGENTS.md), alterações locais e instruções de arquitetura e estilo antes de editar. Adequar as instruções afetadas a cada mudança aprovada. Preservar o trabalho em andamento no agente alternativo, no manifesto e no lockfile.
- [ ] Manter domínio sem I/O ou SDKs, handlers com `handle`, contratos puros, injeção individual na API e testes de dependências e ciclos. Só a aplicação confirma uma proposta autorizada.
- [ ] Usar Node.js ≥ 22.16, `npm ci` quando necessário, Vitest com relógios controlados, portas em memória, serviços simulados, cache isolado e SQLite temporário enquanto aplicável.
- [ ] Executar `npm run check` e registrar resultados, falhas preexistentes e limites do que foi simulado. Verificar documentação, configuração, ajuda e procedimentos de implantação.
- [ ] Testar falhas, reinícios e autorização sem enviar mensagens, alterar planilhas reais, expor segredos, executar migrações reais ou ativar recursos AWS. Documentar à parte as verificações de implantação.
- [ ] Antes de reverter uma versão, parar a instância anterior e verificar se há operações pendentes. Não repetir gravações incertas nem restaurar códigos consumidos.

A implementação e a publicação são atividades separadas. A publicação da entrega 2A exige concluir também a integração de comandos e a limpeza por proposta.
