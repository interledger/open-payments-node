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
          const getSpy = jest.spyOn(requestors, 'get').mockResolvedValueOnce({
            keys: [
              supported,
              { kid: 'rsa-key', alg: 'RS256', kty: 'RSA', n: 'abc', e: 'AQAB' }
            ]
          })

          await createWalletAddressRoutes({
            ...deps,
            openApi: validateResponses ? openApi : undefined
          }).getKeys({ url: walletAddress.id })

          expect(getSpy).toHaveBeenCalledWith(deps, {
            url: `${walletAddress.id}/jwks.json`
          })
          if (validateResponses) {
            expect(responseValidator).toHaveBeenCalledWith({
              status: 200,
              body: { keys: [supported] }
            })
          }
        }
      )

      test('drops keys whose type this client cannot verify', async (): Promise<void> => {
        const supported = mockJwk()
        jest.spyOn(requestors, 'get').mockResolvedValueOnce({
          keys: [
            supported,
            { kid: 'rsa-key', alg: 'RS256', kty: 'RSA', n: 'abc', e: 'AQAB' }
          ]
        })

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
        jest.spyOn(requestors, 'get').mockResolvedValueOnce({
          keys: [supported, malformed]
        })

        await expect(
          createWalletAddressRoutes({ ...deps, openApi }).getKeys({
            url: walletAddress.id
          })
        ).rejects.toBeDefined()
      })

      test('rejects a public key that includes private material', async (): Promise<void> => {
        jest.restoreAllMocks()
        jest.spyOn(requestors, 'get').mockResolvedValueOnce({
          keys: [{ ...mockJwk(), d: 'secret' }]
        })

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
