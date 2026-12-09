import { httpbis } from 'http-message-signatures'
import { verifyContentDigest } from 'httpbis-digest-headers'
import { getAlgorithmForJwk } from './algorithms'
import { JWK } from './jwk'
import { getHeader, ParsedSignature, parseSignatures } from './parse'
import { RequestLike } from './signatures'

export interface VerifySignaturesOptions {
  /**
   * Reject signatures whose `created` parameter is more than this many seconds old
   * (or missing). By default the signature's age isn't checked.
   */
  maxAgeSeconds?: number
  /**
   * Called when a request uses the legacy signature format (unquoted components and an
   * unwrapped signature), which isn't valid RFC 8941 but is still accepted.
   */
  onLegacyFormat?: (details: { keyId?: string }) => void
}

export interface VerifiedSignature {
  label: string
  keyId: string
  /** The algorithm's name in the HTTP Signature Algorithms registry, e.g. `ed25519` */
  algorithm: string
}

export interface SignatureVerificationResult {
  valid: boolean
  /** The signatures that were verified */
  verified: VerifiedSignature[]
  /** Why the request was rejected, if it was */
  reason?: string
}

/**
 * Verifies the signatures of a request against the client's keys.
 *
 * - Every signature whose `keyid` identifies one of `keys`, and whose key type is supported,
 *   is verified. If any of them is invalid, the request is rejected.
 * - Signatures with an unknown `keyid` or an unsupported key type are ignored.
 * - At least one signature must be valid.
 * - The algorithm comes from the key. A signature's `alg` parameter, if present, must match it.
 * - Each verified signature must cover the required components on its own.
 */
export async function verifySignatures(
  request: RequestLike,
  keys: JWK[],
  options: VerifySignaturesOptions = {}
): Promise<SignatureVerificationResult> {
  const verified: VerifiedSignature[] = []
  const reject = (reason: string): SignatureVerificationResult => ({
    valid: false,
    verified,
    reason
  })

  const signatures = parseSignatures(request)
  if (!signatures || signatures.length === 0) {
    return reject('missing or malformed signature headers')
  }

  if (signatures.some((signature) => signature.legacy)) {
    options.onLegacyFormat?.({ keyId: signatures[0].keyId })
  }

  for (const signature of signatures) {
    const key = keys.find((key) => key.kid === signature.keyId)
    const algorithm = key && getAlgorithmForJwk(key)
    if (!key || !algorithm) {
      continue
    }

    const fail = (reason: string) => reject(`${signature.label}: ${reason}`)

    if (signature.alg !== undefined && signature.alg !== algorithm.name) {
      return fail('alg does not match the key')
    }
    if (!hasRequiredComponents(signature.components, request)) {
      return fail('missing required components')
    }
    if (
      options.maxAgeSeconds !== undefined &&
      (signature.created === undefined ||
        Date.now() / 1000 - signature.created > options.maxAgeSeconds)
    ) {
      return fail('signature is too old')
    }
    if (!signature.signature) {
      return fail('missing signature')
    }

    let signatureBase: string
    try {
      signatureBase = createSignatureBase(signature, request)
    } catch {
      return fail('could not create the signature base')
    }

    const isValid = await algorithm.verify(
      key,
      new TextEncoder().encode(signatureBase),
      signature.signature
    )
    if (!isValid) {
      return fail('invalid signature')
    }

    verified.push({
      label: signature.label,
      keyId: key.kid,
      algorithm: algorithm.name
    })
  }

  if (verified.length === 0) {
    return reject('no signature from a known, supported key')
  }

  return { valid: true, verified }
}

/**
 * Verifies the request's signatures against a single client key.
 * See {@link verifySignatures}.
 */
export async function validateSignature(
  clientKey: JWK,
  request: RequestLike,
  options?: VerifySignaturesOptions
): Promise<boolean> {
  const { valid } = await verifySignatures(request, [clientKey], options)
  return valid
}

/**
 * Checks that the request has well-formed signature headers, and that every signature
 * covers the required components on its own. Doesn't verify the signatures.
 */
export function validateSignatureHeaders(request: RequestLike): boolean {
  const signatures = parseSignatures(request)
  return (
    !!signatures &&
    signatures.length > 0 &&
    signatures.every((signature) =>
      hasRequiredComponents(signature.components, request)
    )
  )
}

function createSignatureBase(
  signature: ParsedSignature,
  request: RequestLike
): string {
  const base = httpbis.createSignatureBase(
    { fields: signature.fields },
    {
      method: request.method,
      url: request.url,
      headers: request.headers
    }
  )
  base.push(['"@signature-params"', [signature.signatureParams]])
  return httpbis.formatSignatureBase(base)
}

// https://www.rfc-editor.org/rfc/rfc9635#section-7.3.1
function hasRequiredComponents(
  components: string[],
  request: RequestLike
): boolean {
  if (components.some((component) => component !== component.toLowerCase())) {
    return false
  }

  const contentDigest = getHeader(request, 'content-digest')
  const isValidContentDigest =
    !components.includes('content-digest') ||
    (!!contentDigest &&
      !!getHeader(request, 'content-length') &&
      !!getHeader(request, 'content-type') &&
      !!request.body &&
      Object.keys(request.body).length > 0 &&
      verifyContentDigest(request.body, contentDigest))

  return (
    isValidContentDigest &&
    components.includes('@method') &&
    components.includes('@target-uri') &&
    (!getHeader(request, 'authorization') ||
      components.includes('authorization'))
  )
}
