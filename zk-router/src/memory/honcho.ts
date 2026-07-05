/**
 * zk-router — Honcho Memory Service
 *
 * Persists trading agent experience across sessions using Honcho's
 * reasoning engine. Enables the agent to:
 *   - Remember past trades and outcomes across restarts
 *   - "Dream" about past performance to evolve strategy
 *   - Recall relevant patterns via natural language queries
 *   - Build long-term peer representations that improve over time
 *
 * Every trade, market observation, and strategy decision gets stored
 * as messages in Honcho sessions. The agent can then ask Honcho
 * about the user/trader to get synthesized insights.
 */

import { Honcho } from "@honcho-ai/sdk";
import { logger } from "../logger.js";

export interface HonchoConfig {
  /** Honcho API key from environment. */
  apiKey: string;
  /** Workspace ID — isolates this app's memory. */
  workspaceId: string;
  /** Environment: "production" | "demo" | "local" */
  environment?: string;
  /** Base URL override. */
  baseUrl?: string;
}

export interface TradeMemory {
  /** Unique trade/session ID. */
  id: string;
  /** Market pair (e.g. "SOL/USDC"). */
  market: string;
  /** Side: "long" | "short". */
  side: "long" | "short";
  /** Entry price. */
  entryPrice: number;
  /** Exit price (0 if still open). */
  exitPrice: number;
  /** PnL in USD. */
  pnl: number;
  /** PnL as percentage. */
  pnlPercent?: number;
  /** Strategy used (e.g. "grid", "twap", "momentum"). */
  strategy?: string;
  /** Reasoning behind the trade. */
  reasoning?: string;
  /** What went wrong/right (post-mortem). */
  reflection?: string;
  /** Outcome category. */
  outcome: "win" | "loss" | "open" | "scratch";
  /** Timestamp when trade was placed. */
  placedAt: string;
  /** Timestamp when trade was closed. */
  closedAt?: string;
}

export interface MarketObservation {
  id: string;
  market: string;
  observation: string;
  context?: string;
  timestamp: string;
}

export interface HonchoQueryResult {
  /** Natural language answer from Honcho's reasoning engine. */
  answer: string;
  /** The peer card facts used. */
  peerCard?: string[];
}

// ─── Honcho Memory Service ────────────────────────────────────────────

export class HonchoMemoryService {
  private honcho: Honcho;
  private readonly config: HonchoConfig;
  private ready = false;

  /** The "trader" peer — Honcho builds a representation of this entity. */
  private traderPeerId = "agent";
  /** The "analyst" peer — asks questions about the trader. */
  private analystPeerId = "analyst";

  constructor(config: HonchoConfig) {
    this.config = config;
    // Use type assertion for environment — Honcho SDK accepts string
    this.honcho = new Honcho({
      apiKey: config.apiKey,
      workspaceId: config.workspaceId,
      environment: (config.environment ?? "production") as any,
      baseURL: config.baseUrl,
    } as any);
  }

  async init(): Promise<void> {
    if (this.ready) return;
    logger.info(`Initializing Honcho memory (workspace: ${this.config.workspaceId})...`);
    this.ready = true;
  }

  /**
   * Create a session for trade memory.
   */
  async createTradeSession(sessionId: string): Promise<{ session: any }> {
    const session = await this.honcho.session(sessionId);
    logger.info(`Created Honcho trade session: ${sessionId}`);
    return { session };
  }

  /**
   * Record a trade into Honcho memory.
   * Stores the trade as messages from the trader peer in a session.
   * Honcho will asynchronously reason about these messages and build
   * representations that persist across all sessions.
   */
  async recordTrade(trade: TradeMemory): Promise<void> {
    const trader = await this.honcho.peer(this.traderPeerId);
    const session = await this.honcho.session(`trade-${trade.id}`);

    await session.addPeers([trader]);

    // Store trade entry as structured message
    await session.addMessages([
      trader.message(
        JSON.stringify({
          type: "trade",
          market: trade.market,
          side: trade.side,
          entryPrice: trade.entryPrice,
          exitPrice: trade.exitPrice,
          pnl: trade.pnl,
          pnlPercent: trade.pnlPercent ?? 0,
          strategy: trade.strategy ?? "unknown",
          outcome: trade.outcome,
          reasoning: trade.reasoning ?? "",
        }),
        {
          metadata: {
            type: "trade",
            market: trade.market,
            side: trade.side,
            outcome: trade.outcome,
            strategy: trade.strategy ?? "unknown",
            pnl: trade.pnl,
          },
        },
      ),
    ]);

    // Store reflection separately for reasoning extraction
    if (trade.reflection) {
      await session.addMessages([
        trader.message(
          JSON.stringify({
            type: "reflection",
            tradeId: trade.id,
            reflection: trade.reflection,
            outcome: trade.outcome,
          }),
          {
            metadata: {
              type: "reflection",
              tradeId: trade.id,
              outcome: trade.outcome,
            },
          },
        ),
      ]);
    }

    logger.info(`Recorded trade ${trade.id} to Honcho memory`);
  }

