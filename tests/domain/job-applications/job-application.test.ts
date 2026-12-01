import { describe, expect, it } from 'vitest'
import { JobApplicationFactory } from '../../../src/domain/job-applications/factories/job-application-factory.js'
import { ApplicationStatus } from '../../../src/domain/job-applications/application-status.js'
import { Opportunity } from '../../../src/domain/job-applications/value-objects/opportunity.js'
import type { OpportunitySnapshot } from '../../../src/domain/job-applications/value-objects/opportunity.js'
import { equivalentOpportunity } from '../../../src/domain/job-applications/opportunity-equivalence.js'
import {
  Consultancy,
  JobRegion,
} from '../../../src/domain/job-applications/opportunity-values.js'

const opportunityDetails: OpportunitySnapshot = {
  externalId: '00042',
  title: 'Backend Engineer',
  region: JobRegion.Brazil,
  company: 'Empresa Exemplo',
  consultancy: Consultancy.No,
  link: 'https://example.org/jobs/42?utm_source=chat#vaga',
}

describe('Opportunity como objeto de valor', () => {
  it('preserva os valores informados sem carregar identidade de agregado', () => {
    const opportunity = new Opportunity(opportunityDetails)

    expect(opportunity.snapshot).toEqual(opportunityDetails)
    expect(opportunity.snapshot).not.toHaveProperty('id')
    expect(opportunity.externalId.value).toBe('00042')
    expect(opportunity.link.value).toBe(opportunityDetails.link)
    expect(opportunity.link.canonical).toBe('https://example.org/jobs/42')
  })

  it('compara todas as propriedades por valor, sem depender das instâncias', () => {
    const opportunity = new Opportunity(opportunityDetails)

    expect(opportunity.equals(new Opportunity({ ...opportunityDetails }))).toBe(
      true,
    )
    expect(opportunity.equals(opportunityDetails)).toBe(false)

    const alternatives: OpportunitySnapshot[] = [
      {
        ...opportunityDetails,
        externalId: '42',
      },
      {
        ...opportunityDetails,
        title: 'Frontend Engineer',
      },
      {
        ...opportunityDetails,
        region: JobRegion.Emea,
      },
      {
        ...opportunityDetails,
        company: 'Outra empresa',
      },
      {
        ...opportunityDetails,
        consultancy: Consultancy.Yes,
      },
      {
        ...opportunityDetails,
        link: 'https://example.org/jobs/42',
      },
    ]

    for (const alternative of alternatives) {
      expect(opportunity.equals(new Opportunity(alternative))).toBe(false)
    }
  })

  it('mantém igualdade por valor separada da equivalência de negócio', () => {
    const first = new Opportunity(opportunityDetails)

    const second = new Opportunity({
      ...opportunityDetails,
      link: 'https://example.org/jobs/42',
    })

    expect(first.equals(second)).toBe(false)
    expect(equivalentOpportunity(first.snapshot, second.snapshot)).toBe(true)
    expect(
      equivalentOpportunity(first.snapshot, {
        ...opportunityDetails,
        company: 'EMPRESA EXEMPLO',
        link: 'https://other.org/jobs/42',
      }),
    ).toBe(true)
    expect(
      equivalentOpportunity(
        {
          ...opportunityDetails,
          externalId: '',
        },
        {
          ...opportunityDetails,
          externalId: '',
          link: 'https://other.org/jobs/42',
        },
      ),
    ).toBe(false)
  })

  it('não retém estado mutável da entrada nem permite alterar o snapshot', () => {
    const input = { ...opportunityDetails }

    const opportunity = new Opportunity(input)

    input.title = 'Alterado'

    expect(opportunity.title).toBe(opportunityDetails.title)
    expect(Object.isFrozen(opportunity)).toBe(true)
    expect(Object.isFrozen(opportunity.snapshot)).toBe(true)
    expect(() =>
      Object.assign(opportunity.snapshot, { title: 'Alterado' }),
    ).toThrow()
    expect(opportunity.snapshot).toEqual(opportunityDetails)
  })

  it.each([
    { externalId: undefined },
    { title: '' },
    { region: 'Europa' },
    { company: '' },
    { consultancy: 'Talvez' },
    { link: 'file:///secret' },
  ])('rejeita valores inválidos: %j', (invalid) => {
    expect(
      () =>
        new Opportunity({
          ...opportunityDetails,
          ...invalid,
        } as unknown as OpportunitySnapshot),
    ).toThrow()
  })

  it('permite identificador externo explicitamente vazio', () => {
    expect(
      new Opportunity({
        ...opportunityDetails,
        externalId: '',
      }).externalId.value,
    ).toBe('')
  })
})

