import type { ToolCall, ToolResult } from "../types.js";
import type { KlingVideoTool } from "../tools/KlingVideoTool.js";

/**
 * VideoGenAgent — the Video Executor.
 *
 * Receives a finalized video prompt. Calls Kling AI API. Returns assets.
 * No creativity, no thinking — pure execution.
 *
 * This is a thin wrapper around KlingVideoTool that provides
 * the agent interface. It extracts the prompt and video-specific
 * parameters from the orchestrator's tool call.
 */
export class VideoGenAgent {
  private videoTool: KlingVideoTool;

  constructor(videoTool: KlingVideoTool) {
    this.videoTool = videoTool;
  }

  /**
   * Generate a video from a prompt.
   * The call.args should contain the prompt and optional video parameters.
   */
  async generate(call: ToolCall): Promise<ToolResult> {
    let prompt = call.args.prompt as string;

    // If the prompt is a JSON string from the planner, extract the main_prompt
    // and append video-specific fields (motion, camera movement)
    try {
      const parsed = JSON.parse(prompt);
      if (parsed.main_prompt) {
        prompt = parsed.main_prompt;

        // Append video-specific instructions from the planner
        const videoParts: string[] = [];
        if (parsed.motion_description) videoParts.push(`Motion: ${parsed.motion_description}`);
        if (parsed.camera_movement) videoParts.push(`Camera: ${parsed.camera_movement}`);
        if (parsed.text_overlay) {
          const overlay = parsed.text_overlay;
          if (overlay.brand_logo) videoParts.push(`Brand logo: ${overlay.brand_logo}`);
          if (overlay.product_name_text) videoParts.push(`Product name: ${overlay.product_name_text}`);
          if (overlay.tagline) videoParts.push(`Tagline: ${overlay.tagline}`);
        }
        if (videoParts.length > 0) {
          prompt += `\n\n${videoParts.join("\n")}`;
        }
      }
    } catch {
      // It's a plain string prompt — use as-is
    }

    const videoCall: ToolCall = {
      id: call.id,
      toolName: "kling_video_generate",
      sessionId: call.sessionId,
      args: {
        prompt,
        duration: call.args.duration ?? call.args.video_duration ?? 5,
        aspect_ratio: call.args.aspect_ratio ?? "16:9",
        // Forward reference photo path if present
        ...(call.args.reference_photo_path ? { reference_photo_path: call.args.reference_photo_path } : {}),
      },
    };

    return this.videoTool.execute(videoCall);
  }
}
