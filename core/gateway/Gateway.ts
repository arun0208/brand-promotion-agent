import { EventEmitter } from "node:events";
import type {
  NormalizedMessage,
  OutgoingMessage,
  ToolCall,
  ToolResult,
  AgentRunResult,
  SystemEvent,
  LLMMessage,
  ToolDefinition,
  ContentRequest,
} from "../types.js";
import { SessionManager } from "../sessions/SessionManager.js";
import { LaneExecutor } from "../lanes/LaneExecutor.js";
import { ToolRegistry } from "../tools/ToolRegistry.js";
import { ToolPolicy } from "../policies/ToolPolicy.js";
import { SafetyPolicy } from "../policies/SafetyPolicy.js";
import { BrandSafetyPolicy } from "../policies/BrandSafetyPolicy.js";
import { MessageRouter } from "./MessageRouter.js";
import { ToolController, type ApprovalCallback } from "./ToolController.js";
import { OrchestratorAgent } from "../agents/OrchestratorAgent.js";
import { CreativePlannerAgent } from "../agents/CreativePlannerAgent.js";
import { ImageGenAgent } from "../agents/ImageGenAgent.js";
import { VideoGenAgent } from "../agents/VideoGenAgent.js";
import { LongTermMemory } from "../memory/LongTermMemory.js";
import { PersonalBrandStore } from "../memory/PersonalBrandStore.js";
import { PhotoStore } from "../memory/PhotoStore.js";
import type { NanoBananaImageTool } from "../tools/NanoBananaImageTool.js";
import type { KlingVideoTool } from "../tools/KlingVideoTool.js";
import { BrandResearchTool } from "../tools/BrandResearchTool.js";
import { PromptBuilder } from "../../runtime/prompts/PromptBuilder.js";
import type { ModelFallback } from "../../runtime/llm/ModelFallback.js";

/**
 * Gateway — the heart of the system. Air Traffic Control.
 *
 * Everything passes through here:
 * - Incoming messages → routing → agents → tools → response
 * - Policy enforcement
 * - Agent coordination (Orchestrator → Planner → ImageGen)
 * - Memory management
 * - Logging / observability
 */

export interface GatewayConfig {
  llm: ModelFallback;
  imageTool: NanoBananaImageTool;
  videoTool?: KlingVideoTool;
  personalBrandConfigPath?: string;
  approvalCallback?: ApprovalCallback;
  autoApprove?: boolean;
}

export class Gateway extends EventEmitter {
  private sessionManager: SessionManager;
  private laneExecutor: LaneExecutor;
  private toolRegistry: ToolRegistry;
  private toolController: ToolController;
  private messageRouter: MessageRouter;
  private safetyPolicy: SafetyPolicy;
  private brandSafetyPolicy: BrandSafetyPolicy;
  private promptBuilder: PromptBuilder;
  private llm: ModelFallback;
  private longTermMemory: LongTermMemory;
  private brandStore: PersonalBrandStore;
  private photoStore: PhotoStore;
  private creativePlanner: CreativePlannerAgent;
  private imageGenAgent: ImageGenAgent;
  private videoGenAgent?: VideoGenAgent;
  private brandResearchTool: BrandResearchTool;
  private autoApprove: boolean;
  private approvalCallback?: (call: ToolCall, reason: string) => Promise<boolean>;

  // Channel reply handlers
  private replyHandlers: Map<string, (msg: OutgoingMessage) => Promise<void>> = new Map();

