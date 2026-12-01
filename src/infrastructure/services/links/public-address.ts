import { isIP } from 'node:net'

import ipaddr from 'ipaddr.js'

import { LinkReadError, LinkReadFailure } from './link-read-error.js'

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

function validateConnectionOptions(url: URL): void {
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password
  ) {
    throw new LinkReadError(
      LinkReadFailure.Security,
      'Use HTTP/HTTPS público nas portas padrão.',
    )
  }
}

function validatePort(url: URL): void {
  if (url.port && !['80', '443'].includes(url.port)) {
    throw new LinkReadError(
      LinkReadFailure.Security,
      'Use HTTP/HTTPS público nas portas padrão.',
    )
  }
}

function validateHost(host: string): void {
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal)$/i.test(host)) {
    throw new LinkReadError(
      LinkReadFailure.Security,
      'Endereço local não permitido.',
    )
  }
}

function validateAddresses(addresses: Address[]): void {
  if (
    !addresses.length ||
    addresses.some(({ address }) => !isPublicAddress(address))
  ) {
    throw new LinkReadError(
      LinkReadFailure.Security,
      'O link aponta para um endereço privado ou reservado.',
    )
  }
}

async function resolvePublic(
  url: URL,
  resolve: AddressResolver,
): Promise<Address> {
  const host = url.hostname.replace(/^\[|\]$/g, '')

  validateConnectionOptions(url)
  validatePort(url)
  validateHost(host)

  const addresses = isIP(host)
    ? [
      {
        address: host,
        family: isIP(host),
      },
    ]
    : await resolve(host)

  validateAddresses(addresses)

  return addresses[0]!
}

export { isPublicAddress, resolvePublic }

export type { Address, AddressResolver }
