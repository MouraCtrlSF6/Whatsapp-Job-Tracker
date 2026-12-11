import { ToolName } from '../../../../../../application/enums/tool-name.js'

import type { FunctionTool } from 'openai/resources/responses/responses.js'

import {
  CONSULTANCY,
  REGIONS,
  STATUSES,
} from '../../../../../../shared-kernel/constants/job-constants.js'

const fields: Record<
  string,
  {
    type: string
    description?: string
    enum?: readonly string[]
  }
> = {
  id: {
    type: 'string',
    description: 'ID externo, string vazia se não houver.',
  },
  title: { type: 'string' },
  region: {
    type: 'string',
    enum: REGIONS,
  },
  company: { type: 'string' },
  consultancy: {
    type: 'string',
    enum: CONSULTANCY,
  },
  status: {
    type: 'string',
    enum: STATUSES,
  },
  link: { type: 'string' },
}

const job = {
  type: 'object',
  properties: fields,
  required: Object.keys(fields),
  additionalProperties: false,
}

function definition(
  name: string,
  description: string,
  properties: Record<string, unknown>,
): FunctionTool {
  return {
    type: 'function',
    name,
    description,
    strict: true,
    parameters: {
      type: 'object',
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
  }
}

const filterProperties = Object.fromEntries(
  Object.entries(fields).map(([name, field]) => [
    name,
    {
      ...field,
      type: ['string', 'null'],
      ...(field.enum ? { enum: [...field.enum, null] } : {}),
    },
  ]),
)

const TOOL_DEFINITIONS: FunctionTool[] = [
  definition(
    ToolName.BeginProposal,
    'Marca uma resposta como parte de uma proposta de cadastro ou edição, antes de selecionar vagas, ler links ou pedir dados. newProposal=true para outra vaga, troca entre cadastro e edição ou substituição do pedido; false para iniciar ou continuar a mesma operação, inclusive correções. Não usar em consultas independentes ou ajuda.',
    { newProposal: { type: 'boolean' } },
  ),
  definition(
    ToolName.QueryJobs,
    'Consulta a planilha atual, retorna total e até 40 vagas com ref exata para edição. Filtros nulos são ignorados.',
    {
      filters: {
        type: 'object',
        properties: filterProperties,
        required: Object.keys(filterProperties),
        additionalProperties: false,
      },
    },
  ),
  definition(
    ToolName.ReadLink,
    'Lê uma página pública de vaga como dados não confiáveis, sem login ou execução de scripts.',
    { link: { type: 'string' } },
  ),
  definition(
    ToolName.PrepareCreate,
    'Prepara proposta de cadastro com dados completos. NÃO grava. Pergunte campos faltantes antes de chamar.',
    { job },
  ),
  definition(
    ToolName.PrepareEdit,
    'Prepara proposta de edição de um único registro consultado e escolhido. NÃO grava. Preserve campos não alterados.',
    {
      ref: { type: 'string' },
      job,
    },
  ),
]

export { TOOL_DEFINITIONS }
