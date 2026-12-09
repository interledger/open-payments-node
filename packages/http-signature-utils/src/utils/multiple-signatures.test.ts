import { KeyObject, sign } from 'crypto'
import { createHeaders, getKeyId, getKeyIds } from './headers'
import { generateJwk, JWK } from './jwk'
import { registerAlgorithm } from './algorithms'
import { RequestLike, RequestSigningKey } from './signatures'
import {
  validateSignature,
  validateSignatureHeaders,
  verifySignatures
} from './validation'
import { ecdsaP256 } from '../test/ecdsa-p256'
import { generateTestKeys } from '../test-utils/keys'

interface TestKey {
  jwk: JWK
  signingKey: RequestSigningKey & { privateKey: KeyObject }
}

const ed25519Key = (keyId = 'ed-key'): TestKey => {
  const { privateKey } = generateTestKeys()
  return {
    jwk: generateJwk({ keyId, privateKey }),
    signingKey: { privateKey, keyId }
  }
}

const ecdsaKey = (keyId = 'ec-key'): TestKey => {
  const privateKey = ecdsaP256.generateKey()
  return {
    jwk: generateJwk({ keyId, privateKey }),
    signingKey: { privateKey, keyId }
  }
}

const signedRequest = async (
  signingKeys: RequestSigningKey[],
  { withBody = true } = {}
): Promise<RequestLike> => {
  const request: RequestLike = {
    method: 'POST',
    url: 'https://example.com/incoming-payments',
    headers: { authorization: 'GNAP token' },
    body: withBody ? JSON.stringify({ foo: 'bar' }) : undefined
  }
  const headers = await createHeaders({ request, signingKeys })
  request.headers = {
    ...request.headers,
    ...Object.fromEntries(
      Object.entries(headers).map(([name, value]) => [
        name.toLowerCase(),
        value as string
      ])
    )
  }
  return request
}

