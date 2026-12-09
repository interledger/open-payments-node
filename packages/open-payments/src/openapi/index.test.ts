import { HttpMethod } from '@interledger/openapi'
import {
  getResourceServerOpenAPI,
  getAuthServerOpenAPI,
  getWalletAddressServerOpenAPI
} from '.'

describe('OpenAPI', (): void => {
  describe('getResourceServerOpenAPI', () => {
    test('properly generates API paths', async () => {
      const openApi = await getResourceServerOpenAPI()

      expect(openApi).toBeDefined()
      expect(Object.keys(openApi.paths)).toEqual(
        expect.arrayContaining([
          '/incoming-payments',
          '/outgoing-payments',
          '/quotes',
          '/incoming-payments/{id}',
          '/incoming-payments/{id}/complete',
          '/outgoing-payments/{id}',
          '/quotes/{id}'
        ])
      )
    })
  })

  describe('getAuthServerOpenAPI', () => {
    test('properly generates API paths', async () => {
      const openApi = await getAuthServerOpenAPI()

      expect(openApi).toBeDefined()
      expect(Object.keys(openApi.paths)).toEqual(
        expect.arrayContaining(['/', '/continue/{id}', '/token/{id}'])
      )
    })
  })

  describe('wallet address key set validation', () => {
    const ed25519Key = {
      kid: 'key-1',
      alg: 'EdDSA',
      kty: 'OKP',
      crv: 'Ed25519',
      x: '11qYAYKxCrfVS_7TyWQHOg7hcvPapiMlrwIaaPcHURo'
    }

    test.each`
      title                                       | keys
      ${'an Ed25519 key'}                         | ${[ed25519Key]}
      ${'an Ed25519 key and an unknown key type'} | ${[ed25519Key, { kid: 'key-2', alg: 'ML-DSA-65', kty: 'AKP', pub: 'abc' }]}
    `('accepts $title', async ({ keys }) => {
      const openApi = await getWalletAddressServerOpenAPI()
      const validate = openApi.createResponseValidator({
        path: '/jwks.json',
        method: HttpMethod.GET
      })
      expect(validate({ status: 200, body: { keys } })).toBe(true)
    })

    test('rejects a key without kty', async () => {
      const openApi = await getWalletAddressServerOpenAPI()
      const validate = openApi.createResponseValidator({
        path: '/jwks.json',
        method: HttpMethod.GET
      })
      const { kty: _, ...key } = ed25519Key // eslint-disable-line @typescript-eslint/no-unused-vars
      expect(() => validate({ status: 200, body: { keys: [key] } })).toThrow()
    })
  })

  describe('getWalletAddressServerOpenAPI', () => {
    test('properly generates API paths', async () => {
      const openApi = await getWalletAddressServerOpenAPI()

      expect(openApi).toBeDefined()
      expect(Object.keys(openApi.paths)).toEqual(
        expect.arrayContaining(['/', '/jwks.json'])
      )
    })
  })
})
