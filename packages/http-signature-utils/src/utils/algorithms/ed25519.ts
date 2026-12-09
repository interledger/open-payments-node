import {
  createPublicKey,
  generateKeyPairSync,
  KeyObject,
  sign as nodeSign
} from 'crypto'
import type { PrivateKey, SignatureAlgorithm } from '.'
import type { JWK } from '../jwk'

// RFC 8037 (OKP keys) and RFC 9864 (fully-specified `Ed25519`)
const JWK_ALGS = ['EdDSA', 'Ed25519']

export const ed25519: SignatureAlgorithm = {
  name: 'ed25519',

  matchesJwk: (jwk: JWK) =>
    jwk.kty === 'OKP' && jwk.crv === 'Ed25519' && JWK_ALGS.includes(jwk.alg),

  matchesPrivateKey: (privateKey: PrivateKey) =>
    privateKey instanceof KeyObject
      ? privateKey.asymmetricKeyType === 'ed25519'
      : privateKey.algorithm.name === 'Ed25519',

  generateKey: () => generateKeyPairSync('ed25519').privateKey,

  toPublicJwk: (privateKey: KeyObject) => {
    const { kty, crv, x } = createPublicKey(privateKey).export({
      format: 'jwk'
    })
    if (kty !== 'OKP' || crv !== 'Ed25519' || !x) {
      throw new Error('Key is not EdDSA-Ed25519')
    }
    return { alg: 'EdDSA', kty, crv, x }
  },

  sign: async (privateKey: PrivateKey, data: Uint8Array) =>
    privateKey instanceof KeyObject
      ? nodeSign(null, data, privateKey)
      : new Uint8Array(
          await crypto.subtle.sign(
            { name: 'Ed25519' },
            privateKey,
            new Uint8Array(data)
          )
        ),

  verify: async (publicKey: JWK, data: Uint8Array, signature: Uint8Array) => {
    try {
      const key = await crypto.subtle.importKey(
        'jwk',
        { kty: publicKey.kty, crv: publicKey.crv, x: publicKey.x },
        { name: 'Ed25519' },
        false,
        ['verify']
      )
      return await crypto.subtle.verify(
        { name: 'Ed25519' },
        key,
        new Uint8Array(signature),
        new Uint8Array(data)
      )
    } catch {
      return false
    }
  }
}
