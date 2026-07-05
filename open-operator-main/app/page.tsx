"use client";

import { useState, useEffect, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import ChatFeed from "./components/ChatFeed";
import AnimatedButton from "./components/AnimatedButton";
import Image from "next/image";
import posthog from "posthog-js";

const Tooltip = ({ children, text }: { children: React.ReactNode; text: string }) => {
  return (
    <div className="relative group">
      {children}
      <span className="absolute hidden group-hover:block w-auto px-3 py-2 min-w-max left-1/2 -translate-x-1/2 translate-y-3 bg-[#1a1a24] text-gray-300 text-xs rounded-md font-ppsupply border border-[#252530] shadow-lg z-50">
        {text}
      </span>
    </div>
  );
};

export default function Home() {
  const [isChatVisible, setIsChatVisible] = useState(false);
  const [initialMessage, setInitialMessage] = useState("");

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isChatVisible && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        const form = document.querySelector("form") as HTMLFormElement;
        if (form) {
          form.requestSubmit();
        }
      }

      if (!isChatVisible && (e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        const input = document.querySelector(
          'input[name="message"]'
        ) as HTMLInputElement;
        if (input) {
          input.focus();
        }
      }

      if (isChatVisible && e.key === "Escape") {
        e.preventDefault();
        setIsChatVisible(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isChatVisible]);

  const startChat = useCallback(
    (finalMessage: string) => {
      setInitialMessage(finalMessage);
      setIsChatVisible(true);

      try {
        posthog.capture("submit_message", {
          message: finalMessage,
        });
      } catch (e) {
        console.error(e);
      }
    },
    [setInitialMessage, setIsChatVisible]
  );

  return (
    <AnimatePresence mode="wait">
      {!isChatVisible ? (
        <div className="min-h-screen bg-[#0d0d12] flex flex-col">
          {/* Top Navigation */}
          <nav className="flex justify-between items-center px-8 py-4 bg-[#141419] border-b border-[#252530]">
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
              <span className="font-ppsupply text-white text-lg font-semibold">Mawd Operator</span>
            </div>
            <div className="flex items-center gap-3">
              {/* Network Status Badge */}
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#1a1a24] border border-[#252530]">
                <div className="w-2 h-2 rounded-full bg-[#14f195] animate-pulse"></div>
                <span className="text-xs text-[#14f195] font-medium">Connected</span>
              </div>
              <a
                href="https://github.com/browserbase/open-operator"
                target="_blank"
                rel="noopener noreferrer"
              >
                <button className="h-fit flex items-center justify-center px-4 py-2 rounded-lg bg-[#1a1a24] hover:bg-[#252530] gap-2 text-sm font-medium text-gray-300 border border-[#252530] hover:border-[#9945ff] transition-all duration-200">
                  <Image
                    src="/github.svg"
                    alt="GitHub"
                    width={18}
                    height={18}
                    className="opacity-80"
                  />
                  View GitHub
                </button>
              </a>
            </div>
          </nav>

          {/* Main Content */}
          <main className="flex-1 flex flex-col items-center justify-center p-6">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="w-full max-w-[680px]"
            >
              {/* Main Card */}
              <div className="relative">
                {/* Gradient border effect */}
                <div className="absolute -inset-0.5 bg-gradient-to-r from-[#9945ff] via-[#00d9ff] to-[#14f195] rounded-2xl opacity-20 blur-sm"></div>

                <div className="relative bg-[#141419] border border-[#252530] rounded-2xl overflow-hidden">
                  {/* Window controls */}
                  <div className="w-full h-12 bg-[#1a1a24] border-b border-[#252530] flex items-center px-4">
                    <div className="flex items-center gap-2">
                      <Tooltip text="Close">
                        <div className="w-3 h-3 rounded-full bg-[#ff5f57] hover:bg-[#ff3b30] cursor-pointer transition-colors" />
                      </Tooltip>
                      <Tooltip text="Minimize">
                        <div className="w-3 h-3 rounded-full bg-[#ffbd2e] hover:bg-[#ff9500] cursor-pointer transition-colors" />
                      </Tooltip>
                      <Tooltip text="Maximize">
                        <div className="w-3 h-3 rounded-full bg-[#28c840] hover:bg-[#34c759] cursor-pointer transition-colors" />
                      </Tooltip>
                    </div>
                    <div className="flex-1 text-center">
                      <span className="text-xs text-gray-500 font-mono">browser-agent://localhost</span>
                    </div>
                  </div>

                  <div className="p-8 flex flex-col items-center gap-8">
                    <div className="flex flex-col items-center gap-4">
                      {/* Animated logo */}
                      <motion.div
                        animate={{
                          boxShadow: [
                            "0 0 20px rgba(153, 69, 255, 0.3)",
                            "0 0 40px rgba(66, 133, 244, 0.3)",
                            "0 0 40px rgba(20, 241, 149, 0.3)",
                            "0 0 20px rgba(153, 69, 255, 0.3)"
                          ]
                        }}
                        transition={{ duration: 4, repeat: Infinity }}
                        className="w-20 h-20 rounded-2xl overflow-hidden"
                      >
                        <Image
                          src="https://pub-9af07bef0b9a404f9d37dd58eb5dd90a.r2.dev/pdfs/ChatGPT%20Image%20Jan%2028%2C%202026%2C%2004_40_32%20PM.png"
                          alt="Mawd Operator"
                          className="w-full h-full object-cover"
                          width={80}
                          height={80}
                          unoptimized
                        />
                      </motion.div>

                      <h1 className="text-3xl font-ppneue text-white text-center">
                        <span className="gradient-text">Mawd Operator</span>
                      </h1>
                      <p className="text-sm font-ppsupply text-gray-400 text-center max-w-lg">
                        Powered by <span className="text-[#4285f4]">Google Gemini</span> Computer Use with Agentic Vision.
                        Watch AI browse the web autonomously.
                      </p>
                      {/* Capability badges */}
                      <div className="flex flex-wrap justify-center gap-2 mt-2">
                        <span className="px-2 py-1 rounded-full text-xs font-mono bg-[#4285f4]/20 text-[#4285f4] border border-[#4285f4]/30">
                          🖥️ Computer Use
                        </span>
                        <span className="px-2 py-1 rounded-full text-xs font-mono bg-[#9945ff]/20 text-[#9945ff] border border-[#9945ff]/30">
                          👁️ Agentic Vision
                        </span>
                        <span className="px-2 py-1 rounded-full text-xs font-mono bg-[#14f195]/20 text-[#14f195] border border-[#14f195]/30">
                          🔍 Google Search
                        </span>
                        <span className="px-2 py-1 rounded-full text-xs font-mono bg-[#00d9ff]/20 text-[#00d9ff] border border-[#00d9ff]/30">
                          💻 Code Execution
                        </span>
                      </div>
                    </div>

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const formData = new FormData(e.currentTarget);
                        const input = e.currentTarget.querySelector(
                          'input[name="message"]'
                        ) as HTMLInputElement;
                        const message = (formData.get("message") as string).trim();
                        const finalMessage = message || input.placeholder;
                        startChat(finalMessage);
                      }}
                      className="w-full flex flex-col items-center gap-4"
                    >
                      <div className="relative w-full group">
                        <div className="absolute -inset-0.5 bg-gradient-to-r from-[#9945ff] to-[#14f195] rounded-xl opacity-0 group-focus-within:opacity-50 blur transition-opacity duration-300"></div>
                        <div className="relative flex items-center">
                          <input
                            name="message"
                            type="text"
                            placeholder="What's the price of Solana?"
                            className="w-full px-5 py-4 pr-[110px] bg-[#1a1a24] border border-[#252530] rounded-xl text-white placeholder:text-gray-500 focus:outline-none focus:border-[#9945ff] transition-colors font-ppsupply"
                          />
                          <AnimatedButton type="submit">Run</AnimatedButton>
                        </div>
                      </div>
                    </form>

                    {/* Quick action buttons */}
                    <div className="grid grid-cols-2 gap-3 w-full">
                      {[
                        { text: "Who is the top contributor to Stagehand?", query: "Who is the top GitHub contributor to Stagehand by Browserbase?" },
                        { text: "What's the price of Bitcoin?", query: "What's the current price of Bitcoin?" },
                        { text: "Latest Solana news", query: "What's the latest news about Solana?" },
                        { text: "How much is NVIDIA stock?", query: "How much is NVIDIA stock?" }
                      ].map((item, idx) => (
                        <motion.button
                          key={idx}
                          onClick={() => startChat(item.query)}
                          whileHover={{ scale: 1.02, borderColor: "#9945ff" }}
                          whileTap={{ scale: 0.98 }}
                          className="p-4 text-sm text-gray-400 bg-[#1a1a24] border border-[#252530] rounded-xl hover:text-[#14f195] hover:border-[#9945ff] transition-all font-ppsupply text-left"
                        >
                          {item.text}
                        </motion.button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer */}
              <motion.p
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.5 }}
                className="text-sm font-ppsupply text-center mt-8 text-gray-500"
              >
                Powered by{" "}
                <a
                  href="https://stagehand.dev"
                  className="text-[#ffbd2e] hover:underline"
                >
                  🤘 Stagehand
                </a>{" "}
                on{" "}
                <a
                  href="https://browserbase.com"
                  className="text-[#9945ff] hover:underline"
                >
                  🅱️ Browserbase
                </a>
              </motion.p>
            </motion.div>
          </main>
        </div>
      ) : (
        <ChatFeed
          initialMessage={initialMessage}
          onClose={() => setIsChatVisible(false)}
        />
      )}
    </AnimatePresence>
  );
}
