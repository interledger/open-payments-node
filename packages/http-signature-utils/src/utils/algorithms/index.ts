import { createPrivateKey, KeyObject, type KeyLike } from 'crypto'
import { JWK, PublicKeyMembers } from '../jwk'
import { ed25519 } from './ed25519'

export type PrivateKey = KeyObject | CryptoKey

/**
 * A signature algorithm that can be used to sign and verify Open Payments requests.
 *
 * Adding support for a new algorithm means adding one of these and registering it.
 * Nothing else in this library, or in the Open Payments client, is algorithm-specific.
 */
export interface SignatureAlgorithm {
  /** The algorithm's name in the HTTP Signature Algorithms registry (RFC 9421), e.g. `ed25519`. */
  name: string
  /** Whether a public JWK is a key for this algorithm. */
  matchesJwk(jwk: JWK): boolean
  /** Whether a private key is a key for this algorithm. */
  matchesPrivateKey(privateKey: PrivateKey): boolean
  /** Generates a new private key. */
  generateKey(): KeyObject
  /** The public JWK members of a private key, without `kid`. */
  toPublicJwk(privateKey: KeyObject): PublicKeyMembers
  sign(privateKey: PrivateKey, data: Uint8Array): Promise<Uint8Array>
  /** Resolves to false if the signature or the key is invalid. */
  verify(
    publicKey: JWK,
    data: Uint8Array,
    signature: Uint8Array
  ): Promise<boolean>
}

const algorithms = new Map<string, SignatureAlgorithm>([
  [ed25519.name, ed25519]
])

/**
 * Registers a signature algorithm, replacing any algorithm registered under the same name.
 */
export function registerAlgorithm(algorithm: SignatureAlgorithm): void {
  algorithms.set(algorithm.name, algorithm)
}

export function getAlgorithm(name: string): SignatureAlgorithm | undefined {
  return algorithms.get(name)
}

/**
 * Returns the algorithm for a public JWK, or undefined if the key type isn't supported.
 */
export function getAlgorithmForJwk(jwk: JWK): SignatureAlgorithm | undefined {
  for (const algorithm of algorithms.values()) {
    if (algorithm.matchesJwk(jwk)) {
      return algorithm
    }
  }
}

/**
 * Returns the algorithm for a private key, or undefined if the key type isn't supported.
 */
export function getAlgorithmForPrivateKey(
  privateKey: PrivateKey
): SignatureAlgorithm | undefined {
  for (const algorithm of algorithms.values()) {
    if (algorithm.matchesPrivateKey(privateKey)) {
      return algorithm
    }
  }
}

export function toPrivateKey(key: KeyLike | CryptoKey): PrivateKey {
  if (key instanceof CryptoKey || key instanceof KeyObject) {
    return key
  }
  return createPrivateKey(key)
}
