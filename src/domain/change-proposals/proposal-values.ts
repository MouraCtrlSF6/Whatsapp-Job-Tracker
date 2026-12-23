enum ProposalKind {
  Create = 'create',
  Edit = 'edit',
}

enum ProposalState {
  Draft = 'draft',
  Prepared = 'prepared',
  Applying = 'applying',
  Uncertain = 'uncertain',
}

export { ProposalKind, ProposalState }