  /**
   * Record a market observation or strategy insight.
   */
  async recordObservation(obs: MarketObservation): Promise<void> {
    const trader = await this.honcho.peer(this.traderPeerId);
    const session = await this.honcho.session(`observation-${obs.id}`);

    await session.addPeers([trader]);
    await session.addMessages([
      trader.message(
        JSON.stringify({
          type: "observation",
          market: obs.market,
          observation: obs.observation,
          context: obs.context ?? "",
        }),
        {
          metadata: {
            type: "observation",
            market: obs.market,
          },
        },
      ),
    ]);

    logger.info(`Recorded observation ${obs.id}`);
  }

  /**
   * Query Honcho's reasoning engine about the trader's patterns,
   * preferences, and past performance. Uses natural language.
   *
   * This is the "recall" function — ask Honcho what it knows.
   */
  async query(query: string, options?: {
    sessionId?: string;
    reasoningLevel?: "minimal" | "low" | "medium" | "high" | "max";
  }): Promise<HonchoQueryResult> {
    const trader = await this.honcho.peer(this.traderPeerId);
    // Pass options to chat — use session instead of sessionId for TS compat
    const chatOpts: Record<string, unknown> = {};
    if (options?.sessionId) chatOpts.session = options.sessionId;
    if (options?.reasoningLevel) chatOpts.reasoningLevel = options.reasoningLevel;
    const answer = (await (trader as any).chat(query, chatOpts)) ?? "";

    let peerCard: string[] | undefined;
    try {
      const card = await trader.getCard();
      peerCard = Array.isArray(card) ? card : undefined;
    } catch {
      // Peer card may not exist yet
    }

    return { answer, peerCard };
  }

  /**
   * Trigger a "dream" — Honcho consolidates and refines the trader's
   * representation autonomously. This is the "evolve" function.
   */
  async triggerDream(): Promise<{ status: string; summary?: string }> {
    try {
      const trader = await this.honcho.peer(this.traderPeerId);
      const result = await (trader as any).chat(
        "Consolidate all observations into stable, long-term patterns about this trader's performance, strategies, and decision-making. Identify what's working, what isn't, and extract key lessons learned.",
        { reasoningLevel: "high" },
      );
      return { status: "dream_triggered", summary: result ?? "" };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      logger.error(`Dream failed: ${msg}`);
      return { status: `failed: ${msg}` };
    }
  }

  /**
   * Get a summary of what Honcho knows about the trader.
   * Useful for debugging memory and understanding the agent's knowledge.
   */
  async getTraderProfile(): Promise<{
    peerId: string;
    card: string[];
    representation: string;
  }> {
    const trader = await this.honcho.peer(this.traderPeerId);
    const context = await trader.context();

    return {
      peerId: this.traderPeerId,
      card: context.peerCard ?? [],
      representation: context.representation ?? "No representation yet",
    };
  }

  /**
   * Set biographical facts about the trader to seed Honcho's knowledge.
   */
  async setTraderCard(facts: string[]): Promise<void> {
    const trader = await this.honcho.peer(this.traderPeerId);
    await trader.setCard(facts);
    logger.info(`Set trader card with ${facts.length} facts`);
  }

  /**
   * Format status for CLI display.
   */
  formatStatus(): string {
    const lines: string[] = [];
    lines.push("  🧠 Honcho Memory Engine");
    lines.push(`  Workspace: ${this.config.workspaceId}`);
    lines.push(`  Peers: agent (trader), analyst`);
    lines.push(`  Ready: ${this.ready ? "✓" : "✗"}`);
    lines.push("");
    lines.push("  Capabilities:");
    lines.push("    Persistent memory    ✓ across all sessions");
    lines.push("    Trade recording      ✓ pnl, strategy, reflection");
    lines.push("    Natural language     ✓ ask 'what works for me?'");
    lines.push("    Dream/evolve         ✓ autonomous consolidation");
    lines.push("    Peer representation  ✓ builds trader profile");
    lines.push("");
    return lines.join("\n");
  }
}

// ─── Factory ──────────────────────────────────────────────────────────

export function createHonchoMemory(apiKey: string, workspaceId: string): HonchoMemoryService {
  return new HonchoMemoryService({
    apiKey,
    workspaceId,
    environment: "production",
  });
}