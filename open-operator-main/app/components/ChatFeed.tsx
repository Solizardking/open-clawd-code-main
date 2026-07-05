"use client";

import { motion } from "framer-motion";
import { useState, useEffect, useCallback, useRef } from "react";
import { useWindowSize } from "usehooks-ts";
import Image from "next/image";
import { useAtom } from "jotai/react";
import { contextIdAtom } from "../atoms";
import posthog from "posthog-js";

interface ChatFeedProps {
  initialMessage?: string;
  onClose: () => void;
  url?: string;
}

export interface BrowserStep {
  text: string;
  reasoning: string;
  tool: "GOTO" | "ACT" | "EXTRACT" | "OBSERVE" | "CLOSE" | "WAIT" | "NAVBACK";
  instruction: string;
  stepNumber?: number;
}

interface AgentState {
  sessionId: string | null;
  sessionUrl: string | null;
  steps: BrowserStep[];
  isLoading: boolean;
}

const toolColors: Record<string, { bg: string; text: string; border: string }> = {
  GOTO: { bg: "bg-[#9945ff]/10", text: "text-[#9945ff]", border: "border-[#9945ff]/30" },
  ACT: { bg: "bg-[#14f195]/10", text: "text-[#14f195]", border: "border-[#14f195]/30" },
  EXTRACT: { bg: "bg-[#00d9ff]/10", text: "text-[#00d9ff]", border: "border-[#00d9ff]/30" },
  OBSERVE: { bg: "bg-[#ffbd2e]/10", text: "text-[#ffbd2e]", border: "border-[#ffbd2e]/30" },
  CLOSE: { bg: "bg-[#ff5f57]/10", text: "text-[#ff5f57]", border: "border-[#ff5f57]/30" },
  WAIT: { bg: "bg-gray-500/10", text: "text-gray-400", border: "border-gray-500/30" },
  NAVBACK: { bg: "bg-[#9945ff]/10", text: "text-[#9945ff]", border: "border-[#9945ff]/30" },
};

