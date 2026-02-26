"use client";
import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send,
  Sparkles,
  Search,
  Palette,
  Image as ImageIcon,
  Check,
  X,
  Loader2,
  Trash2,
  Bot,
  User,
  Video,
  Film,
} from "lucide-react";
import { useChatStore } from "@/stores/chat-store";
import { getImageUrl } from "@/lib/api";

const isVideoPath = (path: string) =>
  /\.(mp4|webm|mov)$/i.test(path);

const statusConfig: Record<string, { icon: any; label: string; color: string }> = {
  idle: { icon: Sparkles, label: "Ready", color: "text-muted-foreground" },
  processing: { icon: Loader2, label: "Processing...", color: "text-primary" },
  researching: { icon: Search, label: "Researching brand...", color: "text-blue-400" },
  planning: { icon: Palette, label: "Planning creative...", color: "text-purple-400" },
  generating: { icon: ImageIcon, label: "Generating...", color: "text-emerald-400" },
};

export default function StudioPage() {
  const {
    messages,
    agentStatus,
    pendingApproval,
    sendMessage,
    respondToApproval,
    clearMessages,
    generationMode,
    setGenerationMode,
    videoProgress,
  } = useChatStore();

  const [input, setInput] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, agentStatus]);

  const handleSend = () => {
    const text = input.trim();
    if (!text) return;
    sendMessage(text);
    setInput("");
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const status = statusConfig[agentStatus.status] || statusConfig.idle;
  const StatusIcon = status.icon;
  const isProcessing = agentStatus.status !== "idle";

  return (
    <div className="h-screen flex flex-col">
      {/* Header */}
      <div className="h-16 border-b border-border px-6 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-semibold">Creative Studio</h1>
          <div className={`flex items-center gap-2 text-sm ${status.color}`}>
            <StatusIcon
              className={`w-4 h-4 ${isProcessing ? "animate-spin" : ""}`}
            />
            <span>{status.label}</span>
            {isProcessing && (
              <div className="flex gap-1">
                <div className="w-1.5 h-1.5 rounded-full bg-primary typing-dot" />
                <div className="w-1.5 h-1.5 rounded-full bg-primary typing-dot" />
                <div className="w-1.5 h-1.5 rounded-full bg-primary typing-dot" />
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {/* Mode Toggle */}
          <div className="flex items-center bg-secondary rounded-lg p-0.5 border border-border">
            <button
              onClick={() => setGenerationMode("image")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                generationMode === "image"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Image
            </button>
            <button
              onClick={() => setGenerationMode("video")}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium transition-all ${
                generationMode === "video"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              Video
            </button>
          </div>

          <button
            onClick={clearMessages}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-destructive transition-colors"
            title="Clear chat history"
          >
            <Trash2 className="w-4 h-4" />
            Clear
          </button>
        </div>
      </div>

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              className="mb-6"
            >
              <div className="w-16 h-16 rounded-2xl animated-gradient flex items-center justify-center mx-auto mb-4">
                <Sparkles className="w-8 h-8 text-white" />
              </div>
              <h2 className="text-xl font-semibold mb-2">
                Welcome to the Creative Studio
              </h2>
              <p className="text-muted-foreground max-w-md">
                Describe what you want to create. For example:
              </p>
            </motion.div>
            <div className="space-y-3 max-w-lg">
              {[
                "Create a Nike Air Zoom promotional post for marathon runners",
                "Generate an Adidas Ultraboost lifestyle photo with urban vibes",
                "Make a Starbucks seasonal drink promo with cozy autumn theme",
              ].map((example, i) => (
                <motion.button
                  key={example}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.3 + i * 0.1 }}
                  onClick={() => {
                    setInput(example);
                    inputRef.current?.focus();
                  }}
                  className="block w-full text-left px-4 py-3 rounded-xl border border-border bg-card/50 text-sm text-muted-foreground hover:text-foreground hover:border-primary/30 hover:bg-card transition-all"
                >
                  &ldquo;{example}&rdquo;
                </motion.button>
              ))}
            </div>
          </div>
        )}

        <AnimatePresence mode="popLayout">
          {messages.map((msg) => (
            <motion.div
              key={msg.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className={`flex gap-3 ${
                msg.role === "user" ? "justify-end" : "justify-start"
              }`}
            >
              {msg.role === "assistant" && (
                <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-1">
                  <Bot className="w-4 h-4 text-primary" />
                </div>
              )}
              <div
                className={`max-w-[75%] rounded-2xl px-4 py-3 ${
                  msg.role === "user"
                    ? "bg-primary text-primary-foreground rounded-tr-md"
                    : "bg-card border border-border rounded-tl-md"
                }`}
              >
                <div className="text-sm whitespace-pre-wrap leading-relaxed">
                  {msg.content}
                </div>

                {/* Render images if present */}
                {msg.images && msg.images.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {msg.images.map((imgPath, i) => (
                      <div
                        key={i}
                        className="rounded-xl overflow-hidden border border-border"
                      >
                        <img
                          src={getImageUrl(imgPath)}
                          alt="Generated content"
                          className="w-full max-w-md"
                          loading="lazy"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {/* Render videos if present */}
                {msg.videos && msg.videos.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {msg.videos.map((vidPath, i) => (
                      <div
                        key={i}
                        className="rounded-xl overflow-hidden border border-border"
                      >
                        <video
                          src={getImageUrl(vidPath)}
                          controls
                          className="w-full max-w-md rounded-xl"
                          preload="metadata"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {msg.role === "user" && (
                <div className="w-8 h-8 rounded-lg bg-secondary flex items-center justify-center flex-shrink-0 mt-1">
                  <User className="w-4 h-4 text-muted-foreground" />
                </div>
              )}
            </motion.div>
          ))}
        </AnimatePresence>

        {/* Agent step indicator */}
        {isProcessing && agentStatus.message && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-start gap-3"
          >
            <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0 mt-1">
              <Bot className="w-4 h-4 text-primary" />
            </div>
            <div className="bg-card border border-border rounded-2xl rounded-tl-md px-4 py-3">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{agentStatus.message}</span>
              </div>
            </div>
          </motion.div>
        )}

        {/* Video progress indicator */}
        {videoProgress && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex items-start gap-3"
          >
            <div className="w-8 h-8 rounded-lg bg-purple-500/10 flex items-center justify-center flex-shrink-0 mt-1">
              <Film className="w-4 h-4 text-purple-400" />
            </div>
            <div className="bg-card border border-border rounded-2xl rounded-tl-md px-4 py-3 min-w-[250px]">
              <div className="flex items-center gap-2 text-sm text-muted-foreground mb-2">
                <Video className="w-3 h-3 animate-pulse text-purple-400" />
                <span>Generating video... {videoProgress.percent}%</span>
              </div>
              <div className="w-full bg-secondary rounded-full h-2">
                <motion.div
                  className="bg-gradient-to-r from-purple-500 to-blue-500 h-2 rounded-full"
                  initial={{ width: 0 }}
                  animate={{ width: `${videoProgress.percent}%` }}
                  transition={{ duration: 0.5 }}
                />
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">
                {videoProgress.status}
              </p>
            </div>
          </motion.div>
        )}

        {/* Approval dialog */}
        <AnimatePresence>
          {pendingApproval && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex items-start gap-3"
            >
              <div className="w-8 h-8 rounded-lg bg-amber-500/10 flex items-center justify-center flex-shrink-0 mt-1">
                <Sparkles className="w-4 h-4 text-amber-500" />
              </div>
              <div className="bg-card border border-amber-500/30 rounded-2xl rounded-tl-md px-4 py-4 max-w-md">
                <p className="text-sm font-medium mb-2">
                  ⚠️ Approval Required: {pendingApproval.toolName}
                </p>
                <p className="text-sm text-muted-foreground mb-4">
                  {pendingApproval.reason}
                </p>
                <div className="flex gap-3">
                  <button
                    onClick={() =>
                      respondToApproval(pendingApproval.approvalId, true)
                    }
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500/10 text-emerald-400 text-sm font-medium hover:bg-emerald-500/20 transition-colors"
                  >
                    <Check className="w-4 h-4" /> Approve
                  </button>
                  <button
                    onClick={() =>
                      respondToApproval(pendingApproval.approvalId, false)
                    }
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-destructive/10 text-destructive text-sm font-medium hover:bg-destructive/20 transition-colors"
                  >
                    <X className="w-4 h-4" /> Deny
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="border-t border-border p-4">
        <div className="max-w-4xl mx-auto flex items-end gap-3">
          <div className="flex-1 relative">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={generationMode === "video" ? "Describe the video you want to create..." : "Describe the image you want to create..."}
              rows={1}
              className="w-full resize-none px-4 py-3 rounded-xl bg-secondary border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 focus:border-primary transition-all text-sm"
              style={{ maxHeight: 120, minHeight: 44 }}
              disabled={isProcessing}
            />
          </div>
          <button
            onClick={handleSend}
            disabled={!input.trim() || isProcessing}
            className="flex-shrink-0 w-11 h-11 rounded-xl bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all"
          >
            {isProcessing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Send className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
