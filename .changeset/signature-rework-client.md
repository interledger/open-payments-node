---
'@interledger/open-payments': minor
---

- Updated the Open Payments specification to 1.6.0: JWKs are no longer restricted to Ed25519, so wallet address key sets with other key types pass response validation. `getDIDDocument` is deprecated, as `/did.json` is no longer part of the specification.
- `createAuthenticatedClient` accepts `signingKeys` to sign each request with several keys.
- Private keys of an unsupported type are rejected when the client is created.
