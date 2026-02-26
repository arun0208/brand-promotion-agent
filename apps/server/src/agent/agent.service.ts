import { Injectable, OnModuleInit, Logger } from "@nestjs/common";
import { EventEmitter } from "node:events";
import { resolve } from "node:path";
import { existsSync, readFileSync } from "node:fs";

// Import core agent system
import { Gateway } from "../../../../core/gateway/Gateway.js";
import { ModelFallback } from "../../../../runtime/llm/ModelFallback.js";
import {
  NanoBananaImageTool,
  OPENAI_IMAGE_MODELS,
} from "../../../../core/tools/NanoBananaImageTool.js";
import { KlingVideoTool } from "../../../../core/tools/KlingVideoTool.js";
import type {
  LLMClientOptions,
  NormalizedMessage,
  OutgoingMessage,
  ToolCall,
  AgentRunResult,
  SystemEvent,
  AgentStep,
} from "../../../../core/types.js";

/**
 * AgentService — bridges NestJS with the core Gateway.
 *
 * Initializes the agent system (Gateway, LLM, ImageTool) and provides
 * methods to send messages and receive events for each user.
 *
 * Uses composition (not inheritance) for EventEmitter to avoid
 * NestJS DI metadata issues when extending native Node.js classes.
 */
@Injectable()
export class AgentService implements OnModuleInit {
  private gateway!: Gateway;
  private readonly logger = new Logger("AgentService");
  private readonly emitter = new EventEmitter();

  // Pending approval resolvers per user
  private pendingApprovals = new Map<
    string,
    { resolve: (approved: boolean) => void; call: ToolCall; reason: string }
  >();

  /** Subscribe to agent events (delegates to internal EventEmitter) */
  on(event: string, listener: (...args: any[]) => void): this {
    this.emitter.on(event, listener);
    return this;
  }

  /** Emit an agent event (delegates to internal EventEmitter) */
  emit(event: string, ...args: any[]): boolean {
    return this.emitter.emit(event, ...args);
  }

  onModuleInit() {
    this.initializeGateway();
  }

  private initializeGateway() {
    // Build model config list from API keys
    const models: LLMClientOptions[] = [];

    const groqKey = process.env.GROQ_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    if (openaiKey) {
      models.push({ provider: "openai", model: "gpt-4o", apiKey: openaiKey });
      models.push({ provider: "openai", model: "gpt-4o-mini", apiKey: openaiKey });
    }
    if (groqKey) {
      models.push({ provider: "groq", model: "llama-3.3-70b-versatile", apiKey: groqKey });
      models.push({ provider: "groq", model: "llama-3.1-8b-instant", apiKey: groqKey });
    }

    if (models.length === 0) {
      this.logger.warn("No LLM API keys found. Set OPENAI_API_KEY or GROQ_API_KEY.");
    }

    // ModelFallback creates LLM clients internally via ClientFactory
    const llm = new ModelFallback({ models, maxRetries: 1 });

    // Configure image generation
    const provider = (process.env.IMAGE_PROVIDER || "openai") as any;
    const imageTool = new NanoBananaImageTool({
      provider,
      mockMode: !openaiKey && !process.env.FAL_KEY && !process.env.GOOGLE_AI_API_KEY,
      openaiApiKey: openaiKey,
      openaiImageModel:
        process.env.OPENAI_IMAGE_MODEL || OPENAI_IMAGE_MODELS.GPT_IMAGE_1_5,
      openaiQuality: (process.env.OPENAI_IMAGE_QUALITY as any) || "medium",
      falApiKey: process.env.FAL_KEY,
      googleApiKey: process.env.GOOGLE_AI_API_KEY,
      togetherApiKey: process.env.TOGETHER_API_KEY,
    });

    // Configure video generation (Kling AI)
    const klingAccessKey = process.env.KLING_ACCESS_KEY;
    const klingSecretKey = process.env.KLING_SECRET_KEY;
    const videoTool = new KlingVideoTool({
      klingAccessKey,
      klingSecretKey,
      mockMode: !klingAccessKey || !klingSecretKey,
      duration: (parseInt(process.env.VIDEO_DURATION ?? "5") as 5 | 10) || 5,
      mode: (process.env.VIDEO_MODE as "std" | "pro") ?? "std",
    });

    // Create Gateway
    this.gateway = new Gateway({
      llm,
      imageTool,
      videoTool,
      autoApprove: false, // Web uses WS-based approval
    });

    // Register reply handler for "web" channel
    this.gateway.registerReplyHandler("web", async (msg: OutgoingMessage) => {
      this.emit("agent_reply", msg);
    });

    // Register approval callback — sends approval request via events
    this.gateway.setApprovalCallback(async (call: ToolCall, reason: string) => {
      return new Promise<boolean>((resolveApproval) => {
        const approvalId = call.id;
        this.pendingApprovals.set(approvalId, {
          resolve: resolveApproval,
          call,
          reason,
        });
        this.emit("approval_request", { approvalId, call, reason });
      });
    });

    // Forward agent events
    this.gateway.on("*", (event: SystemEvent) => {
      if (event.type === "agent_step") {
        this.emit("agent_step", event.payload);
      }
      if (event.type === "tool_executed") {
        this.emit("tool_executed", event.payload);
      }
      if (event.type === "video_progress") {
        this.emit("video_progress", event.payload);
      }
    });

    this.logger.log("Agent Gateway initialized successfully");
    this.logger.log(
      `LLM providers: ${models.map((m) => `${m.provider}/${m.model}`).join(", ")}`,
    );
    this.logger.log(`Image provider: ${provider}`);
    this.logger.log(`Video provider: ${klingAccessKey ? "Kling AI" : "mock mode"}`);

  }

  /**
   * Send a message to the agent system on behalf of a user.
   */
  async sendMessage(userId: string, text: string, generationMode?: string): Promise<AgentRunResult> {
    const message: NormalizedMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      text,
      sender: userId,
      channel: "web",
      sessionId: "",
      metadata: generationMode ? { generationMode } : {},
      timestamp: Date.now(),
    };

    return this.gateway.handleMessage(message);
  }

  /**
   * Resolve a pending approval request.
   */
  resolveApproval(approvalId: string, approved: boolean): boolean {
    const pending = this.pendingApprovals.get(approvalId);
    if (pending) {
      pending.resolve(approved);
      this.pendingApprovals.delete(approvalId);
      return true;
    }
    return false;
  }

  /**
   * Set the user's active reference photo in the core PhotoStore.
   */
  setUserPhoto(photoPath: string): void {
    try {
      this.gateway.photos.storeFromPath(photoPath);
      this.logger.log(`Reference photo set: ${photoPath}`);
    } catch (err) {
      this.logger.error(`Failed to set photo: ${err}`);
    }
  }

  /**
   * Get the core Gateway for direct access.
   */
  getGateway(): Gateway {
    return this.gateway;
  }
}
