interface IHandler<T, R> {
  handle(prop: T): Promise<R> | R
}

export { IHandler }
