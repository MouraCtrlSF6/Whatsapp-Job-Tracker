enum ProposalKind {
  Create = 'create',
  Edit = 'edit',
}

enum ProposalState {
  Prepared = 'prepared',
  Applying = 'applying',
  Uncertain = 'uncertain',
  Committed = 'committed',
  Cancelled = 'cancelled',
  Expired = 'expired',
  Dismissed = 'dismissed',
}

export { ProposalKind, ProposalState }
