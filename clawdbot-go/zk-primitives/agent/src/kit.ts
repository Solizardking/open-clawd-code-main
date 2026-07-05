import { createHash } from "node:crypto";

import type { ZkAgentConfig } from "./config.js";
import {
  computeClawdDnaHash,
  loadClawdDnaSnapshot,
  type ClawdDnaFileName,
  type ClawdDnaSnapshot,
} from "./dna.js";

const KIT_NAME = "clawd-zk-agent-kit";
const KIT_VERSION = "0.1.0";

export interface ZkAgentKitDnaFile {
  name: ClawdDnaFileName;
  exists: boolean;
  bytes: number;
  sha256?: string;
}

export interface ZkAgentKitManifest {
  name: typeof KIT_NAME;
  version: typeof KIT_VERSION;
  dna: {
    root: string;
    complete: boolean;
    missing: ClawdDnaFileName[];
    totalBytes: number;
    files: ZkAgentKitDnaFile[];
  };
  zk: {
    programId: string;
    network: ZkAgentConfig["network"];
    commitment: ZkAgentConfig["commitment"];
    rpcConfigured: boolean;
    photonConfigured: boolean;
    apiKeyConfigured: boolean;
    signerConfigured: boolean;
  };
  commitments: {
    dnaHash: string;
    kitHash: string;
  };
  contexts: {
    attestation: string;
    encryptedState: string;
    nullifier: string;
  };
}

export interface BuildZkAgentKitManifestArgs {
  config: ZkAgentConfig;
  dnaRoot?: string;
  dna?: ClawdDnaSnapshot;
}

function sha256Hex(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

export function buildZkAgentKitManifest(args: BuildZkAgentKitManifestArgs): ZkAgentKitManifest {
  const dna = args.dna ?? loadClawdDnaSnapshot(args.dnaRoot);
  const dnaHash = computeClawdDnaHash(dna);
  const kitSeed = {
    name: KIT_NAME,
    version: KIT_VERSION,
    dnaHash,
    programId: args.config.programId.toBase58(),
    network: args.config.network,
    commitment: args.config.commitment,
    capabilities: [
      "publish_attestation",
      "commit_encrypted_state",
      "verify_proof",
      "compute_nullifier",
      "dna_manifest",
    ],
  };
  const kitHash = sha256Hex(JSON.stringify(kitSeed));

  return {
    name: KIT_NAME,
    version: KIT_VERSION,
    dna: {
      root: dna.root,
      complete: dna.complete,
      missing: dna.missing,
      totalBytes: dna.totalBytes,
      files: dna.files.map((file) => ({
        name: file.name,
        exists: file.exists,
        bytes: file.bytes,
        sha256: file.sha256,
      })),
    },
    zk: {
      programId: args.config.programId.toBase58(),
      network: args.config.network,
      commitment: args.config.commitment,
      rpcConfigured: Boolean(args.config.rpcUrl),
      photonConfigured: Boolean(args.config.photonUrl),
      apiKeyConfigured: Boolean(args.config.apiKey),
      signerConfigured: Boolean(args.config.keypairPath),
    },
    commitments: {
      dnaHash,
      kitHash,
    },
    contexts: {
      attestation: `clawd-zk-agent-kit:${kitHash}:attestation`,
      encryptedState: `clawd-zk-agent-kit:${kitHash}:encrypted-state`,
      nullifier: `clawd-zk-agent-kit:${kitHash}:nullifier`,
    },
  };
}

export function formatZkAgentKitManifest(manifest: ZkAgentKitManifest): string {
  const missing = manifest.dna.missing.length > 0 ? manifest.dna.missing.join(", ") : "(none)";
  return [
    "Clawd ZK Agent Kit",
    `  version         : ${manifest.version}`,
    `  dna root        : ${manifest.dna.root}`,
    `  dna complete    : ${manifest.dna.complete ? "yes" : "no"}`,
    `  dna missing     : ${missing}`,
    `  dna files       : ${manifest.dna.files.filter((file) => file.exists).length}/${manifest.dna.files.length}`,
    `  dna hash        : ${manifest.commitments.dnaHash}`,
    `  kit hash        : ${manifest.commitments.kitHash}`,
    `  program         : ${manifest.zk.programId}`,
    `  network         : ${manifest.zk.network}`,
    `  commitment      : ${manifest.zk.commitment}`,
    `  attestation ctx : ${manifest.contexts.attestation}`,
    `  state ctx       : ${manifest.contexts.encryptedState}`,
    `  nullifier ctx   : ${manifest.contexts.nullifier}`,
  ].join("\n");
}
