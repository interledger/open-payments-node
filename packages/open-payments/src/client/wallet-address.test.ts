import { createWalletAddressRoutes } from './wallet-address'
import { OpenAPI, HttpMethod } from '@interledger/openapi'
import {
  createTestDeps,
  mockDIDDocument,
  mockJwk,
  mockWalletAddress
} from '../test/helpers'
import * as requestors from './requests'
import { getWalletAddressServerOpenAPI } from '../openapi'
import { BaseDeps } from '.'

jest.mock('./requests', () => {
  return {
    // https://jestjs.io/docs/jest-object#jestmockmodulename-factory-options
    __esModule: true,
    ...jest.requireActual('./requests')
  }
})

describe('wallet-address', (): void => {
  let openApi: OpenAPI
  let deps: BaseDeps

  beforeAll(async () => {
    openApi = await getWalletAddressServerOpenAPI()
    deps = await createTestDeps()
  })

  describe('routes', (): void => {
    const walletAddress = mockWalletAddress()

    describe('get', (): void => {
      test.each`
        validateResponses | description
        ${true}           | ${'with response validation'}
        ${false}          | ${'without response validation'}
      `(
        'calls get method $description',
        async ({ validateResponses }): Promise<void> => {
          const mockResponseValidator = ({ path, method }) =>
            path === '/' && method === HttpMethod.GET

          jest
            .spyOn(openApi, 'createResponseValidator')
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .mockImplementation(mockResponseValidator as any)

          const getSpy = jest
            .spyOn(requestors, 'get')
            .mockResolvedValueOnce(walletAddress)

          await createWalletAddressRoutes({
            ...deps,
            openApi: validateResponses ? openApi : undefined
          }).get({ url: walletAddress.id })

          expect(getSpy).toHaveBeenCalledWith(
            deps,
            { url: walletAddress.id },
            validateResponses ? true : undefined
          )
        }
      )
    })

    describe('getKeys', (): void => {
      test.each`
        validateResponses | description
        ${true}           | ${'with response validation'}
        ${false}          | ${'without response validation'}
      `(
        'calls get method $description',
        async ({ validateResponses }): Promise<void> => {
          const responseValidator = jest.fn()
          const mockResponseValidator = ({ path, method }) =>
            path === '/jwks.json' && method === HttpMethod.GET
              ? responseValidator
              : undefined

          jest
            .spyOn(openApi, 'createResponseValidator')
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .mockImplementation(mockResponseValidator as any)

          const supported = mockJwk()
          const getSpy = jest
            .spyOn(requestors, 'get')
            .mockImplementation(async (_deps, _args, validator, transform) => {
              const body = {
                keys: [
                  supported,
                  {
                    kid: 'rsa-key',
                    alg: 'RS256',
                    kty: 'RSA',
                    n: 'abc',
                    e: 'AQAB'
                  }
                ]
              }
              const filtered = transform ? transform(body) : body
              if (validator) {
                validator({ status: 201, body: filtered })
              }
              return filtered
            })

          await createWalletAddressRoutes({
            ...deps,
            openApi: validateResponses ? openApi : undefined
          }).getKeys({ url: walletAddress.id })

          expect(getSpy).toHaveBeenCalledWith(
            deps,
            {
              url: `${walletAddress.id}/jwks.json`
            },
            validateResponses ? responseValidator : undefined,
            expect.any(Function)
          )
          if (validateResponses) {
            expect(responseValidator).toHaveBeenCalledWith({
              status: 201,
              body: { keys: [supported] }
            })
          }
        }
      )

      const mockKeysResponse = (keys: unknown[]): void => {
        jest
          .spyOn(requestors, 'get')
          .mockImplementation(async (_deps, _args, validator, transform) => {
            const body = { keys }
            const filtered = transform ? transform(body) : body
            if (validator) {
              validator({ status: 200, body: filtered })
            }
            return filtered
          })
      }

      test('drops keys whose type this client cannot verify', async (): Promise<void> => {
        const supported = mockJwk()
        mockKeysResponse([
          supported,
          { kid: 'rsa-key', alg: 'RS256', kty: 'RSA', n: 'abc', e: 'AQAB' }
        ])

        await expect(
          createWalletAddressRoutes(deps).getKeys({ url: walletAddress.id })
        ).resolves.toEqual({ keys: [supported] })
      })

      test('keeps a malformed Ed25519 key so validation can reject it', async (): Promise<void> => {
        jest.restoreAllMocks()
        const supported = mockJwk()
        const malformed = {
          kid: 'broken',
          alg: 'EdDSA',
          kty: 'OKP',
          crv: 'Ed25519'
        }
        const httpClient = {
          get: jest.fn().mockResolvedValue({
            status: 200,
            json: async () => ({ keys: [supported, malformed] })
          })
        }

        await expect(
          createWalletAddressRoutes({
            ...deps,
            // The shared GET handler wraps validator failures.
            httpClient: httpClient as unknown as BaseDeps['httpClient'],
            openApi
          }).getKeys({
            url: walletAddress.id
          })
        ).rejects.toMatchObject({
          name: 'OpenPaymentsClientError',
          description: 'Could not validate OpenAPI response'
        })
      })

      test('rejects a public key that includes private material', async (): Promise<void> => {
        jest.restoreAllMocks()
        mockKeysResponse([{ ...mockJwk(), d: 'secret' }])

        await expect(
          createWalletAddressRoutes(deps).getKeys({ url: walletAddress.id })
        ).rejects.toThrow('Public JWK must not contain private material')
      })

      test('rejects private material on a key this client would skip', async (): Promise<void> => {
        jest.restoreAllMocks()
        mockKeysResponse([
          mockJwk(),
          {
            kid: 'rsa-key',
            alg: 'RS256',
            kty: 'RSA',
            n: 'abc',
            e: 'AQAB',
            d: 'secret'
          }
        ])

        await expect(
          createWalletAddressRoutes(deps).getKeys({ url: walletAddress.id })
        ).rejects.toThrow('Public JWK must not contain private material')
      })
    })

    describe('getDIDDocument', (): void => {
      test.each`
        validateResponses | description
        ${true}           | ${'with response validation'}
        ${false}          | ${'without response validation'}
      `(
        'calls get method $description',
        async ({ validateResponses }): Promise<void> => {
          const mockResponseValidator = ({ path, method }) =>
            path === '/did.json' && method === HttpMethod.GET

          jest
            .spyOn(openApi, 'createResponseValidator')
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .mockImplementation(mockResponseValidator as any)

          const getSpy = jest
            .spyOn(requestors, 'get')
            .mockResolvedValueOnce([mockDIDDocument()])

          await createWalletAddressRoutes({
            ...deps,
            openApi: validateResponses ? openApi : undefined
          }).getDIDDocument({ url: walletAddress.id })

          expect(getSpy).toHaveBeenCalledWith(
            deps,
            { url: `${walletAddress.id}/did.json` },
            validateResponses ? true : undefined
          )
        }
      )
    })
  })
})
