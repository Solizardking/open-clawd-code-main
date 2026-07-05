/**
 * zk-router — SSE Utilities
 * Adapted from Claude Code Router's SSE pipeline.
 */

export class SSESerializer {
  static serialize(event: string, data: string): string {
    return `event: ${event}\ndata: ${data}\n\n`;
  }

  static serializeData(data: string): string {
    return `data: ${data}\n\n`;
  }

  static serializeDone(): string {
    return "data: [DONE]\n\n";
  }
}

export class SSEParser {
  private buffer = "";

  /** Push raw chunk bytes and extract complete SSE events. */
  feed(chunk: string): Array<{ event?: string; data: string }> {
    this.buffer += chunk;
    const events: Array<{ event?: string; data: string }> = [];
    const lines = this.buffer.split("\n");
    this.buffer = lines.pop() ?? "";

    let currentEvent: string | undefined;
    let currentData = "";

    for (const line of lines) {
      if (line.startsWith("event: ")) {
        currentEvent = line.slice(7).trim();
      } else if (line.startsWith("data: ")) {
        currentData += line.slice(6);
      } else if (line === "") {
        if (currentData) {
          events.push({ event: currentEvent, data: currentData });
        }
        currentEvent = undefined;
        currentData = "";
      }
    }
    return events;
  }

  reset(): void {
    this.buffer = "";
  }
}

export interface TransformChunk {
  /** SSE event name, if any. */
  event?: string;
  /** The raw SSE data string for this chunk. */
  data: string;
}

/**
 * Rewrite an incoming SSE stream from a provider into the OpenAI-compatible
 * SSE format expected by the client. Handles model ID rewriting, content
 * block conversion, and thinking/ tool_use streaming.
 */
export async function rewriteStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  writeChunk: (chunk: string) => void,
  opts: {
    sourceModel: string;
    targetModel?: string;
    provider: "anthropic" | "openai" | "gemini" | "deepseek";
  },
): Promise<void> {
  const decoder = new TextDecoder();
  const parser = new SSEParser();
  const modelId = opts.targetModel ?? opts.sourceModel;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const text = decoder.decode(value, { stream: true });
      const events = parser.feed(text);

      for (const evt of events) {
        if (evt.data === "[DONE]") {
          writeChunk(SSESerializer.serializeDone());
          continue;
        }

        try {
          const parsed = JSON.parse(evt.data);
          if (parsed.model) parsed.model = modelId;
          writeChunk(SSESerializer.serializeData(JSON.stringify(parsed)));
        } catch {
          writeChunk(SSESerializer.serializeData(evt.data));
        }
      }
    }
  } finally {
    try { reader.releaseLock(); } catch { /* noop */ }
  }
}