export interface SignatureInputMember {
  label: string
  components: string[]
  params: Record<string, string>
  /** Serialization of this member's value, used as `@signature-params`. */
  serializedParams: string
}

const splitDictionaryMembers = (header: string): string[] | null => {
  const members: string[] = []
  let current = ''
  let inQuotes = false
  let depth = 0

  for (let i = 0; i < header.length; i++) {
    const char = header[i]
    if (char === '"' && header[i - 1] !== '\\') {
      inQuotes = !inQuotes
    } else if (!inQuotes && char === '(') {
      depth++
    } else if (!inQuotes && char === ')') {
      depth--
      if (depth < 0) {
        return null
      }
    }

    if (char === ',' && !inQuotes && depth === 0) {
      if (!current.trim()) {
        return null
      }
      members.push(current.trim())
      current = ''
      continue
    }
    current += char
  }

  if (inQuotes || depth !== 0 || !current.trim()) {
    return null
  }
  members.push(current.trim())
  return members
}

const parseParams = (
  serialized: string
): { components: string[]; params: Record<string, string> } | null => {
  const open = serialized.indexOf('(')
  const close = serialized.indexOf(')')
  if (open !== 0 || close < 0) {
    return null
  }

  const inner = serialized.slice(1, close).trim()
  const components = inner
    ? inner.split(/\s+/).map((component) => component.replace(/^"|"$/g, ''))
    : []
  if (components.some((component) => component.length === 0)) {
    return null
  }

  const params: Record<string, string> = {}
  const rest = serialized.slice(close + 1)
  if (rest && !rest.startsWith(';')) {
    return null
  }

  for (const part of rest.split(';').slice(1)) {
    if (!part) {
      return null
    }
    const eq = part.indexOf('=')
    if (eq <= 0) {
      return null
    }
    const name = part.slice(0, eq)
    let value = part.slice(eq + 1)
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1)
    }
    if (!name || value.length === 0 || params[name] !== undefined) {
      return null
    }
    params[name] = value
  }

  return { components, params }
}

export function parseSignatureInput(
  header: string
): SignatureInputMember[] | null {
  const members = splitDictionaryMembers(header)
  if (!members) {
    return null
  }

  const parsed: SignatureInputMember[] = []
  const labels = new Set<string>()

  for (const member of members) {
    const eq = member.indexOf('=')
    if (eq <= 0) {
      return null
    }
    const label = member.slice(0, eq)
    const serializedParams = member.slice(eq + 1)
    if (!/^[A-Za-z*][A-Za-z0-9_.*-]*$/.test(label) || labels.has(label)) {
      return null
    }
    const value = parseParams(serializedParams)
    if (!value || !value.params.keyid || !value.params.created) {
      return null
    }
    labels.add(label)
    parsed.push({
      label,
      components: value.components,
      params: value.params,
      serializedParams
    })
  }

  return parsed.length > 0 ? parsed : null
}

export function parseSignatureHeader(
  header: string
): Record<string, string> | null {
  const members = splitDictionaryMembers(header)
  if (!members) {
    return null
  }

  const signatures: Record<string, string> = {}
  for (const member of members) {
    const eq = member.indexOf('=')
    if (eq <= 0) {
      return null
    }
    const label = member.slice(0, eq)
    const value = member.slice(eq + 1)
    if (
      signatures[label] !== undefined ||
      !value.startsWith(':') ||
      !value.endsWith(':') ||
      value.length < 3
    ) {
      return null
    }
    signatures[label] = value.slice(1, -1)
  }

  return Object.keys(signatures).length > 0 ? signatures : null
}