export default function ChatFeed({ initialMessage, onClose }: ChatFeedProps) {
  const [isLoading, setIsLoading] = useState(false);
  const { width } = useWindowSize();
  const isMobile = width ? width < 768 : false;
  const initializationRef = useRef(false);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const [isAgentFinished, setIsAgentFinished] = useState(false);
  const [contextId, setContextId] = useAtom(contextIdAtom);
  const agentStateRef = useRef<AgentState>({
    sessionId: null,
    sessionUrl: null,
    steps: [],
    isLoading: false,
  });

  const [uiState, setUiState] = useState<{
    sessionId: string | null;
    sessionUrl: string | null;
    steps: BrowserStep[];
  }>({
    sessionId: null,
    sessionUrl: null,
    steps: [],
  });

  const scrollToBottom = useCallback(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop =
        chatContainerRef.current.scrollHeight;
    }
  }, []);

  useEffect(() => {
    if (
      uiState.steps.length > 0 &&
      uiState.steps[uiState.steps.length - 1].tool === "CLOSE"
    ) {
      setIsAgentFinished(true);
      fetch("/api/session", {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sessionId: uiState.sessionId,
        }),
      });
    }
  }, [uiState.sessionId, uiState.steps]);

  useEffect(() => {
    scrollToBottom();
  }, [uiState.steps, scrollToBottom]);

  useEffect(() => {
    console.log("useEffect called");
    const initializeSession = async () => {
      if (initializationRef.current) return;
      initializationRef.current = true;

      if (initialMessage && !agentStateRef.current.sessionId) {
        setIsLoading(true);
        try {
          const sessionResponse = await fetch("/api/session", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              contextId: contextId,
            }),
          });
          const sessionData = await sessionResponse.json();

          if (!sessionData.success) {
            throw new Error(sessionData.error || "Failed to create session");
          }

          setContextId(sessionData.contextId);

          agentStateRef.current = {
            ...agentStateRef.current,
            sessionId: sessionData.sessionId,
            sessionUrl: sessionData.sessionUrl.replace(
              "https://www.browserbase.com/devtools-fullscreen/inspector.html",
              "https://www.browserbase.com/devtools-internal-compiled/index.html"
            ),
          };

          setUiState({
            sessionId: sessionData.sessionId,
            sessionUrl: sessionData.sessionUrl.replace(
              "https://www.browserbase.com/devtools-fullscreen/inspector.html",
              "https://www.browserbase.com/devtools-internal-compiled/index.html"
            ),
            steps: [],
          });

          const response = await fetch("/api/agent", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              goal: initialMessage,
              sessionId: sessionData.sessionId,
              action: "START",
            }),
          });

          const data = await response.json();
          posthog.capture("agent_start", {
            goal: initialMessage,
            sessionId: sessionData.sessionId,
            contextId: sessionData.contextId,
          });

          if (data.success) {
            const newStep = {
              text: data.result.text,
              reasoning: data.result.reasoning,
              tool: data.result.tool,
              instruction: data.result.instruction,
              stepNumber: 1,
            };

            agentStateRef.current = {
              ...agentStateRef.current,
              steps: [newStep],
            };

            setUiState((prev) => ({
              ...prev,
              steps: [newStep],
            }));

            // Continue with subsequent steps
            while (true) {
              const nextStepResponse = await fetch("/api/agent", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  goal: initialMessage,
                  sessionId: sessionData.sessionId,
                  previousSteps: agentStateRef.current.steps,
                  action: "GET_NEXT_STEP",
                }),
              });

              const nextStepData = await nextStepResponse.json();

              if (!nextStepData.success) {
                throw new Error("Failed to get next step");
              }

              const nextStep = {
                ...nextStepData.result,
                stepNumber: agentStateRef.current.steps.length + 1,
              };

              agentStateRef.current = {
                ...agentStateRef.current,
                steps: [...agentStateRef.current.steps, nextStep],
              };

              setUiState((prev) => ({
                ...prev,
                steps: agentStateRef.current.steps,
              }));

              if (nextStepData.done || nextStepData.result.tool === "CLOSE") {
                break;
              }

              const executeResponse = await fetch("/api/agent", {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  sessionId: sessionData.sessionId,
                  step: nextStepData.result,
                  action: "EXECUTE_STEP",
                }),
              });

              const executeData = await executeResponse.json();

              posthog.capture("agent_execute_step", {
                goal: initialMessage,
                sessionId: sessionData.sessionId,
                contextId: sessionData.contextId,
                step: nextStepData.result,
              });

              if (!executeData.success) {
                throw new Error("Failed to execute step");
              }

              if (executeData.done) {
                break;
              }
            }
          }
        } catch (error) {
          console.error("Session initialization error:", error);
        } finally {
          setIsLoading(false);
        }
      }
    };

    initializeSession();
  }, [initialMessage]);

  const springConfig = {
    type: "spring",
    stiffness: 350,
    damping: 30,
  };

  const containerVariants = {
    hidden: { opacity: 0, scale: 0.95 },
    visible: {
      opacity: 1,
      scale: 1,
      transition: {
        ...springConfig,
        staggerChildren: 0.1,
      },
    },
    exit: {
      opacity: 0,
      scale: 0.95,
      transition: { duration: 0.2 },
    },
  };

  const messageVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -20 },
  };

  return (
    <motion.div
      className="min-h-screen bg-[#0d0d12] flex flex-col"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
    >
      <motion.nav
        className="flex justify-between items-center px-8 py-4 bg-[#141419] border-b border-[#252530] shadow-lg"
        initial={{ y: -20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.2 }}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg overflow-hidden">
            <Image
              src="https://pub-9af07bef0b9a404f9d37dd58eb5dd90a.r2.dev/pdfs/ChatGPT%20Image%20Jan%2028%2C%202026%2C%2004_40_32%20PM.png"
              alt="MawdUse"
              className="w-full h-full object-cover"
              width={40}
              height={40}
              unoptimized
            />
          </div>
          <span className="font-ppneue text-white text-lg font-semibold">Mawd Operator</span>
        </div>
        <div className="flex items-center gap-3">
          {/* Status indicators */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#1a1a24] border border-[#252530]">
            <div className={`w-2 h-2 rounded-full ${isAgentFinished ? 'bg-[#14f195]' : 'bg-[#ffbd2e] animate-pulse'}`}></div>
            <span className={`text-xs font-medium ${isAgentFinished ? 'text-[#14f195]' : 'text-[#ffbd2e]'}`}>
              {isAgentFinished ? 'Completed' : 'Running'}
            </span>
          </div>

          <motion.button
            onClick={onClose}
            className="px-4 py-2 bg-[#1a1a24] hover:bg-[#252530] text-gray-400 hover:text-white transition-all rounded-lg font-ppsupply flex items-center gap-2 border border-[#252530] hover:border-[#9945ff]"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
          >
            Close
            {!isMobile && (
              <kbd className="px-2 py-0.5 text-xs bg-[#252530] rounded border border-[#3a3a4a] text-gray-500">ESC</kbd>
            )}
          </motion.button>
        </div>
      </motion.nav>

      <main className="flex-1 flex flex-col items-center p-6">
        <motion.div
          className="w-full max-w-[1400px] relative"
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.3 }}
        >
          {/* Gradient border effect */}
          <div className="absolute -inset-0.5 bg-gradient-to-r from-[#9945ff] via-[#00d9ff] to-[#14f195] rounded-2xl opacity-20 blur-sm"></div>

          <div className="relative bg-[#141419] border border-[#252530] rounded-2xl overflow-hidden">
            {/* Window controls */}
            <div className="w-full h-12 bg-[#1a1a24] border-b border-[#252530] flex items-center px-4">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-[#ff5f57]" />
                <div className="w-3 h-3 rounded-full bg-[#ffbd2e]" />
                <div className="w-3 h-3 rounded-full bg-[#28c840]" />
              </div>
              <div className="flex-1 text-center">
                <span className="text-xs text-gray-500 font-mono">
                  Session: {uiState.sessionId?.slice(0, 8) || '...'}
                </span>
              </div>
            </div>

            <div className="flex flex-col md:flex-row">
              {/* Browser View */}
              {uiState.sessionUrl && !isAgentFinished && (
                <div className="flex-1 p-4 border-b md:border-b-0 md:border-r border-[#252530] order-first md:order-last">
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ delay: 0.4 }}
                    className="w-full aspect-video rounded-xl overflow-hidden border border-[#252530]"
                  >
                    <iframe
                      src={uiState.sessionUrl}
                      className="w-full h-full"
                      sandbox="allow-same-origin allow-scripts allow-forms"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      title="Browser Session"
                    />
                  </motion.div>
                </div>
              )}

              {isAgentFinished && (
                <div className="flex-1 p-4 border-b md:border-b-0 md:border-r border-[#252530] order-first md:order-last">
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: 0.4 }}
                    className="w-full aspect-video rounded-xl border border-[#252530] bg-[#1a1a24] flex items-center justify-center"
                  >
                    <div className="text-center p-8">
                      <motion.div
                        initial={{ scale: 0 }}
                        animate={{ scale: 1 }}
                        transition={{ type: "spring", delay: 0.5 }}
                        className="w-20 h-20 rounded-full bg-gradient-to-br from-[#14f195] to-[#9945ff] flex items-center justify-center mx-auto mb-6"
                      >
                        <span className="text-4xl">✓</span>
                      </motion.div>
                      <h3 className="text-xl font-semibold text-white mb-2">Task Completed</h3>
                      <p className="text-gray-400 max-w-md">
                        &quot;{initialMessage}&quot;
                      </p>
                    </div>
                  </motion.div>
                </div>
              )}

              {/* Steps Panel */}
              <div className="md:w-[420px] p-4 min-w-0 md:h-[calc(56.25vw-3rem)] md:max-h-[calc(100vh-12rem)]">
                <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[#252530]">
                  <div className="w-6 h-6 rounded bg-gradient-to-br from-[#9945ff] to-[#00d9ff] flex items-center justify-center">
                    <span className="text-xs">📋</span>
                  </div>
                  <span className="font-semibold text-white">Agent Steps</span>
                  <span className="ml-auto text-xs text-gray-500 bg-[#1a1a24] px-2 py-1 rounded">
                    {uiState.steps.length} steps
                  </span>
                </div>

                <div
                  ref={chatContainerRef}
                  className="h-[calc(100%-50px)] overflow-y-auto space-y-3 pr-2"
                >
                  {initialMessage && (
                    <motion.div
                      variants={messageVariants}
                      className="p-4 bg-gradient-to-br from-[#9945ff]/10 to-[#14f195]/10 rounded-xl font-ppsupply border border-[#9945ff]/20"
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-xs text-[#9945ff] font-semibold uppercase tracking-wide">Goal</span>
                      </div>
                      <p className="text-white">{initialMessage}</p>
                    </motion.div>
                  )}

                  {uiState.steps.map((step, index) => {
                    const colors = toolColors[step.tool] || toolColors.WAIT;
                    return (
                      <motion.div
                        key={index}
                        variants={messageVariants}
                        className="p-4 bg-[#1a1a24] border border-[#252530] rounded-xl font-ppsupply space-y-3 hover:border-[#3a3a4a] transition-colors"
                      >
                        <div className="flex justify-between items-center">
                          <span className="text-xs text-gray-500">
                            Step {step.stepNumber}
                          </span>
                          <span className={`px-2 py-0.5 ${colors.bg} ${colors.text} border ${colors.border} rounded text-xs font-mono`}>
                            {step.tool}
                          </span>
                        </div>
                        <p className="font-medium text-white">{step.text}</p>
                        <div className="pt-2 border-t border-[#252530]">
                          <p className="text-sm text-gray-400">
                            <span className="text-gray-500">Reasoning: </span>
                            {step.reasoning}
                          </p>
                        </div>
                      </motion.div>
                    );
                  })}

                  {isLoading && (
                    <motion.div
                      variants={messageVariants}
                      className="p-4 bg-[#1a1a24] border border-[#252530] rounded-xl font-ppsupply"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex gap-1">
                          <div className="w-2 h-2 rounded-full bg-[#9945ff] animate-bounce" style={{ animationDelay: "0ms" }}></div>
                          <div className="w-2 h-2 rounded-full bg-[#00d9ff] animate-bounce" style={{ animationDelay: "150ms" }}></div>
                          <div className="w-2 h-2 rounded-full bg-[#14f195] animate-bounce" style={{ animationDelay: "300ms" }}></div>
                        </div>
                        <span className="text-gray-400">Processing...</span>
                      </div>
                    </motion.div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </main>
    </motion.div>
  );
}
