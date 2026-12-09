---
'@interledger/http-signature-utils': minor
---

Added support for multiple signatures and signature algorithms other than Ed25519.

- `createHeaders` and `createSignatureHeaders` accept `signingKeys` to sign a request with several keys (`sig1`, `sig2`, ...).
- `verifySignatures` verifies every signature from a known, supported key, ignores the rest, and reports which signatures were verified. `validateSignature` uses it.
- Signature algorithms are looked up in a registry (`registerAlgorithm`). Ed25519 is the only one registered by default.
- `JWK` is generic (`kid`, `alg`, `kty` and type-specific members).
- `getKeyIds` returns every `keyid` in a `Signature-Input` header; `getKeyId` no longer matches raw text.
- `validateSignature` now requires the signature's `keyid` to match the key's `kid`.
