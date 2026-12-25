import { getKeyId, getKeyIds } from './headers'

describe('headers', (): void => {
  describe('getKeyId', (): void => {
    test('extracts key id from signature input', async (): Promise<void> => {
      const keyId = 'gnap-rsa'
      const sigInput = `sig1=("@method" "@target-uri" "authorization");created=1618884473;keyid="${keyId}";nonce="NAOEJF12ER2";tag="gnap"`
      expect(getKeyId(sigInput)).toEqual(keyId)
    })

    test('returns undefined for missing key id', async (): Promise<void> => {
      const sigInput =
        'sig1=("@method" "@target-uri" "authorization");created=1618884473;nonce="NAOEJF12ER2";tag="gnap"'
      expect(getKeyId(sigInput)).toBeUndefined()
    })

    test('returns undefined for invalid signature input', async (): Promise<void> => {
      const sigInput = 'invalid signature input'
      expect(getKeyId(sigInput)).toBeUndefined()
    })

    test('reads the key id of each signature member', (): void => {
      const sigInput =
        'sig1=("@method" "@target-uri");created=1618884473;keyid="client-key", sig2=("@method" "@target-uri");created=1618884474;keyid="other-key"'
      expect(getKeyId(sigInput)).toEqual('client-key')
      expect(getKeyIds(sigInput)).toEqual(['client-key', 'other-key'])
    })

    test('extracts a key id when created is absent', (): void => {
      expect(
        getKeyId('sig1=("@method" "@target-uri");keyid="client-key"')
      ).toEqual('client-key')
    })

    test('decodes an escaped quote in a key id', (): void => {
      expect(
        getKeyId(
          'sig1=("@method" "@target-uri");created=1;keyid="client\\"key"'
        )
      ).toEqual('client"key')
    })

    test('reads a key id that ends with a backslash', (): void => {
      expect(
        getKeyId('sig1=("@method" "@target-uri");created=1;keyid="client\\\\"')
      ).toEqual('client\\')
    })

    test('keeps a semicolon inside a quoted parameter', (): void => {
      expect(
        getKeyId(
          'sig1=("@method" "@target-uri");created=1;keyid="client-key";nonce="a;b"'
        )
      ).toEqual('client-key')
    })

    test('reads a signature labelled constructor', (): void => {
      expect(
        getKeyId(
          'constructor=("@method" "@target-uri");created=1;keyid="client-key"'
        )
      ).toEqual('client-key')
    })
  })
})
