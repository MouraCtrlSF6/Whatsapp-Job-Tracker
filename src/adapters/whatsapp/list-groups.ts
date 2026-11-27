import makeWASocket, { useMultiFileAuthState } from 'baileys'

import pino from 'pino'

interface GroupSummary {
  id: string
  name: string
}

async function listGroups(authDirectory: string): Promise<GroupSummary[]> {
  const { state, saveCreds } = await useMultiFileAuthState(authDirectory)

  if (!state.creds.me?.id) {
    throw new Error(
      'Vincule seu WhatsApp primeiro com WHATSAPP_MODE=self e npm run dev.',
    )
  }

  const socket = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    markOnlineOnConnect: false,
    syncFullHistory: false,
    emitOwnEvents: false,
    shouldIgnoreJid: () => true,
  })

  let saves = Promise.resolve()

  let saveFailed = false

  socket.ev.on('creds.update', () => {
    saves = saves.then(saveCreds).catch(() => {
      saveFailed = true
    })
  })

  let timeout: ReturnType<typeof setTimeout> | undefined

  let groups: GroupSummary[]

  try {
    groups = await new Promise<GroupSummary[]>((resolve, reject) => {
      timeout = setTimeout(
        () => reject(new Error('Tempo esgotado ao consultar grupos.')),
        30000,
      )
      socket.ev.on('connection.update', (update) => {
        if (update.connection === 'close') {
          reject(
            new Error(
              'Conexão encerrada. Confira o vínculo do WhatsApp e tente novamente.',
            ),
          )
        }

        if (update.connection === 'open') {
          void socket
            .groupFetchAllParticipating()
            .then((groups) =>
              resolve(
                Object.values(groups).map((group) => ({
                  id: group.id,
                  name: group.subject,
                })),
              ))
            .catch(() =>
              reject(new Error('Não foi possível consultar os grupos.')))
        }
      })
    })
  } finally {
    clearTimeout(timeout)
    socket.end(undefined)
    await saves
  }

  if (saveFailed) {
    throw new Error('Falha ao salvar a sessão do WhatsApp.')
  }

  return groups
}

export { listGroups }