  constructor(config: GatewayConfig) {
    super();

    // Core infrastructure
    this.longTermMemory = new LongTermMemory();
    this.brandStore = new PersonalBrandStore(this.longTermMemory, config.personalBrandConfigPath);
    this.photoStore = new PhotoStore(this.longTermMemory);
    this.sessionManager = new SessionManager(this.longTermMemory);
    this.laneExecutor = new LaneExecutor();
    this.toolRegistry = new ToolRegistry();
    this.safetyPolicy = new SafetyPolicy();
    this.brandSafetyPolicy = new BrandSafetyPolicy();
    this.promptBuilder = new PromptBuilder();
    this.llm = config.llm;
    this.autoApprove = config.autoApprove ?? false;

    // Tool system
    const toolPolicy = new ToolPolicy();
    this.toolController = new ToolController(
      this.toolRegistry,
      toolPolicy,
      config.approvalCallback,
    );

    // Register tools
    this.toolRegistry.register(config.imageTool);

    // Brand research tool (LLM-powered, auto-approved)
    this.brandResearchTool = new BrandResearchTool(
      async (messages, tools) => this.llm.chat(messages, tools),
    );
    this.toolRegistry.register(this.brandResearchTool);

    // Message routing
    this.messageRouter = new MessageRouter(this.sessionManager);

    // Sub-agents
    this.creativePlanner = new CreativePlannerAgent({
      callLLM: async (messages, tools) => this.llm.chat(messages, tools),
      brandStore: this.brandStore,
      longTermMemory: this.longTermMemory,
    });

    this.imageGenAgent = new ImageGenAgent(config.imageTool);

    // Video generation agent (optional — only if videoTool is provided)
    if (config.videoTool) {
      this.videoGenAgent = new VideoGenAgent(config.videoTool);

      // Forward video progress events
      config.videoTool.on("video_progress", (data: { taskId: string; percent: number; status: string }) => {
        this.emitEvent({ type: "video_progress", payload: data });
      });
    }
  }

  /**
   * Register a reply handler for a channel.
   */
  registerReplyHandler(channel: string, handler: (msg: OutgoingMessage) => Promise<void>): void {
    this.replyHandlers.set(channel, handler);
  }

  /**
   * Set the tool approval callback.
   */
  setApprovalCallback(cb: ApprovalCallback): void {
    this.approvalCallback = cb;
    this.toolController.setApprovalCallback(cb);
  }

  /**
   * Main entry point: process an incoming message.
   *
   * 1. Safety check
   * 2. Parse content request (if structured) or pass as free-form
   * 3. Route to session
   * 4. Submit to lane (serialized)
   * 5. Inside lane: run orchestrator agent
   * 6. Send response
   */
  async handleMessage(message: NormalizedMessage): Promise<AgentRunResult> {
    this.emitEvent({ type: "message_received", payload: message });

    // 1. Safety check
    const safetyResult = this.safetyPolicy.evaluateIncoming(message);
    if (safetyResult.decision === "deny") {
      this.emitEvent({
        type: "error",
        payload: { message: safetyResult.reason, context: "safety" },
      });
      throw new Error(`Safety policy denied: ${safetyResult.reason}`);
    }

    // 2. Route to session
    const { sessionId } = this.messageRouter.route(message);
    this.emitEvent({
      type: "message_routed",
      payload: { sessionId, messageId: message.id },
    });

    // 3. Submit to lane (serialized per session)
    const result = await this.laneExecutor.submit(
      sessionId,
      message.id,
      async () => this.processInLane(sessionId, message),
    );

    return result;
  }

  /**
   * Process a message inside its session's lane.
   */
  private async processInLane(
    sessionId: string,
    message: NormalizedMessage,
  ): Promise<AgentRunResult> {
    const session = this.sessionManager.get(sessionId);
    if (!session) {
      throw new Error(`Session ${sessionId} not found`);
    }

    // Add user message to short-term memory
    session.shortTermMemory.append({
      role: "user",
      content: message.text,
    });

    // Try to parse as a structured content request
    const contentRequest = this.parseContentRequest(message);

    let result: AgentRunResult;

    // Inject active reference photo into request (if available)
    const activePhoto = this.photoStore.getActivePhoto();
    const photoRef = activePhoto
      ? { photoId: activePhoto.id, storedPath: activePhoto.storedPath, mimeType: activePhoto.mimeType }
      : undefined;

    // Extract generation mode from message metadata
    const generationMode = (message.metadata.generationMode as ContentRequest["generationMode"]) ?? undefined;

    if (contentRequest) {
      // Attach reference photo
      if (photoRef) {
        contentRequest.referencePhoto = photoRef;
      }
      // Attach generation mode
      if (generationMode) {
        contentRequest.generationMode = generationMode;
      }

      // Brand safety check
      const brandSafetyResult = this.brandSafetyPolicy.evaluate(contentRequest);
      if (brandSafetyResult.decision === "deny") {
        result = {
          sessionId,
          finalAnswer: `Content request denied: ${brandSafetyResult.reason}`,
          steps: [],
          totalSteps: 0,
          truncated: false,
        };
      } else {
        // Run the orchestrator agent with the content request
        result = await this.runOrchestrator(sessionId, contentRequest);
      }
    } else {
      // Free-form message — run the orchestrator with a generic request
      result = await this.runOrchestratorFreeForm(sessionId, message.text, photoRef, generationMode);
    }

    // Store assistant response in short-term memory
    session.shortTermMemory.append({
      role: "assistant",
      content: result.finalAnswer,
    });

    // Send response
    const outgoing: OutgoingMessage = {
      sessionId,
      channel: message.channel,
      text: result.finalAnswer,
      metadata: {},
    };

    const replyHandler = this.replyHandlers.get(message.channel);
    if (replyHandler) {
      await replyHandler(outgoing);
    }

    this.emitEvent({ type: "response_sent", payload: outgoing });

    return result;
  }

