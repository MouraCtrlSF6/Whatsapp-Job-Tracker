import { describe, expect, it } from 'vitest'
import type { WAMessage } from 'baileys'
import { authorizeIncoming } from '../../../../src/infrastructure/services/whatsapp/authorize-incoming.js'
import { WhatsAppMode } from '../../../../src/infrastructure/services/whatsapp/whatsapp-settings.js'

const phone = '5511999999999'

const message = (jid = `${phone}@s.whatsapp.net`): WAMessage => ({
  key: {
    id: 'one',
    remoteJid: jid,
    fromMe: false,
  },
  message: { conversation: 'Olá' },
})

describe('autorização WhatsApp', () => {
  it('aceita somente o telefone autorizado em conversa privada', async () => {
    expect(
      await authorizeIncoming(message(), {
        mode: WhatsAppMode.Private,
        authorizedPhones: [phone],
        resolveLid: async () => null,
      }),
    ).toMatchObject({
      id: `${phone}@s.whatsapp.net:${phone}@s.whatsapp.net:one`,
      text: 'Olá',
    })

    for (const jid of [
      '5511888888888@s.whatsapp.net',
      '123@g.us',
      'status@broadcast',
      '123@newsletter',
    ]) {
      expect(
        await authorizeIncoming(message(jid), {
          mode: WhatsAppMode.Private,
          authorizedPhones: [phone],
          resolveLid: async () => null,
        }),
      ).toBeUndefined()
    }

    const own = message()

    own.key.fromMe = true
    expect(
      await authorizeIncoming(own, {
        mode: WhatsAppMode.Private,
        authorizedPhones: [phone],
        resolveLid: async () => null,
      }),
    ).toBeUndefined()
  })

  it('resolve LID e nunca compara seus dígitos diretamente com o telefone autorizado', async () => {
    expect(
      await authorizeIncoming(message(`${phone}@lid`), {
        mode: WhatsAppMode.Private,
        authorizedPhones: [phone],
        resolveLid: async () => null,
      }),
    ).toBeUndefined()
    expect(
      await authorizeIncoming(message('123@lid'), {
        mode: WhatsAppMode.Private,
        authorizedPhones: [phone],
        resolveLid: async () => `${phone}@s.whatsapp.net`,
      }),
    ).toMatchObject({ replyTo: '123@lid' })

    const alternate = message('123@lid')

    alternate.key.remoteJidAlt = `${phone}@s.whatsapp.net`
    expect(
      await authorizeIncoming(alternate, {
        mode: WhatsAppMode.Private,
        authorizedPhones: [phone],
        resolveLid: async () => null,
      }),
    ).toBeDefined()
  })

  it('ignora mídia, mensagens sem ID e normaliza textos efêmeros', async () => {
    const media = message()

    media.message = { imageMessage: { caption: 'Texto' } }
    expect(
      await authorizeIncoming(media, {
        mode: WhatsAppMode.Private,
        authorizedPhones: [phone],
        resolveLid: async () => null,
      }),
    ).toBeUndefined()

    const noId = message()

    noId.key.id = undefined
    expect(
      await authorizeIncoming(noId, {
        mode: WhatsAppMode.Private,
        authorizedPhones: [phone],
        resolveLid: async () => null,
      }),
    ).toBeUndefined()

    const ephemeral = message()

    ephemeral.message = {
      ephemeralMessage: {
        message: { extendedTextMessage: { text: 'Texto efêmero' } },
      },
    }
    expect(
      await authorizeIncoming(ephemeral, {
        mode: WhatsAppMode.Private,
        authorizedPhones: [phone],
        resolveLid: async () => null,
      }),
    ).toMatchObject({ text: 'Texto efêmero' })
  })
})