describe('JobApplication e sua factory', () => {
  it('inicia pendente e permite corrigir o status mantendo IDs', () => {
    const application = JobApplicationFactory.create('app', opportunityDetails)

    expect(application.snapshot.status).toBe(ApplicationStatus.Pending)

    application.changeStatus(ApplicationStatus.Offered)
    application.changeStatus(ApplicationStatus.Pending)

    expect(application.snapshot).toEqual({
      id: 'app',
      opportunity: opportunityDetails,
      status: ApplicationStatus.Pending,
    })
  })

  it('reconstitui o status persistido sem aplicar o padrão de criação', () => {
    const stored = {
      id: 'app',
      opportunity: opportunityDetails,
      status: ApplicationStatus.Rejected,
    }

    expect(JobApplicationFactory.rehydrate(stored).snapshot).toEqual(stored)
    expect(() =>
      JobApplicationFactory.rehydrate({
        ...stored,
        id: ' app ',
      }),
    ).toThrow()
    expect(() => JobApplicationFactory.create('', opportunityDetails)).toThrow()
    expect(() =>
      JobApplicationFactory.create('app', {
        ...opportunityDetails,
        title: '',
      }),
    ).toThrow()
  })
})

describe('revisão da candidatura completa', () => {
  it('valida oportunidade e status antes de alterar a raiz e preserva sua identidade', () => {
    const application = JobApplicationFactory.create('app', opportunityDetails)

    const before = application.snapshot

    expect(() =>
      application.revise(ApplicationStatus.Applied, {
        ...opportunityDetails,
        link: 'file:///bad',
      }),
    ).toThrow('link')
    expect(application.snapshot).toEqual(before)
    expect(() =>
      application.revise('Inválido' as ApplicationStatus, {
        ...opportunityDetails,
        title: 'Novo',
      }),
    ).toThrow('status')
    expect(application.snapshot).toEqual(before)
    application.revise(ApplicationStatus.Applied, {
      ...opportunityDetails,
      title: 'Novo',
    })
    expect(application.id).toBe('app')
    expect(application.snapshot.status).toBe(ApplicationStatus.Applied)
    expect(application.opportunity.title).toBe('Novo')
    expect(before.opportunity.title).toBe(opportunityDetails.title)
    application.replaceOpportunity(opportunityDetails)
    expect(application.snapshot.opportunity).toEqual(opportunityDetails)
  })
  it('recusa reconstituição com valores ausentes ou normalizados silenciosamente', () => {
    const stored = JobApplicationFactory.create(
      'app',
      opportunityDetails,
    ).snapshot

    expect(() =>
      JobApplicationFactory.rehydrate({
        ...stored,
        opportunity: {
          ...opportunityDetails,
          title: ' título ',
        },
      }),
    ).toThrow('persistido')
    expect(() =>
      JobApplicationFactory.rehydrate({
        ...stored,
        opportunity: {
          ...opportunityDetails,
          externalId: undefined,
        },
      } as unknown as typeof stored),
    ).toThrow('externalId')
    expect(() =>
      JobApplicationFactory.rehydrate({
        ...stored,
        status: undefined,
      } as unknown as typeof stored),
    ).toThrow('status')
  })
})
