import { validateSignatureHeaders, validateSignature } from './validation'
import { createHeaders } from './headers'
import { RequestLike } from './signatures'
import { JWK } from './jwk'
import { TestKeys, generateTestKeys } from '../test-utils/keys'
import { createContentDigestHeader } from 'httpbis-digest-headers'
import { selectSupportedKeys } from './algorithms'

describe('Signature Verification', (): void => {
  let testKeys: TestKeys

  beforeEach((): void => {
    testKeys = generateTestKeys()
  })
  test.each`
    title                                 | withAuthorization | withRequestBody
    ${''}                                 | ${true}           | ${true}
    ${' without an authorization header'} | ${false}          | ${true}
    ${' without a request body'}          | ${true}           | ${false}
  `(
    'can validate signature headers and signature',
    async ({ withAuthorization, withRequestBody }): Promise<void> => {
      const testRequestBody = JSON.stringify({ foo: 'bar' })

      const headers = {}
      if (withAuthorization) {
        headers['authorization'] = 'GNAP test-access-token'
      }

      const request: RequestLike = {
        headers,
        method: 'GET',
        url: 'http://example.com/test'
      }
      if (withRequestBody) {
        request.body = testRequestBody
      }

      const contentAndSigHeaders = await createHeaders({
        request,
        privateKey: testKeys.privateKey,
        keyId: testKeys.publicKey.kid
      })
      const lowerHeaders = Object.fromEntries(
        Object.entries(contentAndSigHeaders).map(([k, v]) => [
          k.toLowerCase(),
          v
        ])
      )
      request.headers = { ...request.headers, ...lowerHeaders }

      expect(validateSignatureHeaders(request)).toEqual(true)
      await expect(
        validateSignature(testKeys.publicKey, request)
      ).resolves.toEqual(true)
    }
  )

  test('can validate a signature created with a Web Crypto (CryptoKey) private key', async (): Promise<void> => {
    const keyPair = await crypto.subtle.generateKey('Ed25519', true, [
      'sign',
      'verify'
    ])
    if (!('privateKey' in keyPair)) {
      throw new Error('expected a CryptoKeyPair')
    }
    const { privateKey, publicKey } = keyPair
    const jwk = await crypto.subtle.exportKey('jwk', publicKey)

    const request: RequestLike = {
      headers: {},
      method: 'GET',
      url: 'http://example.com/test'
    }

    const contentAndSigHeaders = await createHeaders({
      request,
      privateKey,
      keyId: 'web-crypto-key'
    })
    const lowerHeaders = Object.fromEntries(
      Object.entries(contentAndSigHeaders).map(([k, v]) => [k.toLowerCase(), v])
    )
    request.headers = { ...request.headers, ...lowerHeaders }

    const clientKey: JWK = {
      kid: 'web-crypto-key',
      alg: 'EdDSA',
      kty: 'OKP',
      crv: 'Ed25519',
      x: jwk.x as string
    }

    expect(validateSignatureHeaders(request)).toEqual(true)
    await expect(validateSignature(clientKey, request)).resolves.toEqual(true)
  })

  test.each`
    title                                                                               | sigInputHeader
    ${'fails if a component is not in lower case'}                                      | ${'sig1=("@METHOD" "@target-uri" "content-digest" "content-length" "content-type" "authorization");created=1618884473;keyid="gnap-key"'}
    ${'fails @method is missing'}                                                       | ${'sig1=("@target-uri" "content-digest" "content-length" "content-type");created=1618884473;keyid="gnap-key"'}
    ${'fails if @target-uri is missing'}                                                | ${'sig1=("@method" "content-digest" "content-length" "content-type");created=1618884473;keyid="gnap-key"'}
    ${'fails if @content-digest is missing while body is present'}                      | ${'sig1=("@method" "@target-uri" "content-length" "content-type");created=1618884473;keyid="gnap-key"'}
    ${'fails if authorization header is present in headers but not in signature input'} | ${'sig1=("@method" "@target-uri" "content-digest" "content-length" "content-type");created=1618884473;keyid="gnap-key"'}
  `(
    'validates signature header and $title',
    async ({ sigInputHeader }): Promise<void> => {
      const testRequestBody = JSON.stringify({ foo: 'bar' })
      const request = {
        headers: {
          'content-type': 'application/json',
          'content-digest': createContentDigestHeader(testRequestBody, [
            'sha-512'
          ]),
          'content-length': '1234',
          'signature-input': sigInputHeader,
          authorization: 'GNAP test-access-token'
        },
        method: 'GET',
        url: 'http://example.com/test',
        body: testRequestBody
      }
      expect(validateSignatureHeaders(request)).toBe(false)
    }
  )

  test('validates a signature that is not labelled sig1', async (): Promise<void> => {
    const request = await signedRequest(testKeys)
    request.headers['signature-input'] = (
      request.headers['signature-input'] as string
    ).replace(/^sig1=/, 'sigb=')
    request.headers['signature'] = (
      request.headers['signature'] as string
    ).replace(/^sig1=/, 'sigb=')

    expect(validateSignatureHeaders(request)).toEqual(true)
    await expect(
      validateSignature(testKeys.publicKey, request)
    ).resolves.toEqual(true)
  })

  test('accepts a request when this key signed one of several signatures', async (): Promise<void> => {
    const request = await signedRequest(testKeys)
    const other = generateTestKeys()
    const otherRequest = await signedRequest(other)
    request.headers['signature-input'] =
      `${request.headers['signature-input']}, ${(
        otherRequest.headers['signature-input'] as string
      ).replace(/^sig1=/, 'sig2=')}`
    request.headers['signature'] = `${request.headers['signature']}, ${(
      otherRequest.headers['signature'] as string
    ).replace(/^sig1=/, 'sig2=')}`

    await expect(
      validateSignature(testKeys.publicKey, request)
    ).resolves.toEqual(true)
  })

  test('rejects a signature whose alg does not match the key', async (): Promise<void> => {
    const request = await signedRequest(testKeys)
    request.headers['signature-input'] =
      `${request.headers['signature-input']};alg="rsa-pss-sha512"`

    await expect(
      validateSignature(testKeys.publicKey, request)
    ).resolves.toEqual(false)
  })

  test('rejects an unsupported key type', async (): Promise<void> => {
    const request = await signedRequest(testKeys)
    const unsupported: JWK = {
      kid: testKeys.publicKey.kid,
      alg: 'RS256',
      kty: 'RSA',
      n: 'abc',
      e: 'AQAB'
    }

    await expect(validateSignature(unsupported, request)).resolves.toEqual(
      false
    )
  })

  test('keeps supported keys and drops unknown key types from a JWKS', (): void => {
    const supported = testKeys.publicKey
    expect(
      selectSupportedKeys([
        supported,
        { kid: 'other', alg: 'RS256', kty: 'RSA', n: 'abc', e: 'AQAB' },
        {
          kid: 'private',
          alg: 'EdDSA',
          kty: 'OKP',
          crv: 'Ed25519',
          x: 'abc',
          d: 'secret'
        }
      ])
    ).toEqual([supported])
  })
})

async function signedRequest(testKeys: TestKeys): Promise<RequestLike> {
  const request: RequestLike = {
    headers: {},
    method: 'GET',
    url: 'http://example.com/test'
  }
  const contentAndSigHeaders = await createHeaders({
    request,
    privateKey: testKeys.privateKey,
    keyId: testKeys.publicKey.kid
  })
  request.headers = Object.fromEntries(
    Object.entries(contentAndSigHeaders).map(([k, v]) => [k.toLowerCase(), v])
  )
  return request
}
