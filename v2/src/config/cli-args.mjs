/**
 * CLI Argument Parser — supports Open Clawd flags.
 *
 * Flags:
 * --model, -m          Model to use
 * --permission-mode    Permission mode
 * --print, -p          Print mode (non-interactive prompt)
 * --output-format      json, text, stream-json
 * --system-prompt      Override system prompt
 * --add-dir            Additional instruction directories
 * --max-turns          Maximum conversation turns
 * --allowedTools       Comma-separated allowed tools
 * --disallowedTools    Comma-separated denied tools
 * --verbose, -v        Verbose output
 * --debug, -d          Debug mode
 * --version            Show version
 * --help, -h           Show help
 */

export function parseArgs(args) {
    const result = {
        prompt: null,
        model: null,
        permissionMode: null,
        outputFormat: null,
        systemPrompt: null,
        addDirs: [],
        maxTurns: null,
        allowedTools: null,
        disallowedTools: null,
        verbose: false,
        debug: false,
        showVersion: false,
        showHelp: false,
    };

    for (let i = 0; i < args.length; i++) {
        const arg = args[i];

        switch (arg) {
            case '--model':
            case '-m':
                result.model = args[++i];
                break;

            case '--permission-mode':
                result.permissionMode = args[++i];
                break;

            case '--print':
            case '-p':
                result.prompt = args[++i];
                break;

            case '--output-format':
                result.outputFormat = args[++i];
                break;

            case '--system-prompt':
                result.systemPrompt = args[++i];
                break;

            case '--add-dir':
                result.addDirs.push(args[++i]);
                break;

            case '--max-turns':
                result.maxTurns = parseInt(args[++i], 10);
                break;

            case '--allowedTools':
                result.allowedTools = args[++i]?.split(',').map(s => s.trim());
                break;

            case '--disallowedTools':
                result.disallowedTools = args[++i]?.split(',').map(s => s.trim());
                break;

            case '--verbose':
            case '-v':
                result.verbose = true;
                break;

            case '--debug':
            case '-d':
                result.debug = true;
                break;

            case '--version':
                result.showVersion = true;
                break;

            case '--help':
            case '-h':
                result.showHelp = true;
                break;

            default:
                // Bare argument becomes prompt
                if (!arg.startsWith('-')) {
                    result.prompt = arg;
                }
                break;
        }
    }

    return result;
}

/**
 * Print usage/help text.
 * @returns {string}
 */
export function getUsageText() {
    return `
Usage: clawd [options] [prompt]

Options:
  --model, -m <model>        Model to use (default: grok-4.3)
  --permission-mode <mode>   Permission mode (bypassPermissions, acceptEdits, plan, auto, dontAsk)
  --print, -p <prompt>       Non-interactive mode: run prompt and exit
  --output-format <fmt>      Output format: text, json, stream-json
  --system-prompt <text>     Override system prompt
  --add-dir <dir>            Additional instruction directory
  --max-turns <n>            Maximum conversation turns
  --allowedTools <tools>     Comma-separated list of allowed tools
  --disallowedTools <tools>  Comma-separated list of denied tools
  --verbose, -v              Verbose output
  --debug, -d                Debug mode
  --version                  Show version
  --help, -h                 Show this help

Examples:
  clawd                                      Start interactive REPL
  clawd -p "What is 2+2?"                   Run prompt and exit
  clawd -m grok-4.20-non-reasoning          Use fast Grok mode
  clawd -m openrouter/x-ai/grok-code-fast-1 Use Grok through OpenRouter
  clawd --debug -p "audit this Solana tool" Debug mode with prompt
`.trim();
}
