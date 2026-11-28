enum ProposalKind {
  Create = 'create',
  Edit = 'edit',
}

enum ProposalState {
  Prepared = 'prepared',
  Applying = 'applying',
  Uncertain = 'uncertain',
}

enum ReplyKind {
  Jobs = 'jobs',
  Notice = 'notice',
  Proposal = 'proposal',
  Committed = 'committed',
}

enum ConversationCommand {
  Help = 'help',
  HelpAlias = 'ajuda',
  Verify = 'verificar',
  List = 'listar',
  Count = 'contar',
  Apply = 'aplicar',
  Approve = 'aprovar',
  Reject = 'rejeitar',
  Confirm = 'confirmar',
  Cancel = 'cancelar',
  CancelAlias = 'cancela',
  Reconcile = 'reconciliar',
  Dismiss = 'encerrar',
}

enum TurnRole {
  User = 'user',
  Assistant = 'assistant',
}

enum MessageState {
  Processing = 'processing',
  Done = 'done',
}

enum ToolResultKind {
  Data = 'data',
  Reply = 'reply',
}

enum ToolName {
  QueryJobs = 'consultar_vagas',
  ReadLink = 'ler_link',
  PrepareCreate = 'preparar_cadastro',
  PrepareEdit = 'preparar_edicao',
}

enum LinkReadMethod {
  Direct = 'direct',
  WebSearch = 'web_search',
}

export {
  ConversationCommand,
  ProposalKind,
  ProposalState,
  ReplyKind,
  TurnRole,
  MessageState,
  ToolResultKind,
  ToolName,
  LinkReadMethod,
}
