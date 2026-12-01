interface MessageSender {
  send(destination: string, text: string): Promise<void>
}

export type { MessageSender }
