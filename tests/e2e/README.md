# Cenários E2E a incluir

Este arquivo é um plano de cobertura. Não contém testes implementados, testes
ignorados ou validação de integrações reais. O fluxo simulado existente está em
`../integration/bot-flow.test.ts`.

## Ambiente e execução futura

Usar conta e grupo WhatsApp de teste, planilha descartável compartilhada com uma
conta de serviço exclusiva, chave OpenAI de teste e diretório novo para SQLite e
sessão. Registrar somente IDs de execução e resultados; não registrar mensagens,
credenciais ou conteúdo das páginas. Cada execução deve possuir IDs e dados próprios.

Testes com esses serviços devem ter comando e configuração separados do `npm test`,
seleção explícita do ambiente e limpeza restrita aos dados criados pela execução.
Controles de falha precisam de uma porta de transporte ou proxy do ambiente de teste;
SDKs simulados dentro do mesmo processo continuam sendo testes de integração.

## Mapa priorizado

| Prioridade | Cenário                          | Percurso e resultado observável                                                                                                                                                               |
| ---------- | -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0         | Cadastro por texto               | WhatsApp → conversa → proposta SQLite → resposta; nenhuma célula alterada antes da confirmação; após código correto, candidatura completa criada uma vez                                      |
| P0         | Confirmação vigente              | Substituir proposta e enviar código antigo/incorreto; nenhuma escrita; código atual conclui a proposta atual                                                                                  |
| P0         | Autorização                      | Remetente não autorizado, grupo diferente e comando sem prefixo/menção não chegam ao agente nem escrevem; autorizado consegue consultar                                                       |
| P0         | Deduplicação                     | Reentregar o mesmo evento de confirmação; uma execução do caso de uso e nenhuma nova linha; resposta anterior reutilizada                                                                     |
| P0         | Reinício com escrita incerta     | Interromper após persistir Applying e durante a escrita da candidatura; reiniciar com o mesmo SQLite; intenção permanece e reconciliação não repete a gravação nem anuncia sucesso parcial    |
| P0         | Timeout após escrita efetiva     | Forçar perda da resposta do Sheets após salvar; reconciliação encontra o ID da candidatura e compara todo o snapshot e confirma sem append adicional                                          |
| P0         | Alteração externa                | Reordenar linhas após proposta e confirmar: localizar pelo ID; alterar conteúdo após proposta: rejeitar confirmação sem sobrescrever                                                          |
| P0         | Encerramento                     | Enviar SIGTERM durante processamento; pausar novos eventos, concluir fila, fechar sessão/banco e liberar lock; segunda instância simultânea é recusada                                        |
| P1         | Edição de status                 | Aplicar, aprovar e rejeitar por ID externo; proposta correta e somente a célula STATUS alterada, com IDs e demais células preservados                                                         |
| P1         | Expiração e cancelamento         | Proposta com validade controlada no ambiente de teste; expirou/cancelou: nenhuma escrita; intenção incerta não desaparece pelo relógio                                                        |
| P1         | Link e conteúdo malicioso        | Página pública controlada → extração → proposta; instrução de página/célula não confirma nem libera ferramentas de escrita; URL privada é recusada antes do envio a terceiros                 |
| P1         | Busca alternativa                | Página pública bloqueada e busca habilitada: fonte e URL verificadas; sem evidência suficiente, pedir dados por texto e manter Sheets intacto                                                 |
| P1         | Formatos e valores literais      | ID com zeros, título iniciado por `=`, região/consultoria/status: verificar RAW e apresentação aplicável sem modificar campos alheios                                                         |
| P1         | Modos WhatsApp                   | Executar privado, consigo mesmo e grupo; testar LID, prefixo/menção real, múltiplos autorizados e ecos das respostas                                                                          |
| P1         | Reconexão                        | Desconectar transporte temporariamente; reconectar com sessão persistida, sem consumir histórico como mensagem nova; logout não entra em reconexão infinita                                   |
| P1         | Migração em ambiente descartável | Bot parado, backup, simulação sem escrita e execução explícita; interromper e retomar com o mesmo manifesto; duas origens preservadas, APPLICATION_ID estável e destino incompatível recusado |
| P2         | Indisponibilidade                | Falta de créditos OpenAI, limite/erro do Sheets e envio WhatsApp indisponível: erro compreensível sem segredos ou falso sucesso; recuperação sem duplicação                                   |
| P2         | Consultas extensas               | Mais de 40 vagas: agente limitado com total correto; comandos listar/contar completos e ID externo textual exato                                                                              |

Para cada cenário, guardar evidências de entrada e saída sanitizadas, estado anterior
e posterior das células relevantes, estados da proposta/ledger e contagem das
operações. O critério de aprovação deve verificar esses efeitos, sem depender da
redação livre do modelo. Migrações e testes com mensagens reais exigem execução
explicitamente autorizada no ambiente descartável.
