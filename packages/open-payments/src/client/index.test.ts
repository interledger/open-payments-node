import {
  createAuthenticatedClient,
  createUnauthenticatedClient,
  OpenPaymentsClientError
} from '.'
import fs from 'fs'
import assert from 'assert'
import { generateKeyPairSync } from 'crypto'
import { silentLogger } from '../test/helpers'

describe('Client', (): void => {
  const TMP_DIR = './tmp'

  beforeEach(async (): Promise<void> => {
    fs.rmSync(TMP_DIR, { recursive: true, force: true })
  })

  afterEach(async (): Promise<void> => {
    fs.rmSync(TMP_DIR, { recursive: true, force: true })
  })

  describe('createAuthenticatedClient', (): void => {
    test('properly loads key with privateKey as file path', async (): Promise<void> => {
      const keypair = generateKeyPairSync('ed25519')
      const keyFilePath = `${TMP_DIR}/test-private-key.pem`
      fs.mkdirSync(TMP_DIR)
      fs.writeFileSync(
        keyFilePath,
        keypair.privateKey.export({ format: 'pem', type: 'pkcs8' })
      )
      assert.ok(fs.existsSync(keyFilePath))

      await expect(
        createAuthenticatedClient({
          keyId: 'keyid-1',
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          privateKey: keyFilePath,
          logger: silentLogger
        })
      ).resolves.toBeDefined()
    })

    test('properly loads key with privateKey as KeyObject', async (): Promise<void> => {
      const keypair = generateKeyPairSync('ed25519')

      await expect(
        createAuthenticatedClient({
          logger: silentLogger,
          keyId: 'keyid-1',
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          privateKey: keypair.privateKey
        })
      ).resolves.toBeDefined()
    })

    test('properly loads key with privateKey as Buffer', async (): Promise<void> => {
      const keypair = generateKeyPairSync('ed25519')

      await expect(
        createAuthenticatedClient({
          logger: silentLogger,
          keyId: 'keyid-1',
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          privateKey: Buffer.from(
            keypair.privateKey.export({ format: 'pem', type: 'pkcs8' })
          )
        })
      ).resolves.toBeDefined()
    })

    test('properly loads key with privateKey as CryptoKey', async (): Promise<void> => {
      const keyPair = await crypto.subtle.generateKey('Ed25519', true, [
        'sign',
        'verify'
      ])
      if (!('privateKey' in keyPair)) {
        throw new Error('expected a CryptoKeyPair')
      }
      const { privateKey } = keyPair

      await expect(
        createAuthenticatedClient({
          logger: silentLogger,
          keyId: 'keyid-1',
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          privateKey
        })
      ).resolves.toBeDefined()
    })

    test('properly creates the client if a custom authenticated request interceptor is passed', async (): Promise<void> => {
      await expect(
        createAuthenticatedClient({
          logger: silentLogger,
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          authenticatedRequestInterceptor: (config) => config
        })
      ).resolves.toBeDefined()
    })

    test('throws error if could not load private key as Buffer', async (): Promise<void> => {
      expect.assertions(2)
      try {
        await createAuthenticatedClient({
          logger: silentLogger,
          keyId: 'keyid-1',
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          privateKey: Buffer.from('')
        })
      } catch (error) {
        assert.ok(error instanceof OpenPaymentsClientError)
        expect(error.message).toBe(
          'Could not load private key when creating authenticated client'
        )
        expect(error.description).toBe('Key is not a valid file')
      }
    })

    test('creates the client with several signing keys', async (): Promise<void> => {
      await expect(
        createAuthenticatedClient({
          logger: silentLogger,
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          signingKeys: [
            {
              keyId: 'keyid-1',
              privateKey: generateKeyPairSync('ed25519').privateKey
            },
            {
              keyId: 'keyid-2',
              privateKey: generateKeyPairSync('ed25519').privateKey
            }
          ]
        })
      ).resolves.toBeDefined()
    })

    test('throws error if the private key type is not supported', async (): Promise<void> => {
      expect.assertions(2)
      try {
        await createAuthenticatedClient({
          logger: silentLogger,
          keyId: 'keyid-1',
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          privateKey: generateKeyPairSync('ed448').privateKey
        })
      } catch (error) {
        assert.ok(error instanceof OpenPaymentsClientError)
        expect(error.message).toBe(
          'Could not load private key when creating authenticated client'
        )
        expect(error.description).toBe('Key is not a supported signing key')
      }
    })

    test('throws error if both signingKeys and privateKey are provided', async (): Promise<void> => {
      const privateKey = generateKeyPairSync('ed25519').privateKey
      await expect(
        createAuthenticatedClient({
          logger: silentLogger,
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          keyId: 'keyid-1',
          privateKey,
          signingKeys: [{ keyId: 'keyid-2', privateKey }]
        } as unknown as Parameters<typeof createAuthenticatedClient>[0])
      ).rejects.toThrow('Invalid arguments when creating authenticated client.')
    })

    test('throws error if could not load private key', async (): Promise<void> => {
      expect.assertions(2)
      try {
        await createAuthenticatedClient({
          logger: silentLogger,
          keyId: 'keyid-1',
          walletAddressUrl: 'http://localhost:1000/.well-known/pay',
          privateKey: '/incorrect/path/'
        })
      } catch (error) {
        assert.ok(error instanceof OpenPaymentsClientError)
        expect(error.message).toBe(
          'Could not load private key when creating authenticated client'
        )
        expect(error.description).toBe('Key is not a valid path or file')
      }
    })

    test.each`
      keyId          | privateKey
      ${'my-key-id'} | ${'my-private-key'}
      ${'my-key-id'} | ${undefined}
      ${undefined}   | ${'my-private-key'}
    `(
      'throws an error if both authenticatedRequestInterceptor and privateKey or keyId are provided',
      async ({ keyId, privateKey }) => {
        expect.assertions(2)
        try {
          // @ts-expect-error Invalid args
          await createAuthenticatedClient({
            logger: silentLogger,
            keyId: keyId,
            walletAddressUrl: 'http://localhost:1000/.well-known/pay',
            privateKey: privateKey,
            authenticatedRequestInterceptor: (config) => config
          })
        } catch (error) {
          assert.ok(error instanceof OpenPaymentsClientError)
          expect(error.message).toBe(
            'Invalid arguments when creating authenticated client.'
          )
          expect(error.description).toBe(
            'Both `authenticatedRequestInterceptor` and `privateKey`/`keyId` were provided. Please use only one of these options.'
          )
        }
      }
    )
  })

  describe('createUnauthenticatedClient', (): void => {
    test('creates client without arguments', async (): Promise<void> => {
      await expect(createUnauthenticatedClient()).resolves.toBeDefined()
    })
  })
})
