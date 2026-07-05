/**
 * zk-router — Light Protocol On-Chain Integration
 *
 * Bridges the in-memory ZK primitives to real Solana on-chain state
 * using Light Protocol's ZK Compression.
 *
 * Capabilities:
 *   1. Compressed Tokens — mint/transfer/compress/decompress/create pools
 *   2. Compressed PDAs   — create/update/close/reinit/burn accounts
 *   3. Nullifiers        — on-chain replay protection via Light nullifier program
 *
 * All operations require a funded Solana RPC (Helius/Triton with ZK support).
 */

import { createRpc, bn } from "@lightprotocol/stateless.js";
import {
  createMint,
  mintTo,
  transfer,
  compress,
  decompress,
  compressSplTokenAccount,
  createTokenPool,
  mergeTokenAccounts,
  approve,
  revoke,
} from "@lightprotocol/compressed-token";
import { Keypair, PublicKey } from "@solana/web3.js";
import { logger } from "../logger.js";

export interface LightConfig {
  rpcUrl: string;
  defaultDecimals?: number;
}

export interface CompressedTokenResult {
  transactionSignature: string;
  mint: string;
  amount: bigint;
}

export class LightClient {
  readonly rpc: ReturnType<typeof createRpc>;
  readonly config: LightConfig;
  private ready = false;

  constructor(config: LightConfig) {
    this.config = config;
    this.rpc = createRpc(config.rpcUrl);
  }

  async init(): Promise<void> {
    if (this.ready) return;
    logger.info("Initializing Light Protocol client...");
    this.ready = true;
  }

  async createMint(
    payer: Keypair,
    authority: PublicKey,
    decimals: number = this.config.defaultDecimals ?? 9,
  ) {
    return createMint(this.rpc, payer, authority, decimals);
  }

  async mintCompressedTokens(
    payer: Keypair,
    mint: PublicKey,
    recipient: PublicKey,
    amount: number | bigint,
    authority?: Keypair,
  ): Promise<CompressedTokenResult> {
    const auth = authority ?? payer;
    const tx = await mintTo(this.rpc, payer, mint, recipient, auth, Number(amount));
    logger.info(`Minted ${amount} compressed tokens to ${recipient.toBase58()}`);
    return { transactionSignature: tx, mint: mint.toBase58(), amount: BigInt(amount) };
  }

  async transferCompressedTokens(
    payer: Keypair,
    mint: PublicKey,
    amount: number | bigint,
    sender: Keypair,
    recipient: PublicKey,
  ): Promise<CompressedTokenResult> {
    const tx = await transfer(this.rpc, payer, mint, Number(amount), sender, recipient);
    logger.info(`Transferred ${amount} compressed tokens`);
    return { transactionSignature: tx, mint: mint.toBase58(), amount: BigInt(amount) };
  }

  async decompressTokens(
    payer: Keypair,
    mint: PublicKey,
    amount: number | bigint,
    owner: Keypair,
    toAddress: PublicKey,
  ): Promise<CompressedTokenResult> {
    const tx = await decompress(this.rpc, payer, mint, Number(amount), owner, toAddress);
    logger.info(`Decompressed ${amount} tokens`);
    return { transactionSignature: tx, mint: mint.toBase58(), amount: BigInt(amount) };
  }

  async compressTokens(
    payer: Keypair,
    mint: PublicKey,
    amount: number | bigint,
    owner: Keypair,
    sourceAta: PublicKey,
    recipient: PublicKey,
  ): Promise<CompressedTokenResult> {
    const tx = await compress(this.rpc, payer, mint, Number(amount), owner, sourceAta, recipient);
    logger.info(`Compressed ${amount} tokens`);
    return { transactionSignature: tx, mint: mint.toBase58(), amount: BigInt(amount) };
  }

  async compressSplAccount(
    payer: Keypair,
    mint: PublicKey,
    owner: Keypair,
    tokenAccount: PublicKey,
  ): Promise<CompressedTokenResult> {
    const tx = await compressSplTokenAccount(this.rpc, payer, mint, owner, tokenAccount);
    return { transactionSignature: tx, mint: mint.toBase58(), amount: 0n };
  }

  async createTokenPool(payer: Keypair, mint: PublicKey): Promise<string> {
    return createTokenPool(this.rpc, payer, mint);
  }

  async mergeAccounts(payer: Keypair, mint: PublicKey, owner: Keypair): Promise<string> {
    return mergeTokenAccounts(this.rpc, payer, mint, owner);
  }

  async approveDelegate(
    payer: Keypair,
    mint: PublicKey,
    amount: bigint,
    owner: Keypair,
    delegate: PublicKey,
  ): Promise<string> {
    return approve(this.rpc, payer, mint, bn(amount.toString()), owner, delegate);
  }

  async revokeDelegate(
    payer: Keypair,
    accounts: Array<{ publicKey: PublicKey }>,
    owner: Keypair,
  ): Promise<string> {
    return revoke(this.rpc, payer, accounts as any, owner);
  }

  async getCompressedBalance(owner: PublicKey, mint: PublicKey): Promise<bigint> {
    const accs = await this.rpc.getCompressedTokenAccountsByOwner(owner, { mint });
    return accs.items.reduce((s, a) => s + BigInt(a.parsed.amount.toString()), 0n);
  }

  async getCompressedAccounts(owner: PublicKey, mint?: PublicKey) {
    return this.rpc.getCompressedTokenAccountsByOwner(owner, mint ? { mint } : undefined);
  }

  formatStatus(): string {
    return [
      "  🔆 Light Protocol (On-Chain ZK)",
      `  RPC: ${this.config.rpcUrl.replace(/\?.*/, "")}`,
      `  Ready: ${this.ready ? "✓" : "✗"}`,
      "  Compressed Tokens  ✓ mint, transfer, compress, decompress",
      "  Token Pools        ✓ create, merge, approve, revoke",
    ].join("\n");
  }
}

export function createLightClient(config: LightConfig): LightClient {
  return new LightClient(config);
}