import { createContentDigestHeader } from 'httpbis-digest-headers'
import { parseSignatureInput } from './parse'
import {
  createSignatureHeaders,
  SignatureHeaders,
  SignOptions
} from './signatures'

interface ContentHeaders {
  'Content-Digest': string
  'Content-Length': string
  'Content-Type': string
}

export interface Headers extends SignatureHeaders, Partial<ContentHeaders> {}

const createContentHeaders = (body: string): ContentHeaders => {
  return {
    'Content-Digest': createContentDigestHeader(
      JSON.stringify(JSON.parse(body)),
      ['sha-512']
    ),
    'Content-Length': new TextEncoder().encode(body).length.toString(),
    'Content-Type': 'application/json'
  }
}

export const createHeaders = async (options: SignOptions): Promise<Headers> => {
  const { request } = options
  const contentHeaders =
    request.body && createContentHeaders(request.body as string)

  if (contentHeaders) {
    request.headers = { ...request.headers, ...contentHeaders }
  }

  const signatureHeaders = await createSignatureHeaders(options)

  return {
    ...contentHeaders,
    ...signatureHeaders
  }
}

/**
 * Returns the `keyid` of every signature in a `Signature-Input` header, in order.
 */
export const getKeyIds = (signatureInput: string): string[] =>
  (parseSignatureInput(signatureInput) ?? []).flatMap((input) =>
    input.keyId ? [input.keyId] : []
  )

/**
 * Returns the `keyid` of the first signature in a `Signature-Input` header.
 * A request may carry several signatures: see {@link getKeyIds}.
 */
export const getKeyId = (signatureInput: string): string | undefined =>
  parseSignatureInput(signatureInput)?.[0]?.keyId
