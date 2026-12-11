class BusinessError extends Error {
  constructor(
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'BusinessError'
  }
}

class InternalError extends Error {
  constructor(
    message: string,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = 'InternalError'
  }
}

export { BusinessError, InternalError }