  /**
   * Run the orchestrator agent with a structured content request.
   */
  private async runOrchestrator(
    sessionId: string,
    request: ContentRequest,
  ): Promise<AgentRunResult> {
    // Get conversation history from session for feedback/iteration continuity
    const session = this.sessionManager.get(sessionId);
    const conversationHistory = session
      ? session.shortTermMemory.toLLMMessages()
      : [];

    const orchestrator = new OrchestratorAgent({
      callLLM: async (messages, tools) => this.llm.chat(messages, tools),
      executeTool: async (call) => this.handleToolCall(call, sessionId),
      brandStore: this.brandStore,
      onStep: (step) => this.emitEvent({ type: "agent_step", payload: step }),
      conversationHistory,
    });

    return orchestrator.run(sessionId, request);
  }

  /**
   * Run the orchestrator with a free-form text request.
   * Wraps the text into a ContentRequest if possible.
   */
  private async runOrchestratorFreeForm(
    sessionId: string,
    text: string,
    photoRef?: { photoId: string; storedPath: string; mimeType: string },
    generationMode?: ContentRequest["generationMode"],
  ): Promise<AgentRunResult> {
    // Create a minimal content request from free-form text
    const request: ContentRequest = {
      id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      brandName: "Unknown",
      productName: "Unknown",
      productDetails: text,
      highlights: [],
      referencePhoto: photoRef,
      generationMode,
      timestamp: Date.now(),
    };

    return this.runOrchestrator(sessionId, request);
  }

  /**
   * Handle tool calls from the orchestrator.
   * Routes to the correct sub-agent or tool.
   *
   * IMPORTANT: nano_banana_generate routes through ImageGenAgent (which extracts
   * main_prompt from the planner's structured JSON) — NOT directly through
   * the ToolRegistry. Approval is handled here at the Gateway level.
   */
  private async handleToolCall(call: ToolCall, sessionId: string): Promise<ToolResult> {
    this.emitEvent({ type: "tool_requested", payload: call });

    let result: ToolResult;

    switch (call.toolName) {
      case "brand_research":
        // Route to the Brand Research Tool (auto-approved, LLM-only)
        result = await this.brandResearchTool.execute(call);
        break;

      case "creative_planner":
        // Route to the Creative Planner Agent (no approval needed)
        result = await this.creativePlanner.plan(call);
        break;

      case "nano_banana_generate":
        // Handle approval at the Gateway level, then route to ImageGenAgent
        if (!this.autoApprove) {
          if (!this.approvalCallback) {
            result = {
              callId: call.id,
              toolName: call.toolName,
              output: "",
              success: false,
              error: "Image generation requires approval but no approval handler is configured",
            };
            break;
          }

          const approved = await this.approvalCallback(
            call,
            "Image generation requires your approval before calling the API",
          );

          if (!approved) {
            result = {
              callId: call.id,
              toolName: call.toolName,
              output: "",
              success: false,
              error: "User denied image generation",
            };
            break;
          }
        }

        // Route to ImageGenAgent — it extracts main_prompt from planner JSON,
        // then calls NanoBananaImageTool.execute() with the clean prompt
        result = await this.imageGenAgent.generate(call);
        break;

      case "kling_video_generate":
        // Handle approval at the Gateway level, then route to VideoGenAgent
        if (!this.videoGenAgent) {
          result = {
            callId: call.id,
            toolName: call.toolName,
            output: "",
            success: false,
            error: "Video generation is not configured. Set KLING_ACCESS_KEY and KLING_SECRET_KEY.",
          };
          break;
        }

        if (!this.autoApprove) {
          if (!this.approvalCallback) {
            result = {
              callId: call.id,
              toolName: call.toolName,
              output: "",
              success: false,
              error: "Video generation requires approval but no approval handler is configured",
            };
            break;
          }

          const videoApproved = await this.approvalCallback(
            call,
            "Video generation requires your approval before calling the Kling API (takes 3-6 min)",
          );

          if (!videoApproved) {
            result = {
              callId: call.id,
              toolName: call.toolName,
              output: "",
              success: false,
              error: "User denied video generation",
            };
            break;
          }
        }

        result = await this.videoGenAgent.generate(call);
        break;

      default:
        // Any other tools go through ToolController (policy + registry)
        result = await this.toolController.execute(call);
    }

    this.emitEvent({ type: "tool_executed", payload: result });
    return result;
  }

