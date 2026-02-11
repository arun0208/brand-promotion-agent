import type {
  LLMMessage,
  LLMResponse,
  ToolDefinition,
  ToolCall,
  ToolResult,
  AgentStep,
  AgentRunResult,
  ContentRequest,
  ImagePrompt,
  GeneratedAsset,
} from "../types.js";
import { AgentState } from "./AgentState.js";
import { createAgentResult } from "./AgentResult.js";
import type { PersonalBrandStore } from "../memory/PersonalBrandStore.js";

/**
 * OrchestratorAgent — the Creative Director.
 *
 * Does NOT generate images. Does NOT write prompts.
 * Only thinks, routes, and validates.
 *
 * Flow:
 * 1. Receive ContentRequest
 * 2. Decide content type (photo / reel / carousel)
 * 3. Call CreativePlannerAgent (via tool) to produce image prompt
 * 4. Present prompt for user approval (optional)
 * 5. Send approved prompt to ImageGenAgent (via tool)
 * 6. Return final assets
 */

export interface OrchestratorDeps {
  callLLM: (messages: LLMMessage[], tools: ToolDefinition[]) => Promise<LLMResponse>;
  executeTool: (call: ToolCall) => Promise<ToolResult>;
  brandStore: PersonalBrandStore;
  onStep?: (step: AgentStep) => void;
  /** Previous conversation history for feedback/iteration continuity */
  conversationHistory?: LLMMessage[];
}

export class OrchestratorAgent {
  private deps: OrchestratorDeps;

  constructor(deps: OrchestratorDeps) {
    this.deps = deps;
  }

  /**
   * The tools the orchestrator can call.
   * These are "virtual" tools — they route to other agents.
   */
  private getTools(): ToolDefinition[] {
    return [
      {
        name: "brand_research",
        description:
          "Research a brand and product to gather context about visual identity, " +
          "target audience, brand values, color palette, and recent campaigns. " +
          "Call this FIRST before creative_planner to inform the creative direction.",
        parameters: {
          brand_name: { type: "string", description: "The brand name to research", required: true },
          product_name: { type: "string", description: "The product to research", required: true },
          focus_areas: { type: "string", description: "Comma-separated areas to focus on (e.g., visual identity, target audience, brand values)", required: false },
        },
        requiresApproval: false,
      },
      {
        name: "creative_planner",
        description:
          "Call the Creative Planner Agent to analyze brand, product, and personal brand, " +
          "then produce a detailed, production-grade image generation prompt. " +
          "Input: JSON with brand_name, product_name, product_details, highlights, campaign_goal, tone, content_type, has_reference_photo. " +
          "Output: A structured image prompt ready for the image generation API.",
        parameters: {
          brand_name: { type: "string", description: "The brand name", required: true },
          product_name: { type: "string", description: "The product name", required: true },
          product_details: { type: "string", description: "Product details, description, and any brand research findings", required: true },
          highlights: { type: "string", description: "Key highlights, comma-separated", required: true },
          campaign_goal: { type: "string", description: "Campaign objective", required: false },
          tone: { type: "string", description: "Desired tone (e.g., energetic, aspirational)", required: false },
          content_type: { type: "string", description: "photo, reel, or carousel", required: false },
          has_reference_photo: { type: "string", description: "Set to 'true' if a reference photo of the user is available", required: false },
        },
        requiresApproval: false,
      },
      {
        name: "nano_banana_generate",
        description:
          "Call the Image Generation Agent to produce an image using Nano Banana API. " +
          "If a reference photo is available, ALWAYS include reference_photo_path and reference_photo_mime. " +
          "Output: Generated image path and metadata.",
        parameters: {
          prompt: { type: "string", description: "The detailed image generation prompt", required: true },
          negative_prompt: { type: "string", description: "What to avoid in the image", required: false },
          aspect_ratio: { type: "string", description: "Aspect ratio: '1:1' (feed square), '4:5' (feed portrait), '9:16' (stories/reels). Default: '1:1'", required: false },
          image_size: { type: "string", description: "Resolution: '1K' or '2K'. Default: '2K'", required: false },
          reference_photo_path: { type: "string", description: "Absolute path to the user's reference photo. REQUIRED when a reference photo is available.", required: false },
          reference_photo_mime: { type: "string", description: "MIME type of the reference photo (e.g., image/jpeg). Default: image/jpeg", required: false },
        },
        requiresApproval: true,
      },
    ];
  }

