import type {
  ToolDefinition,
  ToolCall,
  ToolResult,
  LLMMessage,
  LLMResponse,
} from "../types.js";
import type { Tool } from "./ToolTypes.js";

/**
 * BrandResearchTool — LLM-powered brand and product research.
 *
 * Uses the LLM's built-in knowledge to produce a concise brand/product brief.
 * No external API needed — leverages the model's training data.
 *
 * Output includes: brand positioning, target audience, visual identity,
 * product features, campaign themes.
 */

export class BrandResearchTool implements Tool {
  readonly definition: ToolDefinition = {
    name: "brand_research",
    description:
      "Research a brand and product using LLM knowledge. " +
      "Returns key facts about the brand, product positioning, target audience, " +
      "visual identity, color palette, and recent campaigns. " +
      "Used to inform creative direction for Instagram content generation.",
    parameters: {
      brand_name: {
        type: "string",
        description: "The brand name to research",
        required: true,
      },
      product_name: {
        type: "string",
        description: "The product to research",
        required: true,
      },
      focus_areas: {
        type: "string",
        description:
          "Comma-separated areas to focus on (e.g., visual identity, target audience, brand values, color palette, recent campaigns)",
        required: false,
      },
    },
    requiresApproval: false,
  };

  private callLLM: (messages: LLMMessage[], tools: ToolDefinition[]) => Promise<LLMResponse>;

  constructor(callLLM: (messages: LLMMessage[], tools: ToolDefinition[]) => Promise<LLMResponse>) {
    this.callLLM = callLLM;
  }

  async execute(call: ToolCall): Promise<ToolResult> {
    const brandName = call.args.brand_name as string;
    const productName = call.args.product_name as string;
    const focusAreas =
      (call.args.focus_areas as string) ??
      "visual identity, target audience, brand values, color palette, recent campaigns, product features";

    if (!brandName || !productName) {
      return {
        callId: call.id,
        toolName: "brand_research",
        output: "",
        success: false,
        error: "Both brand_name and product_name are required.",
      };
    }

    const systemPrompt = [
      "You are a brand research analyst specializing in Instagram influencer marketing.",
      "Provide concise, factual research about brands and products.",
      "",
      "Focus on information useful for creating Instagram influencer content:",
      "- Brand positioning and core values",
      "- Target audience demographics and psychographics",
      "- Visual identity (official colors, aesthetic, typography style)",
      "- Product key features and unique selling points",
      "- Recent campaign themes, hashtags, or notable marketing",
      "- Brand tone of voice (aspirational, playful, luxury, etc.)",
      "- Competitor landscape (brief)",
      "",
      "Output a concise research brief (200-400 words). Be factual. No speculation.",
      "Format with clear sections using markdown headers.",
    ].join("\n");

    const userMessage = `Research: ${brandName} — ${productName}\nFocus areas: ${focusAreas}`;

    try {
      const response = await this.callLLM(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        [], // no tools — just thinking
      );

      return {
        callId: call.id,
        toolName: "brand_research",
        output: response.content ?? "No research results.",
        success: true,
      };
    } catch (err) {
      return {
        callId: call.id,
        toolName: "brand_research",
        output: "",
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