  /**
   * Try to parse a message as a structured content request.
   * Supports JSON input or slash-command format.
   */
  private parseContentRequest(message: NormalizedMessage): ContentRequest | null {
    const text = message.text.trim();

    // Try JSON parse
    try {
      const parsed = JSON.parse(text);
      if (parsed.brandName || parsed.brand_name || parsed.brand) {
        return {
          id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          brandName: parsed.brandName ?? parsed.brand_name ?? parsed.brand ?? "",
          productName: parsed.productName ?? parsed.product_name ?? parsed.product ?? "",
          productDetails: parsed.productDetails ?? parsed.product_details ?? parsed.details ?? "",
          highlights: parsed.highlights ?? [],
          campaignGoal: parsed.campaignGoal ?? parsed.campaign_goal ?? parsed.campaign,
          contentType: parsed.contentType ?? parsed.content_type,
          tone: parsed.tone,
          additionalNotes: parsed.additionalNotes ?? parsed.notes,
          timestamp: Date.now(),
        };
      }
    } catch {
      // Not JSON — try other formats
    }

    // Try /generate command format
    if (text.startsWith("/generate")) {
      return this.parseGenerateCommand(text);
    }

    // Not a structured request
    return null;
  }

  /**
   * Parse /generate command.
   * Format: /generate --brand "Nike" --product "Air Zoom" --highlights "comfort, speed" --goal "marathon launch"
   */
  private parseGenerateCommand(text: string): ContentRequest | null {
    const args = text.replace("/generate", "").trim();
    if (!args) return null;

    const brandMatch = args.match(/--brand\s+"([^"]+)"/);
    const productMatch = args.match(/--product\s+"([^"]+)"/);
    const detailsMatch = args.match(/--details\s+"([^"]+)"/);
    const highlightsMatch = args.match(/--highlights\s+"([^"]+)"/);
    const goalMatch = args.match(/--goal\s+"([^"]+)"/);
    const toneMatch = args.match(/--tone\s+"([^"]+)"/);
    const typeMatch = args.match(/--type\s+"([^"]+)"/);

    if (!brandMatch || !productMatch) return null;

    return {
      id: `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      brandName: brandMatch[1],
      productName: productMatch[1],
      productDetails: detailsMatch?.[1] ?? "",
      highlights: highlightsMatch?.[1].split(",").map((h) => h.trim()) ?? [],
      campaignGoal: goalMatch?.[1],
      tone: toneMatch?.[1],
      contentType: typeMatch?.[1] as ContentRequest["contentType"],
      timestamp: Date.now(),
    };
  }

  // ── Public accessors ──────────────────────────────────────────────

  get sessions(): SessionManager {
    return this.sessionManager;
  }

  get lanes(): LaneExecutor {
    return this.laneExecutor;
  }

  get tools(): ToolRegistry {
    return this.toolRegistry;
  }

  get brand(): PersonalBrandStore {
    return this.brandStore;
  }

  get memory(): LongTermMemory {
    return this.longTermMemory;
  }

  get photos(): PhotoStore {
    return this.photoStore;
  }

  private emitEvent(event: SystemEvent): void {
    this.emit(event.type, event.payload);
    this.emit("*", event); // wildcard for logging
  }
}
