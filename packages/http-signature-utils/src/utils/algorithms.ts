import { PublishedJWK } from './jwk'

export interface SignatureAlgorithm {
  /** JWK `alg` value published for this key type. */
  jwkAlg: string
  /** RFC 9421 `alg` parameter, when a signer includes one. */
  httpAlg: string
  matches: (key: PublishedJWK) => boolean
  verify: (
    key: PublishedJWK,
    data: Uint8Array,
    signature: Uint8Array
  ) => Promise<boolean>
}

const ed25519: SignatureAlgorithm = {
  jwkAlg: 'EdDSA',
  httpAlg: 'ed25519',
  matches: (key) =>
    key.kty === 'OKP' &&
    key.crv === 'Ed25519' &&
    key.alg === 'EdDSA' &&
    typeof key.x === 'string' &&
    key.x.length > 0 &&
    key.d === undefined &&
    (key.use === undefined || key.use === 'sig') &&
    (key.key_ops === undefined ||
      (Array.isArray(key.key_ops) && key.key_ops.includes('verify'))),
  verify: async (key, data, signature) => {
    const jwk = {
      kty: key.kty as string,
      crv: key.crv as string,
      x: key.x as string,
      alg: key.alg as string,
      ext: true,
      ...(typeof key.use === 'string' ? { use: key.use } : {}),
      ...(Array.isArray(key.key_ops)
        ? {
            key_ops: key.key_ops.filter(
              (operation): operation is string => typeof operation === 'string'
            )
          }
        : {})
    }
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      jwk,
      { name: 'Ed25519' },
      false,
      ['verify']
    )
    return crypto.subtle.verify(
      { name: 'Ed25519' },
      publicKey,
      new Uint8Array(signature),
      new Uint8Array(data)
    )
  }
}

/** Algorithms this reader can verify. Adding one is a single registry entry. */
export const signatureAlgorithms: SignatureAlgorithm[] = [ed25519]

export function algorithmForKey(
  key: PublishedJWK
): SignatureAlgorithm | undefined {
  return signatureAlgorithms.find((algorithm) => algorithm.matches(key))
}

export function isSupportedKey(key: unknown): key is PublishedJWK {
  if (!key || typeof key !== 'object') {
    return false
  }
  const candidate = key as PublishedJWK
  return (
    typeof candidate.kid === 'string' &&
    candidate.kid.length > 0 &&
    algorithmForKey(candidate) !== undefined
  )
}

const expectedKeyType = {
  alg: 'EdDSA',
  kty: 'OKP',
  crv: 'Ed25519'
} as const

/**
 * True when a published key names a type this reader does not support.
 * A malformed key of a supported type is not an unknown type.
 */
export function isUnknownKeyType(key: unknown): boolean {
  if (!key || typeof key !== 'object') {
    return false
  }
  const candidate = key as PublishedJWK
  return (
    Object.keys(expectedKeyType) as Array<keyof typeof expectedKeyType>
  ).some((field) => {
    const value = candidate[field]
    return typeof value === 'string' && value !== expectedKeyType[field]
  })
}

/**
 * Drops keys whose published type this reader does not support.
 * Malformed keys of a supported type stay in the set so validation can reject them.
 */
export function selectSupportedKeys(keys: unknown): unknown[] {
  if (!Array.isArray(keys)) {
    return []
  }
  return keys.filter((key) => !isUnknownKeyType(key))
}
