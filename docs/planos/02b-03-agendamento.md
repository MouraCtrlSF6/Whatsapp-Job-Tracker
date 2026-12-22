# 2B.3 — Disparar a renovação pela rede privada

[Índice e regras de entrega](./README.md) · Entrega 2B

**Pré-requisito** — [2B.2 · Resumir e renovar sessões no bot](./02b-02-renovacao.md)

Fazer o EventBridge Scheduler acionar uma Lambda a cada 15 dias. A Lambda chama apenas o bot. Toda a lógica de renovação fica na aplicação.

## Pontos de entrada

- [bot.ts](../../src/api/bot.ts)
- [dependency-injection.ts](../../src/api/configuration/dependency-injection.ts)
- [compose.yaml](../../compose.yaml)
- [README.md](../../deploy/README.md)

## Implementação

- [ ] Criar um endpoint administrativo de disparo. Proposta de contrato — `POST /internal/sessions/renew` recebe identificador estável da ocorrência, aceita uma única execução por ocorrência e retorna confirmação de aceite. Não receber JIDs, mensagens ou credenciais da OpenAI no corpo.
- [ ] Autenticar o chamador, validar o identificador e proteger contra repetição. Documentar provisionamento e rotação de credenciais fora do código. Usar transporte protegido e restringir a origem. Não registrar dados sensíveis.
- [ ] Associar a rota ao handler 2B.2. Se assíncrona, distinguir aceite de término em logs e métricas. Impedir renovação concorrente. Integrar abertura, pausa e drenagem do servidor ao ciclo de vida do bot.
- [ ] Validar região, VPC padrão, peering do Lightsail, rotas e regras de acesso. Vincular a porta administrativa somente ao endereço privado da VPS. Manter o cache acessível apenas na rede interna do Compose.
- [ ] Prever o agendamento `rate(15 days)`, Lambda na rede privada e permissões mínimas de invocação. A Lambda repassa o ID da ocorrência ao bot. Não instalar cron, copiar o token da OpenAI ou expor a porta do Memcached.
- [ ] Entregar configuração reproduzível, procedimento de ativação e reversão. Validar rede e autenticação antes de habilitar o disparo real. Se necessário, desabilitar o agendamento primeiro, sem invalidar as sessões vigentes.

## Critérios de aceite

- [ ] Testar o endpoint localmente com identidade simulada. Rejeitar credencial ausente, inválida, chamada fora da origem permitida e método indevido.
- [ ] Repetir a mesma ocorrência após perda da resposta. Somente uma renovação efetiva. Distinguir falha da Lambda, do endpoint e de uma única conversa.
- [ ] Na implantação autorizada, demonstrar alcance pela Lambda e ausência de acesso público ao endpoint e ao cache. Registrar separadamente o que só foi simulado.

**Saída da entrega 2B.** O agente conversa por JID sem replay local. O agendamento é externo e o bot consegue trocar sessões com segurança. Consultar o guia de [VPC Peering no Lightsail](https://docs.aws.amazon.com/lightsail/latest/userguide/lightsail-how-to-set-up-vpc-peering-with-aws-resources.html).

---

**Próxima tarefa** — [03 · Eliminar o histórico local](./03-historico.md)
