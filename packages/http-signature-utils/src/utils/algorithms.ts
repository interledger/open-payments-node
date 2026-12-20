import { JWK } from './jwk'

export interface SignatureAlgorithm {
  /** JWK `alg` value published for this key type. */
  jwkAlg: string
  /** RFC 9421 `alg` parameter, when a signer includes one. */
  httpAlg: string
  matches: (key: JWK) => boolean
  verify: (
    key: JWK,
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
    key.d === undefined,
  verify: async (key, data, signature) => {
    const publicKey = await crypto.subtle.importKey(
      'jwk',
      {
        kty: key.kty,
        crv: key.crv,
        x: key.x,
        alg: key.alg,
        ext: true
      },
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

export function algorithmForKey(key: JWK): SignatureAlgorithm | undefined {
  return signatureAlgorithms.find((algorithm) => algorithm.matches(key))
}

export function isSupportedKey(key: unknown): key is JWK {
  if (!key || typeof key !== 'object') {
    return false
  }
  const candidate = key as JWK
  return (
    typeof candidate.kid === 'string' &&
    candidate.kid.length > 0 &&
    algorithmForKey(candidate) !== undefined
  )
}

/**
 * Keeps keys this reader can verify and drops the rest.
 * A JWKS that also publishes an unknown key type stays usable.
 */
export function selectSupportedKeys(keys: unknown): JWK[] {
  if (!Array.isArray(keys)) {
    return []
  }
  return keys.filter(isSupportedKey)
}
