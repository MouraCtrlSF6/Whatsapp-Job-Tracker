class BusinessError extends Error {
  constructor(
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'BusinessError'
  }
}

export { BusinessError }
