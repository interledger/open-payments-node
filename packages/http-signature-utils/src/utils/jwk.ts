import { KeyObject } from 'crypto'
import { getAlgorithm, getAlgorithmForPrivateKey } from './algorithms'

/**
 * A public JSON Web Key. The key type (`kty`) and algorithm (`alg`) identify how
 * signatures made with the key are verified; the other members depend on the key type.
 */
export interface JWK extends PublicKeyMembers {
  kid: string
}

/** The members of a public JWK other than `kid`. */
export interface PublicKeyMembers {
  alg: string
  kty: string
  use?: 'sig'
  crv?: string
  x?: string
  [member: string]: unknown
}

/**
 * Creates the public JWK for a private key. If no private key is given, a new key is
 * generated with the given algorithm (default `ed25519`).
 */
export const generateJwk = ({
  privateKey: providedPrivateKey,
  keyId,
  algorithm: algorithmName = 'ed25519'
}: {
  privateKey?: KeyObject
  keyId: string
  algorithm?: string
}): JWK => {
  if (!keyId.trim()) {
    throw new Error('KeyId cannot be empty')
  }

  const algorithm = providedPrivateKey
    ? getAlgorithmForPrivateKey(providedPrivateKey)
    : getAlgorithm(algorithmName)
  if (!algorithm) {
    throw new Error('Key is not a supported signing key')
  }

  const privateKey = providedPrivateKey ?? algorithm.generateKey()

  return {
    ...algorithm.toPublicJwk(privateKey),
    kid: keyId
  }
}
