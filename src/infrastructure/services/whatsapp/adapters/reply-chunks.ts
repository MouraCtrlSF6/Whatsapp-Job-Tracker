function splitReply(text: string, limit = 3500): string[] {
  const chunks: string[] = []

  for (let start = 0; start < text.length;) {
    let end = Math.min(start + limit, text.length)

    const newline = text.lastIndexOf('\n', end - 1)

    if (end < text.length && newline > start) {
      end = newline + 1
    }

    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1]!)) {
      end--
    }

    chunks.push(text.slice(start, end))
    start = end
  }

  return chunks
}

export { splitReply }
