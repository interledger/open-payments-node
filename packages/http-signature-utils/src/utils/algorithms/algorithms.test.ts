import { generateKeyPairSync } from 'crypto'
import {
  getAlgorithm,
  getAlgorithmForJwk,
  getAlgorithmForPrivateKey,
  registerAlgorithm
} from '.'
import { generateJwk } from '../jwk'
import { ecdsaP256 } from '../../test/ecdsa-p256'

describe('algorithms', (): void => {
  test('registers ed25519 by default', (): void => {
    expect(getAlgorithm('ed25519')).toBeDefined()
    expect(getAlgorithm(ecdsaP256.name)).toBeUndefined()
  })

  test.each`
    alg
    ${'EdDSA'}
    ${'Ed25519'}
  `('finds ed25519 for an Ed25519 JWK with alg $alg', ({ alg }): void => {
    const jwk = { ...generateJwk({ keyId: 'k' }), alg }
    expect(getAlgorithmForJwk(jwk)?.name).toBe('ed25519')
  })

  test.each`
    title                       | jwk
    ${'unknown key type'}       | ${{ kid: 'k', alg: 'ML-DSA-65', kty: 'AKP', pub: 'abc' }}
    ${'Ed448 key'}              | ${{ kid: 'k', alg: 'EdDSA', kty: 'OKP', crv: 'Ed448', x: 'abc' }}
    ${'OKP key with wrong alg'} | ${{ kid: 'k', alg: 'ES256', kty: 'OKP', crv: 'Ed25519', x: 'abc' }}
  `('returns undefined for an $title', ({ jwk }): void => {
    expect(getAlgorithmForJwk(jwk)).toBeUndefined()
  })

  test('returns undefined for an unsupported private key', (): void => {
    expect(
      getAlgorithmForPrivateKey(generateKeyPairSync('ed448').privateKey)
    ).toBeUndefined()
  })

  test('finds ed25519 for a Web Crypto private key', async (): Promise<void> => {
    const keyPair = (await crypto.subtle.generateKey('Ed25519', false, [
      'sign',
      'verify'
    ])) as CryptoKeyPair
    expect(getAlgorithmForPrivateKey(keyPair.privateKey)?.name).toBe('ed25519')
  })

  describe('with a registered algorithm', (): void => {
    beforeAll((): void => {
      registerAlgorithm(ecdsaP256)
    })

    test('finds the algorithm for its keys', (): void => {
      const privateKey = ecdsaP256.generateKey()
      const jwk = generateJwk({ keyId: 'k', privateKey })
      expect(jwk).toEqual({
        kid: 'k',
        alg: 'ES256',
        kty: 'EC',
        crv: 'P-256',
        x: expect.any(String),
        y: expect.any(String)
      })
      expect(getAlgorithmForJwk(jwk)).toBe(ecdsaP256)
      expect(getAlgorithmForPrivateKey(privateKey)).toBe(ecdsaP256)
    })

    test('signs and verifies', async (): Promise<void> => {
      const privateKey = ecdsaP256.generateKey()
      const jwk = generateJwk({ keyId: 'k', privateKey })
      const data = new TextEncoder().encode('hello')
      const signature = await ecdsaP256.sign(privateKey, data)
      await expect(ecdsaP256.verify(jwk, data, signature)).resolves.toBe(true)
      await expect(
        ecdsaP256.verify(jwk, new TextEncoder().encode('bye'), signature)
      ).resolves.toBe(false)
    })
  })
})
