# Shipping the Solana RedPill Verifier Demo

Date: 2026-06-19

## Summary

We shipped a production update that connects zk-router's RedPill TEE verification story to a Solana SVM proof-store demo, then redeployed the full stack across Convex, Fly, and Vercel.

The result is live at:

- Web app: <https://zk.x402.wtf>
- TEE demo: <https://zk.x402.wtf/tee>
- Router health: <https://clawdrouter-zk.fly.dev/health>
- Convex production deployment: `courteous-warbler-710.convex.cloud`

The visible demo introduces the Solana verifier program ID:

```text
BnoUSPTE88ebzLb74RAnTogddDMzyBPtkmKxiRoRJG4L
```

It also points developers to the implementation under:

```text
web/solana-redpill-verifier/
```

## What We Built

The original RedPill verifier proves that an AI response came from genuine confidential hardware. The verification chain is still off-chain:

- Intel TDX quote verification through the RedPill/Phala verifier path
- NVIDIA confidential GPU evidence through NRAS
- Report-data binding between the enclave, nonce, signing address, request, and response
- Secp256k1 recovery to prove the enclave key signed the response

The new Solana work changes the storage layer. Instead of writing proof records to an Ethereum contract, the SVM verifier stores proof records in Solana PDAs.

The important mapping is:

| Ethereum version | Solana SVM version |
|---|---|
| Solidity proof store | Pinocchio Rust program |
| `mapping(bytes32 => Proof)` | One `TeeProof` PDA per quote hash |
| `keccak256(quote)` | `sha256(quote)` |
| `block.timestamp` | Solana `Clock::unix_timestamp` |
| `block.number` | Solana slot |
| `msg.sender` | Submitter `Pubkey` |
| Solidity `ecrecover` | Solana secp256k1 native instruction |

The proof-store design is intentionally narrow. DCAP and GPU verification still happen off-chain against the same trusted verification services. Solana records the signed, verifier-bound result so anyone can query the proof by PDA later.

## Repository Additions

The SVM verifier lives in:

```text
web/solana-redpill-verifier/
├── Cargo.toml
├── Cargo.lock
├── README.md
├── svm.md
├── program/
├── clients/
├── idl/
└── target/
```

The most important new manifest is:

```text
web/solana-redpill-verifier/idl/solana_redpill_verifier.json
```

That IDL describes:

- Program ID: `BnoUSPTE88ebzLb74RAnTogddDMzyBPtkmKxiRoRJG4L`
- `initCounter`
- `storeProof`
- `TeeProof`
- `ProofCounter`
- program error codes

The user-facing app update is on:

```text
web/src/app/tee/page.tsx
```

The page now includes a "Solana SVM proof store" section that shows the actual flow:

1. Verify TDX/GPU/report data off-chain.
2. Bind the quote hash, signer, nonce, request, and response.
3. Submit a Solana transaction with the secp256k1 verifier instruction and `StoreProof`.
4. Query the `TeeProof` PDA later by quote hash.

## Why This Matters

TEE verification alone answers "did this response come from the expected enclave?"

Putting the proof record on Solana adds a second property: durable public auditability. A model response can now carry an attestation trail that is independently queryable through an SVM account lookup. The proof can outlive the app request, the browser session, and the original API response.

That matters for zk-router because the platform already produces cryptographic routing receipts. The RedPill/Solana path extends that idea from routing decisions to confidential inference provenance.

## Bugs Found During Deployment

The deploy pass surfaced three real issues.

### 1. DocAI pipeline type error

Vercel's real Next build caught a TypeScript issue in:

```text
web/src/app/api/docai/pipeline/route.ts
```

The route mixed a resolved multipart branch with a JSON branch that could be inferred as a `Promise`. That made `processDocument(input)` receive a union of `ProcessDocumentInput | Promise<...>`.

The fix was to make the branch explicit:

```ts
let input: PipelineInput;
if (contentType.includes("multipart/form-data")) {
  input = await parseDocumentForm(await req.formData());
} else {
  const body = (await req.json()) as JsonRecord;
  input = {
    ...parseDocumentJsonBody(body),
    uploadToXai:
      body.upload_to_xai === true ||
      String(body.upload_to_xai ?? "").toLowerCase() === "true",
    collectionId:
      typeof body.collection_id === "string" && body.collection_id.trim()
        ? body.collection_id.trim()
        : undefined,
  };
}
```

That gave TypeScript one concrete input type and let the production build pass.

### 2. Vercel project-root mismatch

The Vercel project root is `web`, but the repository had a root-level `vercel.json` containing:

```json
{
  "rootDirectory": "web"
}
```

That key is not valid inside `vercel.json`. `rootDirectory` is a Vercel project setting, not a project config key. Once Vercel resolved the project root correctly, the root config became invalid.

The fix was:

- Remove root `vercel.json`.
- Add `web/vercel.json`.
- Keep only valid project config there:

```json
{
  "framework": "nextjs",
  "buildCommand": "npm run build",
  "installCommand": "npm install --legacy-peer-deps",
  "outputDirectory": ".next"
}
```

### 3. Stale prebuilt Vercel output

An earlier failed build left stale output under:

```text
web/.vercel/output
```

That output still described the project as `services`, which made `vercel deploy --prebuilt` reject an otherwise valid Next build.

The fix was to remove the stale output and build the production artifact explicitly into the project-root output directory:

```bash
vercel build --prod --yes --output web/.vercel/output
vercel deploy --prebuilt --prod --yes
```

## Deploy Hygiene

The Solana verifier contains source, docs, client code, and build artifacts. We want the source and docs in the repository and demo, but not every generated artifact in every deploy upload.

Vercel excludes:

```text
solana-redpill-verifier/.git/
solana-redpill-verifier/target/
solana-redpill-verifier/clients/typescript/dist/
solana-redpill-verifier/clients/typescript/node_modules/
```

Fly excludes:

```text
web/solana-redpill-verifier/.git
web/solana-redpill-verifier/target
web/solana-redpill-verifier/clients/typescript/dist
```

That keeps deployment contexts small without hiding the source that explains the verifier.

## Validation

The final validation pass covered the app, router, verifier, and deploys:

| Check | Result |
|---|---|
| Root TypeScript build | Passed |
| Root tests | Passed |
| Verifier TypeScript client build | Passed |
| Verifier Rust `cargo check` | Passed with Pinocchio cfg warnings |
| Vercel production build | Passed |
| Convex production deploy | Passed |
| Fly production deploy | Passed |
| Fly `/health` | Returned `ok` |
| Vercel `/tee` content check | Found demo heading and program ID |

Warnings left in place:

- npm audit warnings in existing dependency trees
- `bigint` native binding fallback to pure JS during Next build
- Pinocchio macro cfg warnings during Rust `cargo check`

Those warnings did not block the production deploy.

## Final Production State

The production state after the deploy:

```text
Convex: https://courteous-warbler-710.convex.cloud
Fly:    https://clawdrouter-zk.fly.dev
Vercel: https://zk.x402.wtf
Demo:   https://zk.x402.wtf/tee
```

The app now shows a complete path from confidential inference to a Solana proof-store record:

```text
TEE response
  -> off-chain quote/GPU/signature verification
  -> quote hash
  -> secp256k1 native verifier instruction
  -> StoreProof instruction
  -> TeeProof PDA
  -> public lookup by quote hash
```

The practical outcome is a stronger provenance story for zk-router. Routing decisions are already ZK-stamped. Now TEE-backed model responses have a clear path to Solana-native audit records as well.
