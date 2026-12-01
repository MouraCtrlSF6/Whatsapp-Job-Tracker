class IncomingMessageDto {
  constructor(
    public readonly id: string,
    public readonly replyTo: string,
    public readonly text: string,
  ) {}
}

export { IncomingMessageDto }
