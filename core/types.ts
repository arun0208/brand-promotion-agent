/**
 * Shared types for the Personal Brand Agent Orchestrator.
 * Extends OpenClaw's type system with Instagram content generation types.
 */

// ── Normalized message shape (all adapters produce this) ──────────────
export interface NormalizedMessage {
  id: string;
  text: string;
  sender: string;
  channel: ChannelType;
  sessionId: string;
  metadata: Record<string, unknown>;
  timestamp: number;
}

export type ChannelType = "cli" | "slack" | "telegram" | "whatsapp" | "web";

// ── Outgoing response ─────────────────────────────────────────────────
export interface OutgoingMessage {
  sessionId: string;
  channel: ChannelType;
  text: string;
  metadata: Record<string, unknown>;
}

// ── Tool definitions ──────────────────────────────────────────────────
export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
  requiresApproval: boolean;
}

export interface ToolParameter {
  type: "string" | "number" | "boolean" | "object";
  description: string;
  required: boolean;
}

export interface ToolCall {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  sessionId: string;
}

export interface ToolResult {
  callId: string;
  toolName: string;
  output: string;
  success: boolean;
  error?: string;
}

// ── LLM types ─────────────────────────────────────────────────────────
export interface LLMMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string;
  toolCalls?: LLMToolCall[];
  toolCallId?: string;
}

export interface LLMToolCall {
  id: string;
  name: string;
  arguments: string; // JSON string
}

export interface LLMResponse {
  content: string | null;
  toolCalls: LLMToolCall[];
  finishReason: "stop" | "tool_calls" | "length" | "error";
  usage?: { promptTokens: number; completionTokens: number };
}

export type LLMProvider = "openai" | "groq";

export interface LLMClientOptions {
  provider: LLMProvider;
  model: string;
  apiKey: string;
  baseUrl?: string;
  maxTokens?: number;
  temperature?: number;
}

// ── Session types ─────────────────────────────────────────────────────
export interface SessionConfig {
  id: string;
  channel: ChannelType;
  agentPersona?: string;
  responseMode: "always" | "mention-only";
  createdAt: number;
}

// ── Memory types ──────────────────────────────────────────────────────
export interface MemoryEntry {
  id: string;
  sessionId: string;
  role: "user" | "assistant" | "tool" | "system";
  content: string;
  timestamp: number;
  metadata?: Record<string, unknown>;
}

export interface LongTermFact {
  id: string;
  content: string;
  tags: string[];
  source: string;
  createdAt: number;
}

export interface MemoryProposalData {
  type: "store" | "update" | "delete";
  content: string;
  tags: string[];
  reason: string;
}

// ── Policy types ──────────────────────────────────────────────────────
export type ApprovalDecision = "allow" | "deny" | "ask";

export interface PolicyResult {
  decision: ApprovalDecision;
  reason: string;
}

// ── Agent types ───────────────────────────────────────────────────────
export interface AgentStep {
  type: "llm_call" | "tool_call" | "tool_result" | "final_answer";
  content: string;
  toolCall?: ToolCall;
  toolResult?: ToolResult;
  timestamp: number;
}

export interface AgentRunResult {
  sessionId: string;
  finalAnswer: string;
  steps: AgentStep[];
  totalSteps: number;
  truncated: boolean;
}

// ── Event system ──────────────────────────────────────────────────────
export type SystemEvent =
  | { type: "message_received"; payload: NormalizedMessage }
  | { type: "message_routed"; payload: { sessionId: string; messageId: string } }
  | { type: "tool_requested"; payload: ToolCall }
  | { type: "tool_approved"; payload: ToolCall }
  | { type: "tool_denied"; payload: { callId: string; reason: string } }
  | { type: "tool_executed"; payload: ToolResult }
  | { type: "agent_step"; payload: AgentStep }
  | { type: "response_sent"; payload: OutgoingMessage }
  | { type: "content_approved"; payload: { requestId: string; asset: GeneratedAsset } }
  | { type: "content_rejected"; payload: { requestId: string; reason: string } }
  | { type: "video_progress"; payload: { taskId: string; percent: number; status: string } }
  | { type: "error"; payload: { message: string; context?: string } };

// ── Instagram Content Generation Types ────────────────────────────────

export type ContentType = "photo" | "reel" | "carousel";
export type GenerationMode = "image" | "video";
export type ApprovalStatus = "pending" | "approved" | "rejected" | "auto-approved";

export interface VideoGenerationConfig {
  duration: 5 | 10;
  aspectRatio: string;
  mode: "std" | "pro";
}

export interface PhotoReference {
  photoId: string;
  storedPath: string;
  mimeType: string;
}

export interface ContentRequest {
  id: string;
  brandName: string;
  productName: string;
  productDetails: string;
  highlights: string[];
  campaignGoal?: string;
  contentType?: ContentType;
  tone?: string;
  additionalNotes?: string;
  referencePhoto?: PhotoReference;
  brandResearch?: string;
  generationMode?: GenerationMode;
  timestamp: number;
}

export interface ImagePrompt {
  id: string;
  requestId: string;
  mainPrompt: string;
  negativePrompt: string;
  subject: {
    faceDescription: string;
    pose: string;
    emotion: string;
    clothing: string;
  };
  environment: {
    setting: string;
    lighting: string;
    background: string;
    props: string[];
  };
  camera: {
    angle: string;
    shotType: string;
    lens: string;
  };
  brandPlacement: {
    productPosition: string;
    logoVisibility: string;
    brandColors: string[];
  };
  style: {
    aesthetic: string;
    colorGrading: string;
    instagramRealism: boolean;
  };
  metadata: Record<string, unknown>;
}

export interface GeneratedAsset {
  id: string;
  requestId: string;
  promptId: string;
  imageUrl: string;
  localPath?: string;
  width: number;
  height: number;
  format: string;
  approvalStatus: ApprovalStatus;
  metadata: Record<string, unknown>;
  generatedAt: number;
}

export interface PersonalBrandProfile {
  identity: {
    faceDescription: string;
    bodyType: string;
    skinTone: string;
    hair: string;
  };
  style: {
    preferredAngles: string[];
    clothingStyle: string;
    colorPalette: string[];
    aesthetic: string;
  };
  constraints: {
    neverShow: string[];
    alwaysInclude: string[];
  };
  history: {
    successfulPosts: PostHistoryEntry[];
  };
}

export interface PostHistoryEntry {
  id: string;
  brand: string;
  prompt: string;
  approved: boolean;
  feedback?: string;
  date: string;
}

// ── Persistence hooks ────────────────────────────────────────────────
export interface STMPersistenceHooks {
  onAppend: (entry: MemoryEntry) => void;
}

export interface LTMPersistenceHooks {
  onStore: (fact: LongTermFact) => void;
  onDelete: (id: string) => void;
  search?: (query: string, limit: number) => LongTermFact[];
}
