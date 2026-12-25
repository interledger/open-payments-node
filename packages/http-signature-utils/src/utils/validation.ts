import { RequestLike } from './signatures'
import { verifyContentDigest } from 'httpbis-digest-headers'
import { PublishedJWK } from './jwk'
import { decodeBase64 } from './internal'
import { algorithmForKey } from './algorithms'
import {
  parseSignatureHeader,
  parseSignatureInput,
  SignatureInputMember
} from './signature-fields'

export function validateSignatureHeaders(request: RequestLike): boolean {
  const sig = request.headers['signature']
  const sigInput = request.headers['signature-input']

  if (
    !sig ||
    !sigInput ||
    typeof sig !== 'string' ||
    typeof sigInput !== 'string'
  )
    return false

  const members = parseSignatureInput(sigInput)
  const signatures = parseSignatureHeader(sig)
  if (!members || !signatures) {
    return false
  }

  if (
    members.some(
      (member) =>
        !member.params.created ||
        !Object.prototype.hasOwnProperty.call(signatures, member.label)
    )
  ) {
    return false
  }

  // A signature for another key is ignored later. Header checks pass when at
  // least one member covers the components this request requires.
  return members.some((member) =>
    validateSigInputComponents(member.components, request)
  )
}

export async function validateSignature(
  clientKey: PublishedJWK,
  request: RequestLike
): Promise<boolean> {
  const algorithm = algorithmForKey(clientKey)
  if (!algorithm || typeof clientKey.kid !== 'string') {
    return false
  }

  const sig = request.headers['signature']
  const sigInput = request.headers['signature-input']
  if (typeof sig !== 'string' || typeof sigInput !== 'string') {
    return false
  }

  const members = parseSignatureInput(sigInput)
  const signatures = parseSignatureHeader(sig)
  if (!members || !signatures) {
    return false
  }

  const relevant = members.filter(
    (member) => member.params.keyid === clientKey.kid
  )
  if (relevant.length === 0) {
    return false
  }

  for (const member of relevant) {
    const verified = await verifyMember(
      algorithm,
      clientKey,
      member,
      signatures[member.label],
      request
    )
    if (!verified) {
      return false
    }
  }

  return true
}

async function verifyMember(
  algorithm: NonNullable<ReturnType<typeof algorithmForKey>>,
  clientKey: PublishedJWK,
  member: SignatureInputMember,
  signatureValue: string | undefined,
  request: RequestLike
): Promise<boolean> {
  if (!signatureValue || !member.params.created) {
    return false
  }
  if (
    member.params.alg !== undefined &&
    member.params.alg !== algorithm.httpAlg
  ) {
    return false
  }
  if (!validateSigInputComponents(member.components, request)) {
    return false
  }

  const challenge = signatureBase(member, request)
  if (!challenge) {
    return false
  }

  try {
    return await algorithm.verify(
      clientKey,
      new TextEncoder().encode(challenge),
      decodeBase64(signatureValue)
    )
  } catch {
    return false
  }
}

function signatureBase(
  member: SignatureInputMember,
  request: RequestLike
): string | null {
  let signatureBase = ''
  for (const component of member.components) {
    if (component === '@method') {
      signatureBase += `"@method": ${request.method}\n`
    } else if (component === '@target-uri') {
      signatureBase += `"@target-uri": ${request.url}\n`
    } else {
      const value = request.headers[component]
      if (typeof value !== 'string') {
        return null
      }
      signatureBase += `"${component}": ${value}\n`
    }
  }

  signatureBase += `"@signature-params": ${member.serializedParams}`
  return signatureBase
}

function validateSigInputComponents(
  sigInputComponents: string[],
  request: RequestLike
): boolean {
  // https://datatracker.ietf.org/doc/html/draft-ietf-gnap-core-protocol#section-7.3.1

  for (const component of sigInputComponents) {
    // https://datatracker.ietf.org/doc/html/draft-ietf-httpbis-message-signatures-09#section-2.1
    if (component !== component.toLowerCase()) return false
  }

  const isValidContentDigest =
    !sigInputComponents.includes('content-digest') ||
    (!!request.headers['content-digest'] &&
      !!request.headers['content-length'] &&
      !!request.headers['content-type'] &&
      request.body &&
      Object.keys(request.body).length > 0 &&
      sigInputComponents.includes('content-digest') &&
      verifyContentDigest(
        request.body,
        request.headers['content-digest'] as string
      ))

  return !(
    !isValidContentDigest ||
    !sigInputComponents.includes('@method') ||
    !sigInputComponents.includes('@target-uri') ||
    (request.headers['authorization'] &&
      !sigInputComponents.includes('authorization'))
  )
}
