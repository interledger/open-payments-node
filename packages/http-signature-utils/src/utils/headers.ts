import { createContentDigestHeader } from 'httpbis-digest-headers'
import {
  createSignatureHeaders,
  SignatureHeaders,
  SignOptions
} from './signatures'
import { parseSignatureInput } from './signature-fields'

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

export const createHeaders = async ({
  request,
  privateKey,
  keyId
}: SignOptions): Promise<Headers> => {
  const contentHeaders =
    request.body && createContentHeaders(request.body as string)

  if (contentHeaders) {
    request.headers = { ...request.headers, ...contentHeaders }
  }

  const signatureHeaders = await createSignatureHeaders({
    request,
    privateKey,
    keyId
  })

  return {
    ...contentHeaders,
    ...signatureHeaders
  }
}

/** Key ids named by each Signature-Input member, in header order. */
export const getKeyIds = (signatureInput: string): string[] => {
  const members = parseSignatureInput(signatureInput)
  if (!members) {
    return []
  }
  return members.map((member) => member.params.keyid)
}

export const getKeyId = (signatureInput: string): string | undefined => {
  return getKeyIds(signatureInput)[0]
}
