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
    getKeys: async (args: UnauthenticatedResourceRequestArgs) => {
      const jwks = await get<JWKS>(baseDeps, {
        url: `${args.url}/jwks.json`
      })
      const keys = Array.isArray(jwks?.keys)
        ? (selectSupportedKeys(jwks.keys) as JWK[])
        : jwks?.keys
      if (
        Array.isArray(keys) &&
        keys.some(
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
      const filtered = { ...jwks, keys }

      if (typeof getWalletAddressKeysValidator === 'function') {
        getWalletAddressKeysValidator({
          status: 200,
          body: filtered
        })
      }

      return filtered
    },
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
