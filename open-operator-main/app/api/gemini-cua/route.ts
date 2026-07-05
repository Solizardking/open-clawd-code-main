import { NextResponse } from "next/server";
import { GoogleGenAI, Environment } from "@google/genai";
import type { Content, Part, Tool, GenerateContentConfig, FunctionCall } from "@google/genai";

// Initialize Google GenAI client
const ai = new GoogleGenAI({ apiKey: process.env.GOOGLE_API_KEY });

// Screen dimensions for coordinate normalization
const SCREEN_WIDTH = 1440;
const SCREEN_HEIGHT = 900;

// Convert normalized coordinates (0-999) to actual pixels
function denormalizeX(x: number): number {
    return Math.round((x / 1000) * SCREEN_WIDTH);
}

function denormalizeY(y: number): number {
    return Math.round((y / 1000) * SCREEN_HEIGHT);
}

// Banned URLs for safety
const BANNED_URLS = [
    "gemini.browserbase.com",
    "google.browserbase.com",
    "google-cua.browserbase.com",
    "arena.browserbase.com",
    "cua.browserbase.com",
    "operator.browserbase.com",
    "doge.ct.ws",
];

function isBannedUrl(url: string): boolean {
    return BANNED_URLS.some((banned) => url.includes(banned));
}

// Computer Use supported actions
type ComputerUseAction =
    | "open_web_browser"
    | "wait_5_seconds"
    | "go_back"
    | "go_forward"
    | "search"
    | "navigate"
    | "click_at"
    | "hover_at"
    | "type_text_at"
    | "key_combination"
    | "scroll_document"
    | "scroll_at"
    | "drag_and_drop";

interface ActionResult {
    action: string;
    success: boolean;
    data?: unknown;
    error?: string;
    coordinates?: { x: number; y: number };
}

// Store for active sessions and their conversation history
const sessionHistory = new Map<string, Content[]>();

export async function GET() {
    return NextResponse.json({
        message: "Gemini Computer Use Agent API ready",
        model: "gemini-2.5-computer-use-preview-10-2025",
        capabilities: [
            "Browser Control",
            "Agentic Vision",
            "Code Execution",
            "Google Search Grounding",
            "File Search RAG",
            "Image Understanding"
        ]
    });
}

