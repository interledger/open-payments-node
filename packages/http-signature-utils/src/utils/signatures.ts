import { type KeyLike } from 'crypto'
import { httpbis, Request, SigningKey } from 'http-message-signatures'
import { getAlgorithmForPrivateKey, toPrivateKey } from './algorithms'

export interface RequestLike extends Request {
  body?: string
}

export interface RequestSigningKey {
  privateKey: KeyLike | CryptoKey
  keyId: string
}

/**
 * Sign with one key (`privateKey` and `keyId`), or with several (`signingKeys`).
 * With several keys, the request carries one signature per key, labelled `sig1`, `sig2`, ... in order.
 */
export type SignOptions = { request: RequestLike } & (
  RequestSigningKey | { signingKeys: RequestSigningKey[] }
)

export const getSigningKeys = (options: SignOptions): RequestSigningKey[] =>
  'signingKeys' in options
    ? options.signingKeys
    : [{ privateKey: options.privateKey, keyId: options.keyId }]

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

export const createSignatureHeaders = async (
  options: SignOptions
): Promise<SignatureHeaders> => {
  const { request } = options
  const signingKeys = getSigningKeys(options)
  if (signingKeys.length === 0) {
    throw new Error('At least one signing key is required')
  }

  const components = ['@method', '@target-uri']
  if (request.headers['Authorization'] || request.headers['authorization']) {
    components.push('authorization')
  }
  if (request.body) {
    components.push('content-digest', 'content-length', 'content-type')
  }

  const signatures: string[] = []
  const signatureInputs: string[] = []
  for (const [index, { privateKey, keyId }] of signingKeys.entries()) {
    const { headers } = await httpbis.signMessage(
      {
        key: createSigningKey(privateKey, keyId),
        name: `sig${index + 1}`,
        params: ['keyid', 'created'],
        fields: components
      },
      {
        method: request.method,
        url: request.url,
        headers: request.headers
      }
    )
    signatures.push(headers['Signature'] as string)
    signatureInputs.push(headers['Signature-Input'] as string)
  }

  return {
    Signature: signatures.join(', '),
    'Signature-Input': signatureInputs.join(', ')
  }
}
