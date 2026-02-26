import type {
  LLMMessage,
  LLMResponse,
  ToolCall,
  ToolResult,
  ToolDefinition,
  AgentStep,
} from "../types.js";
import type { PersonalBrandStore } from "../memory/PersonalBrandStore.js";
import type { LongTermMemory } from "../memory/LongTermMemory.js";

/**
 * CreativePlannerAgent — the Prompt Engineer.
 *
 * Understands brand + product + personal brand.
 * Outputs a detailed, production-grade image generation prompt.
 * Never calls APIs. Never generates images.
 *
 * This agent is invoked as a "tool" by the OrchestratorAgent.
 * It uses the LLM to reason about optimal visual composition.
 */

export interface CreativePlannerDeps {
  callLLM: (messages: LLMMessage[], tools: ToolDefinition[]) => Promise<LLMResponse>;
  brandStore: PersonalBrandStore;
  longTermMemory: LongTermMemory;
}

export class CreativePlannerAgent {
  private deps: CreativePlannerDeps;

  constructor(deps: CreativePlannerDeps) {
    this.deps = deps;
  }

  /**
   * Generate a detailed image prompt from a content request.
   * Called by the ToolController when the orchestrator invokes "creative_planner".
   */
  async plan(call: ToolCall): Promise<ToolResult> {
    const brandName = call.args.brand_name as string;
    const productName = call.args.product_name as string;
    const productDetails = call.args.product_details as string;
    const highlights = call.args.highlights as string;
    const campaignGoal = (call.args.campaign_goal as string) ?? "";
    const tone = (call.args.tone as string) ?? "aspirational, authentic";
    const contentType = (call.args.content_type as string) ?? "photo";
    const hasReferencePhoto = (call.args.has_reference_photo as string) === "true";
    const generationMode = (call.args.generation_mode as string) ?? "image";
    const isVideoMode = generationMode === "video";

    const brandProfile = this.deps.brandStore.getProfileSummary();

    // Search LTM for relevant past successes with this brand
    const pastExperience = this.deps.longTermMemory.searchByTags(
      ["history", brandName.toLowerCase()],
      5,
    );
    const pastContext = pastExperience.length > 0
      ? "\n\n## Past Experience with This Brand\n" +
        pastExperience.map((f) => `- ${f.content}`).join("\n")
      : "";

    const mediaType = isVideoMode ? "video" : "image";

    // Build JSON schema based on mode
    const videoFields = isVideoMode
      ? [
          '  "motion_description": "How elements in the scene should move — subject actions, environmental motion, dynamic elements",',
          '  "camera_movement": "Camera movement style: static, slow pan left/right, zoom in/out, tracking shot, orbit, etc.",',
          '  "video_duration": 5,',
        ]
      : [];

    const systemPrompt = [
      `You are an expert Instagram content prompt engineer.`,
      `Your job is to create a single, production-grade ${mediaType} generation prompt.`,
      "",
      "You must output a JSON object with this exact structure:",
      "```json",
      "{",
      `  "main_prompt": "A detailed, comma-separated ${mediaType} prompt for AI ${mediaType} generation. Include subject description, environment, lighting, camera, composition, style, AND text/branding overlay instructions.${isVideoMode ? " Include motion and action descriptions." : ""}",`,
      '  "negative_prompt": "What to avoid. E.g., blurry, distorted faces, watermarks, unrealistic skin, bad anatomy.",',
      ...videoFields,
      '  "subject": {',
      '    "face_description": "Exact face description from the personal brand profile",',
      '    "pose": "Specific pose description",',
      '    "emotion": "Facial expression and emotion",',
      '    "clothing": "What the subject is wearing"',
      "  },",
      '  "environment": {',
      '    "setting": "Where the scene takes place",',
      '    "lighting": "Lighting setup (natural, studio, golden hour, etc.)",',
      '    "background": "Background description",',
      '    "props": ["list", "of", "props"]',
      "  },",
      '  "camera": {',
      '    "angle": "Camera angle (eye level, low angle, etc.)",',
      '    "shot_type": "Shot type (medium, close-up, full body, etc.)",',
      '    "lens": "Lens description (85mm portrait, 35mm wide, etc.)"',
      "  },",
      '  "brand_placement": {',
      '    "product_position": "Where the product is in the frame",',
      '    "logo_visibility": "How the brand logo appears",',
      '    "brand_colors": ["colors", "from", "brand"]',
      "  },",
      '  "text_overlay": {',
      '    "brand_logo": "Description of the brand logo and where it should be placed",',
      '    "product_name_text": "The product name text that should appear and its placement",',
      '    "tagline": "A short promotional tagline or call-to-action text if appropriate",',
      '    "text_style": "Font style, color, and treatment"',
      "  },",
      '  "style": {',
      '    "aesthetic": "Visual aesthetic",',
      '    "color_grading": "Color grading description",',
      '    "instagram_realism": true',
      "  }",
      "}",
      "```",
      "",
      "CRITICAL RULES:",
      `- The main_prompt must be a single detailed string suitable for AI ${mediaType} generation APIs`,
      hasReferencePhoto
        ? `- A REFERENCE PHOTO of the user is available. The ${mediaType} generator has the user's actual photo.`
        + `\n- Focus the main_prompt on SCENE, COMPOSITION, PRODUCT PLACEMENT, LIGHTING, and STYLE.`
        + `\n- Do NOT over-describe the user's face/body — the reference photo handles likeness.`
        + `\n- Instead, describe the user's pose, clothing, and interaction with the product.`
        + `\n- Start the main_prompt with: 'Using the person from the reference photo, ...'`
        : "- Always use the EXACT face description from the personal brand profile in the main_prompt",
      "- Product must be naturally integrated, not awkwardly placed",
      `- The ${mediaType} must look like a real Instagram influencer post, not an ad`,
      "- Output ONLY the JSON, no other text",
      ...(isVideoMode
        ? [
            "",
            "VIDEO-SPECIFIC RULES:",
            "- Describe MOTION clearly: how the subject moves, picks up the product, gestures, etc.",
            "- Include camera_movement: static, slow pan, zoom in, tracking shot, orbit, etc.",
            "- Think about the 5-10 second story arc: what happens from start to finish",
            "- Include dynamic elements: flowing hair, product unboxing, active lifestyle moments",
            "- The video should feel cinematic and Instagram-worthy",
          ]
        : []),
      "",
      "BRANDING & TEXT OVERLAY RULES (VERY IMPORTANT):",
      `- The ${mediaType} MUST include the brand's logo rendered somewhere visible and aesthetically appropriate`,
      `- The product name MUST appear as clean, readable text on the ${mediaType}`,
      "- Add a short promotional tagline or catchy text if it fits the brand",
      "- Text should be styled to complement the visuals",
      "- Place text/logo where it doesn't obscure the subject but is clearly visible",
      `- The overall feel should be a polished PROMOTIONAL ${isVideoMode ? "VIDEO" : "COVER IMAGE"} or Instagram ad`,
      `- Include these text/branding instructions DIRECTLY in the main_prompt so the ${mediaType} generator renders them`,
      "",
      brandProfile,
      pastContext,
    ].join("\n");

    const userMessage = [
      `Create ${isVideoMode ? "a video" : "an image"} prompt for a ${contentType} post:`,
      `- Brand: ${brandName}`,
      `- Product: ${productName}`,
      `- Details: ${productDetails}`,
      `- Highlights: ${highlights}`,
      campaignGoal ? `- Campaign goal: ${campaignGoal}` : "",
      `- Tone: ${tone}`,
      "",
      "Output the JSON prompt now.",
    ]
      .filter(Boolean)
      .join("\n");

    try {
      const response = await this.deps.callLLM(
        [
          { role: "system", content: systemPrompt },
          { role: "user", content: userMessage },
        ],
        [], // No tools — the planner only thinks
      );

      const output = response.content ?? "";

      // Try to extract JSON from the response
      let promptJson: string;
      const jsonMatch = output.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        // Validate it's parseable JSON
        try {
          JSON.parse(jsonMatch[0]);
          promptJson = jsonMatch[0];
        } catch {
          promptJson = output;
        }
      } else {
        promptJson = output;
      }

      return {
        callId: call.id,
        toolName: "creative_planner",
        output: promptJson,
        success: true,
      };
    } catch (err) {
      return {
        callId: call.id,
        toolName: "creative_planner",
        output: "",
        success: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
