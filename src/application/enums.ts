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
  Notice = 'notice',
  Proposal = 'proposal',
  Committed = 'committed',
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
  ProposalKind,
  ProposalState,
  ReplyKind,
  TurnRole,
  MessageState,
  ToolResultKind,
  ToolName,
  LinkReadMethod,
}
