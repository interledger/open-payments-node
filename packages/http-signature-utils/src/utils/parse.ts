import {
  Dictionary,
  InnerList,
  isInnerList,
  parseDictionary,
  serializeInnerList,
  serializeItem
} from 'structured-headers'
import { decodeBase64 } from './internal'
import { RequestLike } from './signatures'

export interface ParsedSignatureInput {
  /** The signature's label, e.g. `sig1` */
  label: string
  /** The covered component names, e.g. `@method` */
  components: string[]
  /** The covered components as they appear in the signature base, e.g. `"@method"` */
  fields: string[]
  /** The value of `@signature-params` in the signature base */
  signatureParams: string
  keyId?: string
  alg?: string
  created?: number
  /** True if the input uses the legacy format (unquoted components), which isn't valid RFC 8941 */
  legacy: boolean
}

export interface ParsedSignature extends ParsedSignatureInput {
  signature?: Uint8Array
}

/**
 * Parses a `Signature-Input` header into one entry per signature label.
 * Returns undefined if the header is malformed.
 */
export function parseSignatureInput(
  signatureInput: string
): ParsedSignatureInput[] | undefined {
  let dictionary: Dictionary
  try {
    dictionary = parseDictionary(signatureInput)
  } catch {
    const legacy = parseLegacySignatureInput(signatureInput)
    return legacy && [legacy]
  }

  const inputs: ParsedSignatureInput[] = []
  for (const [label, member] of dictionary) {
    if (!isInnerList(member)) {
      return undefined
    }
    const input = toSignatureInput(label, member)
    if (!input) {
      return undefined
    }
    inputs.push(input)
  }
  return inputs
}

/**
 * Parses the `Signature` and `Signature-Input` headers of a request into one entry per
 * signature label. Returns undefined if either header is missing or malformed.
 */
export function parseSignatures(
  request: RequestLike
): ParsedSignature[] | undefined {
  const signatureHeader = getHeader(request, 'signature')
  const signatureInputHeader = getHeader(request, 'signature-input')
  if (!signatureHeader || !signatureInputHeader) {
    return undefined
  }

  const inputs = parseSignatureInput(signatureInputHeader)
  if (!inputs) {
    return undefined
  }

  if (inputs.some((input) => input.legacy)) {
    return inputs.map((input) => ({
      ...input,
      signature: decodeLegacySignature(signatureHeader)
    }))
  }

  let signatures: Dictionary
  try {
    signatures = parseDictionary(signatureHeader)
  } catch {
    return undefined
  }

  return inputs.map((input) => {
    const member = signatures.get(input.label)
    const signature =
      member && !isInnerList(member) && member[0] instanceof ArrayBuffer
        ? new Uint8Array(member[0])
        : undefined
    return { ...input, signature }
  })
}

function toSignatureInput(
  label: string,
  member: InnerList
): ParsedSignatureInput | undefined {
  const [items, params] = member
  if (items.some(([value]) => typeof value !== 'string')) {
    return undefined
  }
  const keyId = params.get('keyid')
  const alg = params.get('alg')
  const created = params.get('created')
  return {
    label,
    components: items.map(([value]) => value as string),
    fields: items.map((item) => serializeItem(item)),
    signatureParams: serializeInnerList(member),
    keyId: typeof keyId === 'string' ? keyId : undefined,
    alg: typeof alg === 'string' ? alg : undefined,
    created: typeof created === 'number' ? created : undefined,
    legacy: false
  }
}

// The legacy format, sent by older SDKs: `sig1=(@method @target-uri ...);created=...;keyid="..."`
// with a bare base64 `Signature` header.
const LEGACY_SIGNATURE_INPUT = /^sig1=\(([^()]*)\)((?:;[^;]+)*)$/

function parseLegacySignatureInput(
  signatureInput: string
): ParsedSignatureInput | undefined {
  const match = signatureInput.trim().match(LEGACY_SIGNATURE_INPUT)
  if (!match) {
    return undefined
  }
  const components = match[1]
    .split(' ')
    .filter(Boolean)
    .map((component) => component.replace(/"/g, ''))
  const param = (name: string) =>
    match[2].match(new RegExp(`;${name}=("?)([^;"]*)\\1(?:;|$)`))?.[2]
  const created = param('created')
  return {
    label: 'sig1',
    components,
    fields: components.map((component) => `"${component}"`),
    signatureParams: signatureInput.trim().slice('sig1='.length),
    keyId: param('keyid'),
    alg: param('alg'),
    created: created ? Number(created) : undefined,
    legacy: true
  }
}

function decodeLegacySignature(signature: string): Uint8Array | undefined {
  try {
    return decodeBase64(signature.trim().replace(/^sig1=:|:$/g, ''))
  } catch {
    return undefined
  }
}

export function getHeader(
  request: RequestLike,
  name: string
): string | undefined {
  const entry = Object.entries(request.headers).find(
    ([key]) => key.toLowerCase() === name
  )
  if (!entry) {
    return undefined
  }
  const value = entry[1]
  return Array.isArray(value) ? value.join(', ') : value
}
