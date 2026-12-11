import { describe, expect, it } from 'vitest'

import type { WAMessage } from 'baileys'

import {
  authorizeIncoming,
  type Authorization,
} from '../../../../src/infrastructure/services/whatsapp/authorize-incoming.js'

import {
  BOT_REPLY_PREFIX,
  WhatsAppMode,
} from '../../../../src/infrastructure/services/whatsapp/whatsapp-settings.js'

const owner = '5511999999999'

const member = '5511888888888'

const ownJid = `${owner}:4@s.whatsapp.net`

const groupJid = '120363123456789@g.us'

const settings: Authorization = {
  mode: WhatsAppMode.Group,
  groupJid,
  ownJid,
  ownLid: '777:4@lid',
  authorizedPhones: [owner, member],
  resolveLid: async (jid) =>
    jid === '888@lid' ? `${member}@s.whatsapp.net` : null,
}

function message(text = '!tracker Quais vagas?', fromMe = false): WAMessage {
  return {
    key: {
      id: 'one',
      remoteJid: groupJid,
      participant: `${member}@s.whatsapp.net`,
      fromMe,
    },
    message: { conversation: text },
  }
}

describe('modos e comandos WhatsApp', () => {
  it.each(['!tracker', '!tracker   ', '  !TRACKER\n'])(
    'usa saudação para chamada explícita sem comando: %s',
    async (text) => {
      expect(await authorizeIncoming(message(text), settings)).toMatchObject({
        text: 'Olá',
      })
    },
  )

  it.each([`${owner}@s.whatsapp.net`, '777@lid'])(
    'usa saudação para menção real sem comando: %s',
    async (jid) => {
      const incoming = message()

      incoming.message = {
        extendedTextMessage: {
          text: `@${jid.split('@')[0]}`,
          contextInfo: { mentionedJid: [jid] },
        },
      }

      expect(await authorizeIncoming(incoming, settings)).toMatchObject({
        text: 'Olá',
      })
      incoming.key.participant = '5511777777777@s.whatsapp.net'
      expect(await authorizeIncoming(incoming, settings)).toBeUndefined()
    },
  )

  it.each(['', '   ', '\n'])(
    'ignora texto vazio mesmo quando o remetente é autorizado: %s',
    async (text) => {
      expect(await authorizeIncoming(message(text), settings)).toBeUndefined()
    },
  )

  it('aceita cada número autorizado no grupo e remove o prefixo antes de confirmar', async () => {
    for (const phone of [owner, member]) {
      const incoming = message('!tracker confirmar ABCDEF', phone === owner)

      incoming.key.participant = `${phone}@s.whatsapp.net`
      expect(await authorizeIncoming(incoming, settings)).toMatchObject({
        replyTo: groupJid,
        text: 'confirmar ABCDEF',
      })
    }
  })

  it('ignora pessoas não autorizadas, outros grupos e conversas privadas no modo grupo', async () => {
    const outsider = message()

    outsider.key.participant = '5511777777777@s.whatsapp.net'
    expect(await authorizeIncoming(outsider, settings)).toBeUndefined()

    for (const jid of [
      '999@g.us',
      `${member}@s.whatsapp.net`,
      'status@broadcast',
    ]) {
      const other = message()

      other.key.remoteJid = jid
      expect(await authorizeIncoming(other, settings)).toBeUndefined()
    }

    const noParticipant = message()

    noParticipant.key.participant = undefined
    expect(await authorizeIncoming(noParticipant, settings)).toBeUndefined()
    expect(
      await authorizeIncoming(message(), {
        ...settings,
        groupJid: undefined,
      }),
    ).toBeUndefined()
  })

  it('exige prefixo delimitado ou menção real ao bot, inclusive para confirmações', async () => {
    for (const text of [
      'confirmar ABCDEF',
      'Olá',
      '!trackerx listar',
      'use !tracker listar',
      '@5511999999999 listar',
    ]) {
      expect(await authorizeIncoming(message(text), settings)).toBeUndefined()
    }

    expect(
      await authorizeIncoming(message('  !TRACKER\nverificar  '), settings),
    ).toMatchObject({ text: 'verificar' })

    for (const jid of [`${owner}@s.whatsapp.net`, '777@lid']) {
      const mention = message()

      mention.message = {
        extendedTextMessage: {
          text: `@${jid.split('@')[0]} confirmar ABCDEF`,
          contextInfo: { mentionedJid: [jid] },
        },
      }
      expect(await authorizeIncoming(mention, settings)).toMatchObject({
        text: 'confirmar ABCDEF',
      })
      mention.key.participant = '5511777777777@s.whatsapp.net'
      expect(await authorizeIncoming(mention, settings)).toBeUndefined()
    }

    const otherMention = message()

    otherMention.message = {
      extendedTextMessage: {
        text: '@999 listar',
        contextInfo: { mentionedJid: ['999@lid'] },
      },
    }
    expect(await authorizeIncoming(otherMention, settings)).toBeUndefined()
  })

  it('resolve participantes LID por mapeamento ou participantAlt sem tratar LID como telefone', async () => {
    const incoming = message()

    incoming.key.participant = '888@lid'
    expect(await authorizeIncoming(incoming, settings)).toBeDefined()
    incoming.key.participant = `${member}@lid`
    expect(await authorizeIncoming(incoming, settings)).toBeUndefined()
    incoming.key.participantAlt = `${member}@s.whatsapp.net`
    expect(await authorizeIncoming(incoming, settings)).toBeDefined()
  })

  it('aceita mensagens próprias apenas na conversa consigo mesmo e exige conta autorizada', async () => {
    const options = {
      ...settings,
      mode: WhatsAppMode.Self,
    }

    const incoming = message('Quais vagas?', true)

    incoming.key.remoteJid = `${owner}@s.whatsapp.net`
    incoming.key.participant = undefined
    expect(await authorizeIncoming(incoming, options)).toMatchObject({
      text: 'Quais vagas?',
    })
    expect(
      await authorizeIncoming(incoming, {
        ...options,
        authorizedPhones: [member],
      }),
    ).toBeUndefined()
    expect(
      await authorizeIncoming(incoming, {
        ...options,
        ownJid: undefined,
      }),
    ).toBeUndefined()
    incoming.key.fromMe = false
    expect(await authorizeIncoming(incoming, options)).toBeUndefined()
    incoming.key.fromMe = true
    incoming.key.remoteJid = `${member}@s.whatsapp.net`
    expect(await authorizeIncoming(incoming, options)).toBeUndefined()
    incoming.key.remoteJid = groupJid
    expect(await authorizeIncoming(incoming, options)).toBeUndefined()
  })

  it('resolve a conversa consigo mesmo com LID', async () => {
    const incoming = message('verificar', true)

    incoming.key.participant = undefined
    incoming.key.remoteJid = '777@lid'
    expect(
      await authorizeIncoming(incoming, {
        ...settings,
        mode: WhatsAppMode.Self,
      }),
    ).toMatchObject({ text: 'verificar' })
    incoming.key.remoteJidAlt = `${owner}@s.whatsapp.net`
    expect(
      await authorizeIncoming(incoming, {
        ...settings,
        mode: WhatsAppMode.Self,
      }),
    ).toMatchObject({ text: 'verificar' })
  })

  it('ignora ecos das respostas em todos os modos, sem depender de estado em memória', async () => {
    for (const mode of [
      WhatsAppMode.Self,
      WhatsAppMode.Private,
      WhatsAppMode.Group,
    ]) {
      const incoming = message(
        `${BOT_REPLY_PREFIX}!tracker confirmar ABCDEF`,
        mode !== WhatsAppMode.Private,
      )

      if (mode !== WhatsAppMode.Group) {
        incoming.key.remoteJid = `${owner}@s.whatsapp.net`
        incoming.key.participant = undefined
      }

      expect(
        await authorizeIncoming(incoming, {
          ...settings,
          mode,
        }),
      ).toBeUndefined()
    }
  })

  it('aceita vários remetentes em privado e distingue IDs iguais por remetente e conversa', async () => {
    const options = {
      ...settings,
      mode: WhatsAppMode.Private,
    }

    const messages = await Promise.all(
      [owner, member].map(async (phone) => {
        const incoming = message('listar')

        incoming.key.remoteJid = `${phone}@s.whatsapp.net`
        incoming.key.participant = undefined

        return authorizeIncoming(incoming, options)
      }),
    )

    expect(messages.every(Boolean)).toBe(true)
    expect(messages[0]?.id).not.toBe(messages[1]?.id)

    const group = await authorizeIncoming(message('!tracker listar'), settings)

    expect(group?.id).not.toBe(messages[1]?.id)
  })
})
