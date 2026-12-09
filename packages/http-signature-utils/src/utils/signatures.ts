import { type KeyLike } from 'crypto'
import { httpbis, Request, SigningKey } from 'http-message-signatures'
import { getAlgorithmForPrivateKey, toPrivateKey } from './algorithms'

export interface RequestLike extends Request {
  body?: string
}

export interface SignOptions {
  request: RequestLike
  privateKey: KeyLike | CryptoKey
  keyId: string
}

const createSigningKey = (
  key: KeyLike | CryptoKey,
  keyId: string
): SigningKey => {
  const privateKey = toPrivateKey(key)
  const algorithm = getAlgorithmForPrivateKey(privateKey)
  if (!algorithm) {
    throw new Error('Private key is not a supported signing key')
  }
  return {
    id: keyId,
    alg: algorithm.name,
    // http-message-signatures requires a Buffer here
    sign: async (data: Buffer) =>
      Buffer.from(await algorithm.sign(privateKey, data))
  }
}

export interface SignatureHeaders {
  Signature: string
  'Signature-Input': string
}

export const createSignatureHeaders = async ({
  request,
  privateKey,
  keyId
}: SignOptions): Promise<SignatureHeaders> => {
  const components = ['@method', '@target-uri']
  if (request.headers['Authorization'] || request.headers['authorization']) {
    components.push('authorization')
  }
  if (request.body) {
    components.push('content-digest', 'content-length', 'content-type')
  }

  const signingKey = createSigningKey(privateKey, keyId)

  const { headers } = await httpbis.signMessage(
    {
      key: signingKey,
      name: 'sig1',
      params: ['keyid', 'created'],
      fields: components
    },
    {
      method: request.method,
      url: request.url,
      headers: request.headers
    }
  )

  return {
    Signature: headers['Signature'] as string,
    'Signature-Input': headers['Signature-Input'] as string
  }
}