export async function POST(request: Request) {
    try {
        const body = await request.json();
        const {
            action,
            sessionId,
            goal,
            screenshot,
            currentUrl,
            functionResults,
            safetyAcknowledged
        } = body;

        if (!sessionId) {
            return NextResponse.json(
                { error: "Missing sessionId" },
                { status: 400 }
            );
        }

        switch (action) {
            case "START": {
                if (!goal) {
                    return NextResponse.json(
                        { error: "Missing goal" },
                        { status: 400 }
                    );
                }

                // Initialize conversation history with the goal
                const initialContent: Content[] = [
                    {
                        role: "user",
                        parts: [
                            { text: goal }
                        ]
                    }
                ];

                // Add initial screenshot if provided
                if (screenshot) {
                    (initialContent[0].parts as Part[]).push({
                        inlineData: {
                            mimeType: "image/png",
                            data: screenshot
                        }
                    });
                }

                sessionHistory.set(sessionId, initialContent);

                // Configure Computer Use tool
                const computerUseTool: Tool = {
                    computerUse: {
                        environment: Environment.ENVIRONMENT_BROWSER,
                        excludedPredefinedFunctions: ["drag_and_drop"] // Exclude complex actions
                    }
                };

                // Optional: Add Google Search grounding for research tasks
                const tools: Tool[] = [computerUseTool];

                // Generate initial response
                const config: GenerateContentConfig = {
                    tools,
                    thinkingConfig: {
                        includeThoughts: true
                    }
                };

                const response = await ai.models.generateContent({
                    model: "gemini-2.5-computer-use-preview-10-2025",
                    contents: initialContent,
                    config
                });

                const candidate = response.candidates?.[0];
                if (!candidate) {
                    throw new Error("No response from model");
                }

                // Parse function calls from response
                const functionCalls = extractFunctionCalls(candidate.content?.parts || []);
                const textResponse = extractText(candidate.content?.parts || []);
                const thoughts = extractThoughts(candidate.content?.parts || []);

                // Update history with model response
                if (candidate.content) {
                    const history = sessionHistory.get(sessionId) || [];
                    history.push(candidate.content);
                    sessionHistory.set(sessionId, history);
                }

                return NextResponse.json({
                    success: true,
                    text: textResponse,
                    thoughts,
                    functionCalls,
                    requiresExecution: functionCalls.length > 0,
                    done: functionCalls.length === 0 && textResponse.length > 0
                });
            }

            case "CONTINUE": {
                // Get existing history
                const history = sessionHistory.get(sessionId);
                if (!history) {
                    return NextResponse.json(
                        { error: "Session not found. Start a new session first." },
                        { status: 400 }
                    );
                }

                // Build function responses from executed actions
                const functionResponseParts: Part[] = [];

                if (functionResults && Array.isArray(functionResults)) {
                    for (const result of functionResults) {
                        const responseData: Record<string, unknown> = {
                            url: currentUrl || ""
                        };

                        if (result.error) {
                            responseData.error = result.error;
                        }

                        if (safetyAcknowledged) {
                            responseData.safety_acknowledgement = "true";
                        }

                        functionResponseParts.push({
                            functionResponse: {
                                name: result.action,
                                response: responseData
                            }
                        });

                        // Add screenshot after action if provided
                        if (screenshot) {
                            functionResponseParts.push({
                                inlineData: {
                                    mimeType: "image/png",
                                    data: screenshot
                                }
                            });
                        }
                    }
                }

                // Add function responses to history  
                if (functionResponseParts.length > 0) {
                    history.push({
                        role: "user",
                        parts: functionResponseParts
                    });
                }

                // Configure tools
                const computerUseTool: Tool = {
                    computerUse: {
                        environment: Environment.ENVIRONMENT_BROWSER,
                        excludedPredefinedFunctions: ["drag_and_drop"]
                    }
                };

                const config: GenerateContentConfig = {
                    tools: [computerUseTool],
                    thinkingConfig: {
                        includeThoughts: true
                    }
                };

                // Generate next response
                const response = await ai.models.generateContent({
                    model: "gemini-2.5-computer-use-preview-10-2025",
                    contents: history,
                    config
                });

                const candidate = response.candidates?.[0];
                if (!candidate) {
                    throw new Error("No response from model");
                }

                // Parse response
                const functionCalls = extractFunctionCalls(candidate.content?.parts || []);
                const textResponse = extractText(candidate.content?.parts || []);
                const thoughts = extractThoughts(candidate.content?.parts || []);

                // Check for safety decisions
                const safetyDecision = extractSafetyDecision(functionCalls);

                // Update history
                if (candidate.content) {
                    history.push(candidate.content);
                    sessionHistory.set(sessionId, history);
                }

                return NextResponse.json({
                    success: true,
                    text: textResponse,
                    thoughts,
                    functionCalls,
                    safetyDecision,
                    requiresExecution: functionCalls.length > 0,
                    requiresConfirmation: safetyDecision === "require_confirmation",
                    done: functionCalls.length === 0 && textResponse.length > 0
                });
            }

            case "EXECUTE": {
                // This endpoint receives the function calls and executes them
                // The actual browser control is handled by the frontend via Playwright
                const { functionCalls: callsToExecute } = body;

                if (!callsToExecute || !Array.isArray(callsToExecute)) {
                    return NextResponse.json(
                        { error: "Missing functionCalls to execute" },
                        { status: 400 }
                    );
                }

                // Transform function calls to executable actions
                const actions: ActionResult[] = callsToExecute.map((call: FunctionCall) => {
                    const result: ActionResult = {
                        action: call.name || "",
                        success: true
                    };

                    const args = call.args as Record<string, unknown> || {};

                    // Denormalize coordinates if present
                    if (typeof args.x === 'number' && typeof args.y === 'number') {
                        result.coordinates = {
                            x: denormalizeX(args.x),
                            y: denormalizeY(args.y)
                        };
                    }

                    // Check for blocked URLs
                    if (call.name === "navigate" && typeof args.url === 'string') {
                        if (isBannedUrl(args.url)) {
                            result.success = false;
                            result.error = `Navigation to ${args.url} is blocked`;
                        }
                    }

                    result.data = args;
                    return result;
                });

                return NextResponse.json({
                    success: true,
                    actions
                });
            }

            case "CLEANUP": {
                // Clean up session history
                sessionHistory.delete(sessionId);
                return NextResponse.json({
                    success: true,
                    message: "Session cleaned up"
                });
            }

            default:
                return NextResponse.json(
                    { error: "Invalid action type" },
                    { status: 400 }
                );
        }
    } catch (error) {
        console.error("Gemini Computer Use Agent error:", error);
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : "Unknown error"
            },
            { status: 500 }
        );
    }
}

// Helper functions to extract data from model response parts
function extractFunctionCalls(parts: Part[]): FunctionCall[] {
    const calls: FunctionCall[] = [];
    for (const part of parts) {
        if (part.functionCall) {
            calls.push(part.functionCall);
        }
    }
    return calls;
}

function extractText(parts: Part[]): string {
    const textParts: string[] = [];
    for (const part of parts) {
        if (part.text && !(part as unknown as { thought?: boolean }).thought) {
            textParts.push(part.text);
        }
    }
    return textParts.join(" ");
}

function extractThoughts(parts: Part[]): string[] {
    const thoughts: string[] = [];
    for (const part of parts) {
        if (part.text && (part as unknown as { thought?: boolean }).thought) {
            thoughts.push(part.text);
        }
    }
    return thoughts;
}

function extractSafetyDecision(functionCalls: FunctionCall[]): string | null {
    for (const call of functionCalls) {
        const args = call.args as Record<string, unknown>;
        if (args?.safety_decision) {
            const decision = args.safety_decision as Record<string, unknown>;
            return decision.decision as string || null;
        }
    }
    return null;
}
