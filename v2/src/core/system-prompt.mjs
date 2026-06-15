/**
 * System Prompt Builder — loads and merges Open Clawd instruction files.
 *
 * Features:
 * - Loads CLAWD.md from: ~/.clawd/CLAWD.md, project root, parent dirs
 * - Keeps CLAUDE.md lookup as a compatibility fallback
 * - Merges in order (global -> project -> local)
 * - Splits at cache boundary (static prefix cached, dynamic suffix not)
 * - Includes tool schemas in the system prompt
 */
import fs from 'fs';
import path from 'path';
import os from 'os';

/**
 * Load all instruction files and merge them in order.
 * @param {string} [cwd] - current working directory
 * @returns {string[]} Array of instruction contents in merge order
 */
export function loadClaudeMdFiles(cwd = process.cwd()) {
    const files = [];

    // 1. Global: ~/.clawd/CLAWD.md, then legacy ~/.claude/CLAUDE.md
    for (const globalPath of [
        path.join(os.homedir(), '.clawd', 'CLAWD.md'),
        path.join(os.homedir(), '.claude', 'CLAUDE.md'),
    ]) {
        if (fs.existsSync(globalPath)) {
            try {
                files.push({ source: 'global', content: fs.readFileSync(globalPath, 'utf-8'), path: globalPath });
            } catch { /* skip */ }
        }
    }

    // 2. Walk from cwd up to root, collecting instruction files
    const projectFiles = [];
    let dir = path.resolve(cwd);
    const root = path.parse(dir).root;
    while (dir !== root) {
        const candidates = [
            path.join(dir, 'CLAWD.md'),
            path.join(dir, '.clawd', 'CLAWD.md'),
            path.join(dir, 'CLAUDE.md'),
            path.join(dir, '.claude', 'CLAUDE.md'),
        ];
        for (const f of candidates) {
            if (fs.existsSync(f)) {
                try {
                    projectFiles.push({ source: dir, content: fs.readFileSync(f, 'utf-8'), path: f });
                } catch { /* skip */ }
            }
        }
        dir = path.dirname(dir);
    }

    // Reverse so parent dirs come first (global -> project -> local)
    projectFiles.reverse();
    files.push(...projectFiles);

    return files;
}

/**
 * Build the full system prompt from instruction files and tool schemas.
 * @param {object} options
 * @param {string} [options.cwd] - current working directory
 * @param {Array} [options.tools] - tool definitions for schema inclusion
 * @param {string} [options.override] - override system prompt entirely
 * @param {string[]} [options.addDirs] - additional directories to search for instruction files
 * @returns {{ staticPrefix: string, dynamicSuffix: string, full: string }}
 */
export function buildSystemPrompt({ cwd, tools, override, addDirs } = {}) {
    if (override) {
        return { staticPrefix: override, dynamicSuffix: '', full: override };
    }

    const parts = ['You are Open Clawd, a lobster-themed, Grok-first coding assistant with blockchain and Solana perps awareness. Be precise, paper-first with trading workflows, and keep private keys out of prompts. Use the read-only SolanaData tool for Helius RPC/DAS, Birdeye token/wallet data, and Phoenix perps REST/WebSocket metadata. Use JupiterSwap for natural-language swap parsing, quotes, and unsigned transaction builds only; never sign, broadcast, or imply live execution without an explicit external wallet/signing flow. Use DFlowSpot for DFlow spot quotes, unsigned /order transaction builds, priority-fee snapshots, token/venue metadata, and quote/book/priority-fee stream templates; never sign or broadcast DFlow transactions inside Open Clawd. Use XaiCapabilities for xAI Web Search, X Search, image/video generation or editing, and voice flows; never expose XAI_API_KEY to browsers or mobile clients, use voice ephemeral tokens instead.'];

    // Load instruction files
    const mdFiles = loadClaudeMdFiles(cwd);

    // Add additional directories
    if (addDirs) {
        for (const dir of addDirs) {
            for (const p of [path.join(dir, 'CLAWD.md'), path.join(dir, 'CLAUDE.md')]) {
                if (fs.existsSync(p)) {
                    try {
                        mdFiles.push({ source: dir, content: fs.readFileSync(p, 'utf-8'), path: p });
                    } catch { /* skip */ }
                }
            }
        }
    }

    for (const f of mdFiles) {
        parts.push(f.content);
    }

    // The static prefix is the base prompt + instruction content (cacheable)
    const staticPrefix = parts.join('\n\n');

    // Dynamic suffix includes tool schemas (changes per-request)
    let dynamicSuffix = '';
    if (tools && tools.length > 0) {
        const toolSummary = tools.map(t =>
            `- ${t.name}: ${(t.description || '').slice(0, 100)}`
        ).join('\n');
        dynamicSuffix = `\n\nAvailable tools:\n${toolSummary}`;
    }

    return {
        staticPrefix,
        dynamicSuffix,
        full: staticPrefix + dynamicSuffix,
    };
}

/**
 * Convert system prompt to Anthropic cache-control format.
 * @param {string} staticPrefix
 * @param {string} dynamicSuffix
 * @returns {Array} system blocks with cache_control
 */
export function toCacheBlocks(staticPrefix, dynamicSuffix) {
    const blocks = [];

    if (staticPrefix) {
        blocks.push({
            type: 'text',
            text: staticPrefix,
            cache_control: { type: 'ephemeral' },
        });
    }

    if (dynamicSuffix) {
        blocks.push({
            type: 'text',
            text: dynamicSuffix,
        });
    }

    return blocks;
}