  /**
   * Build the orchestrator's system prompt.
   */
  private buildSystemPrompt(request: ContentRequest): LLMMessage[] {
    const brandProfile = this.deps.brandStore.getProfileSummary();

    // Build photo context section
    const photoContext = request.referencePhoto
      ? [
          "",
          "## Reference Photo",
          "A reference photo of the user is available for image generation.",
          `- Photo path: ${request.referencePhoto.storedPath}`,
          `- MIME type: ${request.referencePhoto.mimeType}`,
          "",
          "CRITICAL: When calling nano_banana_generate, you MUST include:",
          `  reference_photo_path: "${request.referencePhoto.storedPath}"`,
          `  reference_photo_mime: "${request.referencePhoto.mimeType}"`,
          "The image generator will use this photo to maintain the user's actual appearance.",
          "",
          "When calling creative_planner, set has_reference_photo to 'true'.",
        ].join("\n")
      : [
          "",
          "## Reference Photo",
          "No reference photo available. The image generator will create based on the text description in the brand profile.",
        ].join("\n");

    const systemMessage = [
      "You are the Creative Director for an Instagram personal brand content system.",
      "",
      "Your workflow (follow this EXACT order):",
      "1. FIRST: Call brand_research to learn about the brand and product",
      "2. THEN: Call creative_planner with the research findings to produce a detailed image prompt",
      "3. Review the planner's output for quality and brand alignment",
      "4. FINALLY: Call nano_banana_generate with the final prompt to create the image",
      "5. Present the result to the user AND ask for feedback",
      "6. If user wants changes, call creative_planner again with their feedback, then regenerate",
      "",
      "IMPORTANT RULES:",
      "- ALWAYS call brand_research FIRST before anything else.",
      "- You do NOT write image prompts yourself. Always use the creative_planner tool.",
      "- You do NOT generate images yourself. Always use the nano_banana_generate tool.",
      "- Include brand research findings in the product_details when calling creative_planner.",
      "- You are the decision-maker and quality gate.",
      "- If the planner's output seems off-brand, request a revision by calling it again with adjusted parameters.",
      "",
      "POST-GENERATION FEEDBACK LOOP:",
      "- After the image is generated successfully, ALWAYS present the result and ask the user:",
      '  "Here\'s your generated image! 📸 Saved at: [path]"',
      '  "Are you happy with this image? You can:"',
      '  "1. ✅ Approve — say \'looks good\', \'approved\', \'done\', etc."',
      '  "2. 🔄 Request changes — describe what you want different (e.g., \'make the lighting warmer\', \'change to outdoor setting\', \'add more brand colors\')"',
      "- If the user requests changes, incorporate their feedback and call creative_planner again with updated parameters,",
      "  then call nano_banana_generate again with the new prompt.",
      "- You can iterate as many times as the user wants until they approve.",
      "- When the user approves, present the final image path and a suggested Instagram caption.",
      "",
      brandProfile,
      photoContext,
    ].join("\n");

    const userMessage = [
      "New content request:",
      `- Brand: ${request.brandName}`,
      `- Product: ${request.productName}`,
      `- Details: ${request.productDetails}`,
      `- Highlights: ${request.highlights.join(", ")}`,
      request.campaignGoal ? `- Campaign goal: ${request.campaignGoal}` : "",
      request.tone ? `- Tone: ${request.tone}` : "",
      request.contentType ? `- Content type: ${request.contentType}` : "- Content type: decide the best option",
      request.additionalNotes ? `- Notes: ${request.additionalNotes}` : "",
      request.referencePhoto ? "- Reference photo: AVAILABLE (use it!)" : "- Reference photo: not available",
      "",
      "Please orchestrate the creation of Instagram content for this request.",
      "Remember: research the brand FIRST, then plan, then generate.",
    ]
      .filter(Boolean)
      .join("\n");

    return [
      { role: "system", content: systemMessage },
      { role: "user", content: userMessage },
    ];
  }

  /**
   * Run the orchestrator agent loop.
   */
  async run(sessionId: string, request: ContentRequest): Promise<AgentRunResult> {
    const state = new AgentState(sessionId);
    const messages = this.buildSystemPrompt(request);

    // Inject previous conversation history for feedback/iteration continuity
    // This allows the orchestrator to see prior generations and user feedback
    if (this.deps.conversationHistory && this.deps.conversationHistory.length > 0) {
      messages.push({
        role: "user",
        content: [
          "## Previous Conversation Context",
          "The user has been interacting with you previously in this session.",
          "Below is the conversation history. If the user is providing feedback on a previously generated image,",
          "incorporate their feedback and call creative_planner + nano_banana_generate again with the changes.",
          "",
          ...this.deps.conversationHistory.map(
            (m) => `[${m.role.toUpperCase()}]: ${m.content.slice(0, 500)}`,
          ),
        ].join("\n"),
      });
    }

    const tools = this.getTools();

    while (!state.isFinished && !state.isOverLimit) {
      const response = await this.deps.callLLM(messages, tools);

      const llmStep: AgentStep = {
        type: "llm_call",
        content: response.content ?? "",
        timestamp: Date.now(),
      };
      state.addStep(llmStep);
      this.deps.onStep?.(llmStep);

      if (response.toolCalls.length === 0) {
        state.finish();
        return createAgentResult(
          sessionId,
          response.content ?? "(no response)",
          state.currentSteps,
          false,
        );
      }

      for (const tc of response.toolCalls) {
        if (state.isOverLimit) break;

        let parsedArgs: Record<string, unknown>;
        try {
          parsedArgs = JSON.parse(tc.arguments);
        } catch {
          parsedArgs = {};
        }

        const toolCall: ToolCall = {
          id: tc.id,
          toolName: tc.name,
          args: parsedArgs,
          sessionId,
        };

        const toolCallStep: AgentStep = {
          type: "tool_call",
          content: `Orchestrator calling: ${tc.name}`,
          toolCall,
          timestamp: Date.now(),
        };
        state.addStep(toolCallStep);
        this.deps.onStep?.(toolCallStep);

        // Execute via gateway (which routes to the correct agent/tool)
        const result = await this.deps.executeTool(toolCall);

        const toolResultStep: AgentStep = {
          type: "tool_result",
          content: result.output,
          toolResult: result,
          timestamp: Date.now(),
        };
        state.addStep(toolResultStep);
        this.deps.onStep?.(toolResultStep);

        messages.push({
          role: "assistant",
          content: response.content ?? "",
          toolCalls: [tc],
        });

        messages.push({
          role: "tool",
          content: result.success
            ? result.output
            : `TOOL_FAILED: The tool "${tc.name ?? toolCall.toolName}" returned an error and did NOT succeed. No image was generated. Do NOT tell the user the image was generated.\nError: ${result.error}${result.output ? `\nOutput: ${result.output}` : ""}`,
          toolCallId: tc.id,
        });
      }
    }

    return createAgentResult(
      sessionId,
      "Orchestrator reached step limit. Partial results may be available.",
      state.currentSteps,
      true,
    );
  }
}
