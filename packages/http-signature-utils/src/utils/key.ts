import * as crypto from 'crypto'
import * as fs from 'fs'
import { decodeBase64 } from './internal'
import { getAlgorithm, getAlgorithmForPrivateKey } from './algorithms'

/**
 * Loads a private key of a supported signature algorithm (such as EdDSA-Ed25519).
 *
 * @param keyFilePath - The file path of the private key.
 * @returns The KeyObject of the loaded private key
 *
 */
export function loadKey(keyFilePath: string): crypto.KeyObject {
  let fileBuffer
  try {
    fileBuffer = fs.readFileSync(keyFilePath)
  } catch (error) {
    throw new Error(`Could not load file: ${keyFilePath}`)
  }

  let key
  try {
    key = crypto.createPrivateKey(fileBuffer)
  } catch (error) {
    throw new Error('File was loaded, but private key was invalid')
  }

  if (!isSupportedKey(key)) {
    throw new Error('Private key is not a supported signing key')
  }

  return key
}

interface GenerateKeyArgs {
  /** The directory where to save the key */
  dir?: string
  /** The fileName of the saved key, without the file extension. `args.dir` must be provided for the fileName to register. */
  fileName?: string
  /** The signature algorithm of the key (default `ed25519`) */
  algorithm?: string
}

/**
 * Generates a private key (EdDSA-Ed25519 unless `args.algorithm` says otherwise), and optionally saves it in the given directory.
 *
 * @param args - The arguments used to specify where to optionally save the generated key
 * @returns The KeyObject that was generated
 *
 */
export function generateKey(args?: GenerateKeyArgs): crypto.KeyObject {
  const algorithm = getAlgorithm(args?.algorithm ?? 'ed25519')
  if (!algorithm) {
    throw new Error(`Unsupported signature algorithm: ${args?.algorithm}`)
  }
  const privateKey = algorithm.generateKey()
  if (args && args.dir) {
    if (!fs.existsSync(args.dir)) {
      fs.mkdirSync(args.dir)
    }
    fs.writeFileSync(
      `${args.dir}/${
        args.fileName || `private-key-${new Date().getTime()}`
      }.pem`,
      privateKey.export({ format: 'pem', type: 'pkcs8' })
    )
  }
  return privateKey
}

/**
 * Loads a private key of a supported signature algorithm. If a path to the key was not provided,
 * or if there were any errors when trying to load the given key, a new key is generated and
 * optionally saved in a file.
 *
 * @param keyFilePath - The file path of the private key.
 * @param generateKeyArgs - The arguments used to specify where to optionally save the generated key
 * @returns The KeyObject of the loaded or generated private key
 *
 */
export function loadOrGenerateKey(
  keyFilePath?: string,
  generateKeyArgs?: GenerateKeyArgs
): crypto.KeyObject {
  if (keyFilePath) {
    try {
      return loadKey(keyFilePath)
    } catch {
      /* Could not load key, generating new one */
    }
  }

  return generateKey(generateKeyArgs)
}

/**
 * Loads a Base64 encoded private key of a supported signature algorithm.
 *
 * @param base64Key - The Base64 encoded PEM of the private key.
 * @returns the KeyObject of the loaded private key, or undefined if the key type is not supported
 *
 */
export function loadBase64Key(base64Key: string): crypto.KeyObject | undefined {
  const privateKey = new TextDecoder().decode(decodeBase64(base64Key))
  const key = crypto.createPrivateKey(privateKey)
  if (isSupportedKey(key)) {
    return key
  }
}

function isSupportedKey(key: crypto.KeyObject): boolean {
  return key.type === 'private' && !!getAlgorithmForPrivateKey(key)
}
