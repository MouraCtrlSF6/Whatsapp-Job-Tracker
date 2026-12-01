const COMMAND_HELP = `Comandos disponíveis:

  !tracker *verificar* ID: Busca uma vaga pelo ID exato.
  !tracker *listar* [STATUS]: Lista todas as vagas e a contagem; STATUS é opcional.
  !tracker *contar* [STATUS]: Retorna apenas a contagem de vagas; STATUS é opcional.
  !tracker *aplicar* ID: Prepara a mudança para ✨ APLICADO.
  !tracker *aprovar* ID: Prepara a mudança para 🎉 POSITIVA.
  !tracker *rejeitar* ID: Prepara a mudança para 🤡 NEGATIVA.
  !tracker *confirmar* CÓDIGO: Grava a proposta atual usando o código recebido, válido por 15 minutos.
  !tracker *cancelar*: Cancela a proposta pendente (sinônimo: cancela).
  !tracker *reconciliar*: Consulta o resultado de uma gravação incerta, sem repetir a escrita.
  !tracker *encerrar* CÓDIGO: Encerra uma pendência incerta após a revisão manual orientada pelo bot.
  !tracker *help*: Exibe esta ajuda (sinônimo: ajuda).

Os comandos verificar e de alteração de status usam o ID externo da vaga. A listagem mostra separadamente o ID interno da candidatura e o ID externo.
Status aceitos em listar e contar: Não se aplica, Pendente, Aplicado, Negativa, Positiva.
  Exemplos: !tracker listar pendente; !tracker verificar 00042.

Aplicar, aprovar e rejeitar exigem confirmar com o código antes de gravar.

Para outros pedidos, escreva !tracker seguido da mensagem para conversar com o assistente.`

export { COMMAND_HELP }
