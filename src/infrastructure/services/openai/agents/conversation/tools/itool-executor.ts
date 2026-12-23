import type { ToolResult } from '../../../../../../application/dtos/tool-result.js'

interface IToolExecutor {
  forMessage?(): IToolExecutor

  execute(
    name: string,
    argumentsValue: unknown,
    conversationId: string,
  ): Promise<ToolResult>
}

export type { IToolExecutor }
