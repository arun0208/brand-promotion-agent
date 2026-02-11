import type { ToolCall, ToolResult } from "../types.js";
import type { NanoBananaImageTool } from "../tools/NanoBananaImageTool.js";

/**
 * ImageGenAgent — the Executor.
 *
 * Receives a finalized prompt. Calls Nano Banana API. Returns assets.
 * No creativity, no thinking — pure execution.
 *
 * This is a thin wrapper around NanoBananaImageTool that provides
 * the agent interface. It extracts the main_prompt from the planner's
 * structured output and passes it to the tool.
 */
export class ImageGenAgent {
  private imageTool: NanoBananaImageTool;

  constructor(imageTool: NanoBananaImageTool) {
    this.imageTool = imageTool;
  }

  /**
   * Generate an image from a prompt.
   * The call.args should contain the prompt (either raw string or structured JSON).
   */
  async generate(call: ToolCall): Promise<ToolResult> {
    let prompt = call.args.prompt as string;
    let negativePrompt = (call.args.negative_prompt as string) ?? "";

    // If the prompt is a JSON string from the planner, extract the main_prompt
    // and append text overlay instructions to ensure they're included
    try {
      const parsed = JSON.parse(prompt);
      if (parsed.main_prompt) {
        prompt = parsed.main_prompt;
        negativePrompt = negativePrompt || parsed.negative_prompt || "";

        // Append text overlay instructions from the planner to the prompt
        if (parsed.text_overlay) {
          const overlay = parsed.text_overlay;
          const overlayParts: string[] = [];
          if (overlay.brand_logo) overlayParts.push(`Brand logo: ${overlay.brand_logo}`);
          if (overlay.product_name_text) overlayParts.push(`Product name text: ${overlay.product_name_text}`);
          if (overlay.tagline) overlayParts.push(`Tagline text: ${overlay.tagline}`);
          if (overlay.text_style) overlayParts.push(`Text style: ${overlay.text_style}`);
          if (overlayParts.length > 0) {
            prompt += `\n\nText & branding overlay to render on the image:\n${overlayParts.join("\n")}`;
          }
        }
      }
    } catch {
      // It's a plain string prompt — use as-is
    }

    const imageCall: ToolCall = {
      id: call.id,
      toolName: "nano_banana_generate",
      sessionId: call.sessionId,
      args: {
        prompt,
        negative_prompt: negativePrompt,
        aspect_ratio: call.args.aspect_ratio ?? "1:1",
        image_size: call.args.image_size ?? "2K",
        // Forward reference photo params if present
        ...(call.args.reference_photo_path ? { reference_photo_path: call.args.reference_photo_path } : {}),
        ...(call.args.reference_photo_mime ? { reference_photo_mime: call.args.reference_photo_mime } : {}),
      },
    };

    return this.imageTool.execute(imageCall);
  }
}