describe('multiple signatures', (): void => {
  beforeAll((): void => {
    registerAlgorithm(ecdsaP256)
  })

  test('signs with each key under its own label', async (): Promise<void> => {
    const ed = ed25519Key()
    const ec = ecdsaKey()
    const request = await signedRequest([ed.signingKey, ec.signingKey])

    const signatureInput = request.headers['signature-input'] as string
    expect(signatureInput).toMatch(
      /^sig1=\(.*keyid="ed-key".*, sig2=\(.*keyid="ec-key"/
    )
    expect(request.headers['signature']).toMatch(/^sig1=:.+:, sig2=:.+:$/)
    expect(getKeyIds(signatureInput)).toEqual(['ed-key', 'ec-key'])
    expect(getKeyId(signatureInput)).toEqual('ed-key')
    expect(validateSignatureHeaders(request)).toBe(true)
  })

  test('verifies every signature from a known key', async (): Promise<void> => {
    const ed = ed25519Key()
    const ec = ecdsaKey()
    const request = await signedRequest([ec.signingKey, ed.signingKey])

    await expect(verifySignatures(request, [ed.jwk, ec.jwk])).resolves.toEqual({
      valid: true,
      verified: [
        { label: 'sig1', keyId: 'ec-key', algorithm: 'ecdsa-p256-sha256' },
        { label: 'sig2', keyId: 'ed-key', algorithm: 'ed25519' }
      ]
    })
  })

  test('ignores a signature with an unknown keyid', async (): Promise<void> => {
    const ed = ed25519Key()
    const ec = ecdsaKey()
    const request = await signedRequest([ed.signingKey, ec.signingKey])

    await expect(verifySignatures(request, [ed.jwk])).resolves.toMatchObject({
      valid: true,
      verified: [{ label: 'sig1', keyId: 'ed-key' }]
    })
    await expect(validateSignature(ed.jwk, request)).resolves.toBe(true)
  })

  test('ignores a key of an unsupported type', async (): Promise<void> => {
    const ed = ed25519Key()
    const ec = ecdsaKey()
    const request = await signedRequest([ed.signingKey, ec.signingKey])
    const unsupported: JWK = { kid: 'ec-key', alg: 'X', kty: 'AKP', pub: 'a' }

    await expect(
      verifySignatures(request, [ed.jwk, unsupported])
    ).resolves.toMatchObject({ valid: true, verified: [{ keyId: 'ed-key' }] })
  })

  test('rejects the request if any known key signature is invalid', async (): Promise<void> => {
    const ed = ed25519Key()
    const ec = ecdsaKey()
    const request = await signedRequest([ed.signingKey, ec.signingKey])
    // sig2 claims the Ed25519 key's keyid but carries a different signature
    const sig1 = (request.headers['signature'] as string).split(', ')[0]
    request.headers['signature'] = `${sig1}, sig2=:${Buffer.from(
      sign(null, Buffer.from('x'), ed.signingKey.privateKey)
    ).toString('base64')}:`
    request.headers['signature-input'] = (
      request.headers['signature-input'] as string
    ).replace('keyid="ec-key"', 'keyid="ed-key"')

    await expect(verifySignatures(request, [ed.jwk])).resolves.toEqual({
      valid: false,
      verified: [{ label: 'sig1', keyId: 'ed-key', algorithm: 'ed25519' }],
      reason: 'sig2: invalid signature'
    })
  })

  test('rejects a request with no signature from a known key', async (): Promise<void> => {
    const request = await signedRequest([ed25519Key().signingKey])

    await expect(
      verifySignatures(request, [ed25519Key('other').jwk])
    ).resolves.toMatchObject({
      valid: false,
      reason: 'no signature from a known, supported key'
    })
  })

  test('rejects a signature whose alg does not match the key', async (): Promise<void> => {
    const ed = ed25519Key()
    const request = await signedRequest([ed.signingKey])
    request.headers['signature-input'] = (
      request.headers['signature-input'] as string
    ).replace(';keyid=', ';alg="ecdsa-p256-sha256";keyid=')

    await expect(verifySignatures(request, [ed.jwk])).resolves.toMatchObject({
      valid: false,
      reason: 'sig1: alg does not match the key'
    })
  })

  test('accepts a signature whose alg matches the key', async (): Promise<void> => {
    const ed = ed25519Key()
    const request: RequestLike = {
      method: 'GET',
      url: 'https://example.com/incoming-payments/1',
      headers: { authorization: 'GNAP token' }
    }
    const base = [
      '"@method": GET',
      '"@target-uri": https://example.com/incoming-payments/1',
      '"authorization": GNAP token',
      '"@signature-params": ("@method" "@target-uri" "authorization");alg="ed25519";keyid="ed-key"'
    ].join('\n')
    request.headers['signature-input'] =
      'sig1=("@method" "@target-uri" "authorization");alg="ed25519";keyid="ed-key"'
    request.headers['signature'] = `sig1=:${sign(
      null,
      Buffer.from(base),
      ed.signingKey.privateKey
    ).toString('base64')}:`

    await expect(validateSignature(ed.jwk, request)).resolves.toBe(true)
  })

  test('requires each signature to cover the required components', async (): Promise<void> => {
    const ed = ed25519Key()
    const ec = ecdsaKey()
    const request = await signedRequest([ed.signingKey, ec.signingKey])
    // sig2 covers only @method
    const sig1Input = (request.headers['signature-input'] as string).split(
      ', sig2='
    )[0]
    const created = Math.floor(Date.now() / 1000)
    const sig2Params = `("@method");created=${created};keyid="ec-key"`
    const sig2 = await ecdsaP256.sign(
      ec.signingKey.privateKey,
      Buffer.from(`"@method": POST\n"@signature-params": ${sig2Params}`)
    )
    request.headers['signature-input'] = `${sig1Input}, sig2=${sig2Params}`
    request.headers['signature'] = `${
      (request.headers['signature'] as string).split(', ')[0]
    }, sig2=:${Buffer.from(sig2).toString('base64')}:`

    expect(validateSignatureHeaders(request)).toBe(false)
    await expect(
      verifySignatures(request, [ed.jwk, ec.jwk])
    ).resolves.toMatchObject({
      valid: false,
      reason: 'sig2: missing required components'
    })
    // A weak signature from an unknown key is ignored
    await expect(verifySignatures(request, [ed.jwk])).resolves.toMatchObject({
      valid: true
    })
  })

  describe('maxAgeSeconds', (): void => {
    test('accepts a fresh signature', async (): Promise<void> => {
      const ed = ed25519Key()
      const request = await signedRequest([ed.signingKey])
      await expect(
        validateSignature(ed.jwk, request, { maxAgeSeconds: 60 })
      ).resolves.toBe(true)
    })

    test('rejects an old signature', async (): Promise<void> => {
      const ed = ed25519Key()
      jest.useFakeTimers({ now: Date.now() - 120_000 })
      const request = await signedRequest([ed.signingKey])
      jest.useRealTimers()

      await expect(
        verifySignatures(request, [ed.jwk], { maxAgeSeconds: 60 })
      ).resolves.toMatchObject({
        valid: false,
        reason: 'sig1: signature is too old'
      })
      await expect(validateSignature(ed.jwk, request)).resolves.toBe(true)
    })
  })

  describe('legacy format', (): void => {
    // The format sent by older SDKs: unquoted components and an unwrapped signature
    const legacyRequest = (key: TestKey): RequestLike => {
      const created = Math.floor(Date.now() / 1000)
      const params = `(@method @target-uri authorization);created=${created};keyid="${key.jwk.kid}"`
      const base = [
        '"@method": GET',
        '"@target-uri": https://example.com/incoming-payments/1',
        '"authorization": GNAP token',
        `"@signature-params": ${params}`
      ].join('\n')
      return {
        method: 'GET',
        url: 'https://example.com/incoming-payments/1',
        headers: {
          authorization: 'GNAP token',
          'signature-input': `sig1=${params}`,
          signature: sign(
            null,
            Buffer.from(base),
            key.signingKey.privateKey
          ).toString('base64')
        }
      }
    }

    test('accepts and reports a legacy signature', async (): Promise<void> => {
      const ed = ed25519Key()
      const request = legacyRequest(ed)
      const onLegacyFormat = jest.fn()

      expect(validateSignatureHeaders(request)).toBe(true)
      expect(getKeyId(request.headers['signature-input'] as string)).toBe(
        'ed-key'
      )
      await expect(
        verifySignatures(request, [ed.jwk], { onLegacyFormat })
      ).resolves.toMatchObject({ valid: true })
      expect(onLegacyFormat).toHaveBeenCalledWith({ keyId: 'ed-key' })
    })

    test('rejects a tampered legacy signature', async (): Promise<void> => {
      const ed = ed25519Key()
      const request = legacyRequest(ed)
      request.headers['authorization'] = 'GNAP other'

      await expect(validateSignature(ed.jwk, request)).resolves.toBe(false)
    })
  })

  test.each`
    title                        | signatureInput
    ${'keyid as last parameter'} | ${'sig1=("@method");created=1;keyid="a", sig2=("@method");keyid="b"'}
    ${'labels without keyid'}    | ${'sig1=("@method");created=1, sig2=("@method");keyid="b"'}
  `('getKeyIds handles $title', ({ signatureInput }): void => {
    expect(getKeyIds(signatureInput)).toEqual(
      signatureInput.includes('keyid="a"') ? ['a', 'b'] : ['b']
    )
  })
})
