import { HttpMethod, ResponseValidator } from '@interledger/openapi'
import { selectSupportedKeys } from '@interledger/http-signature-utils'
import { RouteDeps, UnauthenticatedResourceRequestArgs } from '.'
import { JWK, JWKS, WalletAddress, DIDDocument, getWAPath } from '../types'
import { OpenPaymentsClientError } from './error'
import { get } from './requests'

export interface WalletAddressRoutes {
  get(args: UnauthenticatedResourceRequestArgs): Promise<WalletAddress>
  getKeys(args: UnauthenticatedResourceRequestArgs): Promise<JWKS>
  // TODO: Define schema for DID Document
  getDIDDocument(args: UnauthenticatedResourceRequestArgs): Promise<DIDDocument>
}

export const createWalletAddressRoutes = (
  deps: RouteDeps
): WalletAddressRoutes => {
  const { openApi, ...baseDeps } = deps

  let getWalletAddressValidator: ResponseValidator<WalletAddress>
  let getWalletAddressKeysValidator: ResponseValidator<JWKS>
  let getDidDocumentValidator: ResponseValidator<DIDDocument>

  if (openApi) {
    getWalletAddressValidator = openApi.createResponseValidator({
      path: getWAPath('/'),
      method: HttpMethod.GET
    })

    getWalletAddressKeysValidator = openApi.createResponseValidator({
      path: getWAPath('/jwks.json'),
      method: HttpMethod.GET
    })

    getDidDocumentValidator = openApi.createResponseValidator({
      path: getWAPath('/did.json'),
      method: HttpMethod.GET
    })
  }

  return {
    get: (args: UnauthenticatedResourceRequestArgs) =>
      get(baseDeps, args, getWalletAddressValidator),
    getKeys: (args: UnauthenticatedResourceRequestArgs) =>
      get<JWKS>(
        baseDeps,
        {
          url: `${args.url}/jwks.json`
        },
        getWalletAddressKeysValidator,
        (jwks) => {
          const received = jwks?.keys
          // Inspect the received set before dropping keys this reader cannot use.
          if (
            Array.isArray(received) &&
            received.some(
              (key) =>
                key !== null &&
                typeof key === 'object' &&
                'd' in key &&
                (key as { d?: unknown }).d !== undefined
            )
          ) {
            throw new OpenPaymentsClientError(
              'Public JWK must not contain private material',
              { description: 'Public JWK must not contain private material' }
            )
          }
          const keys = Array.isArray(received)
            ? (selectSupportedKeys(received) as JWK[])
            : received
          return { ...jwks, keys }
        }
      ),
    getDIDDocument: (args: UnauthenticatedResourceRequestArgs) =>
      get(
        baseDeps,
        {
          url: `${args.url}/did.json`
        },
        getDidDocumentValidator
      )
  }
}
