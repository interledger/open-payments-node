import {
  createPublicKey,
  generateKeyPairSync,
  KeyObject,
  sign as nodeSign
} from 'crypto'
import type { PrivateKey, SignatureAlgorithm } from '../utils/algorithms'
import type { JWK } from '../utils/jwk'

/**
 * A second signature algorithm, used only in tests to show that signing, verification and
 * key handling don't depend on Ed25519. Not registered by default.
 */
export const ecdsaP256: SignatureAlgorithm = {
  name: 'ecdsa-p256-sha256',

  matchesJwk: (jwk: JWK) =>
    jwk.kty === 'EC' && jwk.crv === 'P-256' && jwk.alg === 'ES256',

  matchesPrivateKey: (privateKey: PrivateKey) =>
    privateKey instanceof KeyObject
      ? privateKey.asymmetricKeyType === 'ec' &&
        privateKey.asymmetricKeyDetails?.namedCurve === 'prime256v1'
      : privateKey.algorithm.name === 'ECDSA' &&
        (privateKey.algorithm as EcKeyAlgorithm).namedCurve === 'P-256',

  generateKey: () =>
    generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey,

  toPublicJwk: (privateKey: KeyObject) => {
    const { kty, crv, x, y } = createPublicKey(privateKey).export({
      format: 'jwk'
    })
    if (kty !== 'EC' || crv !== 'P-256' || !x || !y) {
      throw new Error('Key is not ECDSA P-256')
    }
    return { alg: 'ES256', kty, crv, x, y }
  },

  sign: async (privateKey: PrivateKey, data: Uint8Array) => {
    if (!(privateKey instanceof KeyObject)) {
      throw new Error('Only KeyObject keys are supported in tests')
    }
    return nodeSign('sha256', data, {
      key: privateKey,
      dsaEncoding: 'ieee-p1363'
    })
  },

  verify: async (publicKey: JWK, data: Uint8Array, signature: Uint8Array) => {
    try {
      const key = await crypto.subtle.importKey(
        'jwk',
        {
          kty: publicKey.kty,
          crv: publicKey.crv,
          x: publicKey.x,
          y: publicKey.y as string
        },
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['verify']
      )
      return await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        key,
        new Uint8Array(signature),
        new Uint8Array(data)
      )
    } catch {
      return false
    }
  }
}
