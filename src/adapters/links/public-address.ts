import { isIP } from 'node:net'

import ipaddr from 'ipaddr.js'

import { BusinessError } from '../../domain/errors.js'

interface Address {
  address: string
  family: number
}

type AddressResolver = (hostname: string) => Promise<Address[]>

function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === 'unicast'
  } catch {
    return false
  }
}

async function resolvePublic(
  url: URL,
  resolve: AddressResolver,
): Promise<Address> {
  const host = url.hostname.replace(/^\[|\]$/g, '')

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && !['80', '443'].includes(url.port))
  ) {
    throw new BusinessError('Use HTTP/HTTPS público nas portas padrão.')
  }

  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) {
    throw new BusinessError('Endereço local não permitido.')
  }

  const addresses = isIP(host)
    ? [
      {
        address: host,
        family: isIP(host),
      },
    ]
    : await resolve(host)

  if (
    !addresses.length ||
    addresses.some(({ address }) => !isPublicAddress(address))
  ) {
    throw new BusinessError(
      'O link aponta para um endereço privado ou reservado.',
    )
  }

  return addresses[0]!
}

export { isPublicAddress, resolvePublic }

export type { Address, AddressResolver }
