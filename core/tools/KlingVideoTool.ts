import { writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import jwt from "jsonwebtoken";
import { EventEmitter } from "node:events";
import type { ToolDefinition, ToolCall, ToolResult } from "../types.js";
import type { Tool } from "./ToolTypes.js";

/**
 * KlingVideoTool — Kling AI video generation tool.
 *
 * Uses the Kling AI API for video generation:
 *   - text2video: Generate video from text prompt
 *   - image2video: Generate video from text prompt + reference image
 *
 * Auth: JWT signed with access_key + secret_key (HS256, 30min expiry)
 * Flow: Async — POST to create task → poll GET until done → download MP4
 * Processing: ~3-6 minutes per video
 */

const KLING_API_BASE = "https://api.klingai.com/v1/videos";

export interface KlingVideoConfig {
  klingAccessKey?: string;
  klingSecretKey?: string;
  mockMode?: boolean;
  outputDir?: string;
  /** Default duration in seconds: 5 or 10 */
  duration?: 5 | 10;
  /** Generation mode: "std" (standard) or "pro" (higher quality) */
  mode?: "std" | "pro";
  /** Default aspect ratio */
  aspectRatio?: string;
  /** Model name (default: kling-v1-6). Valid: kling-v1, kling-v1-5, kling-v1-6, kling-v2-master */
  model?: string;
  /** Poll interval in ms (default: 10000 = 10s) */
  pollInterval?: number;
  /** Max poll attempts before timeout (default: 60 = 10 minutes) */
  maxPollAttempts?: number;
}

export class KlingVideoTool extends EventEmitter implements Tool {
  readonly definition: ToolDefinition = {
    name: "kling_video_generate",
    description:
      "Generate a video using the Kling AI video generation API. " +
      "Supports text-to-video and image-to-video (with reference photo). " +
      "Takes a detailed prompt and optional reference photo, returns the generated video path. " +
      "Videos take 3-6 minutes to generate.",
    parameters: {
      prompt: {
        type: "string",
        description: "The detailed video generation prompt describing the scene, action, and mood",
        required: true,
      },
      duration: {
        type: "number",
        description: "Video duration in seconds: 5 or 10. Default: 5",
        required: false,
      },
      aspect_ratio: {
        type: "string",
        description: "Video aspect ratio: '16:9' (landscape), '9:16' (portrait/reels), '1:1' (square). Default: '16:9'",
        required: false,
      },
      reference_photo_path: {
        type: "string",
        description: "Absolute path to a reference image. When provided, generates video based on this image.",
        required: false,
      },
    },
    requiresApproval: true,
  };

  private config: Required<Pick<KlingVideoConfig, "mockMode" | "duration" | "mode" | "aspectRatio" | "model" | "pollInterval" | "maxPollAttempts">> & KlingVideoConfig;
  private outputDir: string;

  constructor(config: KlingVideoConfig = {}) {
    super();
    this.config = {
      mockMode: true,
      duration: 5,
      mode: "std",
      aspectRatio: "16:9",
      model: "kling-v1-6",
      pollInterval: 10000,
      maxPollAttempts: 60,
      ...config,
    };
    this.outputDir = config.outputDir ?? resolve(process.cwd(), "storage", "output");

    if (!existsSync(this.outputDir)) {
      mkdirSync(this.outputDir, { recursive: true });
    }
  }

  /**
   * Generate a JWT token for Kling API authentication.
   * Token is signed with HS256, expires in 30 minutes.
   */
  private generateAuthToken(): string {
    if (!this.config.klingAccessKey || !this.config.klingSecretKey) {
      throw new Error("Kling API credentials not configured");
    }

    const now = Math.floor(Date.now() / 1000);
    const payload = {
      iss: this.config.klingAccessKey,
      exp: now + 1800, // 30 minutes
      nbf: now - 5,
      iat: now,
    };

    return jwt.sign(payload, this.config.klingSecretKey, {
      algorithm: "HS256",
      header: {
        alg: "HS256",
        typ: "JWT",
      },
    });
  }

  async execute(call: ToolCall): Promise<ToolResult> {
    const prompt = call.args.prompt as string;
    const duration = (call.args.duration as number) ?? this.config.duration;
    const aspectRatio = (call.args.aspect_ratio as string) ?? this.config.aspectRatio;
    const referencePhotoPath = call.args.reference_photo_path as string | undefined;

    if (!prompt) {
      return {
        callId: call.id,
        toolName: call.toolName,
        output: "",
        success: false,
        error: "Prompt is required",
      };
    }

    try {
      if (this.config.mockMode) {
        return this.executeMock(call.id, prompt, duration, aspectRatio, referencePhotoPath);
      }

      return await this.executeKling(call.id, prompt, duration, aspectRatio, referencePhotoPath);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      return {
        callId: call.id,
        toolName: call.toolName,
        output: "",
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Mock mode — returns a placeholder for testing without API calls.
   */
  private executeMock(
    callId: string,
    prompt: string,
    duration: number,
    aspectRatio: string,
    referencePhotoPath?: string,
  ): ToolResult {
    const id = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const filename = `${id}.json`;
    const filepath = resolve(this.outputDir, filename);

    // Simulate progress events
    this.emitProgress(id, 0, "submitted");
    this.emitProgress(id, 50, "processing");
    this.emitProgress(id, 100, "completed");

    const metadata = {
      id,
      prompt,
      duration,
      aspectRatio,
      referencePhotoPath: referencePhotoPath ?? null,
      provider: "kling",
      model: this.config.model,
      mode: this.config.mode,
      mockMode: true,
      generatedAt: new Date().toISOString(),
      note: "This is a mock video generation. Set KLING_ACCESS_KEY and KLING_SECRET_KEY for real videos.",
    };

    writeFileSync(filepath, JSON.stringify(metadata, null, 2));

    return {
      callId,
      toolName: "kling_video_generate",
      output: JSON.stringify({
        success: true,
        videoId: id,
        localPath: filepath,
        duration,
        aspectRatio,
        format: "mock-json",
        message: "Mock video generated. Metadata saved to " + filepath,
      }),
      success: true,
    };
  }

  /**
   * Kling API mode — creates a video generation task, polls for completion, downloads MP4.
   */
  private async executeKling(
    callId: string,
    prompt: string,
    duration: number,
    aspectRatio: string,
    referencePhotoPath?: string,
  ): Promise<ToolResult> {
    const token = this.generateAuthToken();
    const headers = {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
    };

    let taskId: string;
    let endpoint: string;

    if (referencePhotoPath && existsSync(referencePhotoPath)) {
      // Image-to-video mode
      endpoint = `${KLING_API_BASE}/image2video`;
      const imageBuffer = readFileSync(referencePhotoPath);
      const imageBase64 = imageBuffer.toString("base64");

      console.log(`  🎬 Kling image2video mode (reference photo attached)`);
      console.log(`  ⏳ Creating video generation task...`);

      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model_name: this.config.model,
          prompt,
          image: imageBase64,
          duration: String(duration),
          aspect_ratio: aspectRatio,
          mode: this.config.mode,
        }),
      });

      const result = await this.parseResponse(response);
      taskId = result.data?.task_id;
    } else {
      // Text-to-video mode
      endpoint = `${KLING_API_BASE}/text2video`;

      console.log(`  🎬 Kling text2video mode`);
      console.log(`  ⏳ Creating video generation task...`);

      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model_name: this.config.model,
          prompt,
          duration: String(duration),
          aspect_ratio: aspectRatio,
          mode: this.config.mode,
        }),
      });

      const result = await this.parseResponse(response);
      taskId = result.data?.task_id;
    }

    if (!taskId) {
      return {
        callId,
        toolName: "kling_video_generate",
        output: "",
        success: false,
        error: "Kling API did not return a task ID",
      };
    }

    console.log(`  📋 Task ID: ${taskId}`);
    this.emitProgress(taskId, 0, "submitted");

    // Poll for completion
    const videoUrl = await this.pollForCompletion(taskId, endpoint, headers);

    if (!videoUrl) {
      return {
        callId,
        toolName: "kling_video_generate",
        output: "",
        success: false,
        error: "Video generation timed out or failed",
      };
    }

    // Download the video
    console.log(`  ⬇️  Downloading generated video...`);
    const videoResponse = await fetch(videoUrl);
    if (!videoResponse.ok) {
      return {
        callId,
        toolName: "kling_video_generate",
        output: "",
        success: false,
        error: `Failed to download video (HTTP ${videoResponse.status})`,
      };
    }

    const videoBuffer = Buffer.from(await videoResponse.arrayBuffer());
    const id = `vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const filename = `${id}.mp4`;
    const filepath = resolve(this.outputDir, filename);
    writeFileSync(filepath, videoBuffer);

    console.log(`  ✅ Video saved: ${filepath}`);
    this.emitProgress(taskId, 100, "completed");

    return {
      callId,
      toolName: "kling_video_generate",
      output: JSON.stringify({
        success: true,
        videoId: id,
        localPath: filepath,
        duration,
        aspectRatio,
        provider: "kling",
        model: this.config.model,
        mode: this.config.mode,
        taskId,
        format: "mp4",
        message: `Video generated successfully via Kling AI (${this.config.model}). Saved to ${filepath}`,
      }),
      success: true,
    };
  }

  /**
   * Poll the Kling API for task completion.
   * Returns the video URL when done, or null on timeout/failure.
   */
  private async pollForCompletion(
    taskId: string,
    endpoint: string,
    headers: Record<string, string>,
  ): Promise<string | null> {
    const pollUrl = `${endpoint}/${taskId}`;

    for (let attempt = 0; attempt < this.config.maxPollAttempts; attempt++) {
      await this.sleep(this.config.pollInterval);

      // Regenerate token for each poll (tokens expire after 30 min)
      const token = this.generateAuthToken();
      const pollHeaders = { ...headers, Authorization: `Bearer ${token}` };

      try {
        const response = await fetch(pollUrl, { headers: pollHeaders });
        const result = await this.parseResponse(response);

        const status = result.data?.task_status;
        const videos = result.data?.task_result?.videos;

        // Estimate progress based on attempt count
        const estimatedPercent = Math.min(Math.round((attempt / this.config.maxPollAttempts) * 100), 95);
        this.emitProgress(taskId, estimatedPercent, status ?? "processing");

        console.log(`  🔄 Poll ${attempt + 1}: status=${status}`);

        if (status === "succeed" && videos && videos.length > 0) {
          return videos[0].url ?? null;
        }

        if (status === "failed") {
          console.log(`  ❌ Video generation failed`);
          return null;
        }
      } catch (err) {
        console.log(`  ⚠️  Poll error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    console.log(`  ⏰ Polling timed out after ${this.config.maxPollAttempts} attempts`);
    return null;
  }

  private async parseResponse(response: Response): Promise<any> {
    if (!response.ok) {
      const errorText = await response.text();
      let errorMessage: string;
      try {
        const errorJson = JSON.parse(errorText);
        errorMessage = errorJson.message ?? errorJson.error?.message ?? errorText;
      } catch {
        errorMessage = errorText;
      }
      throw new Error(`Kling API error (${response.status}): ${errorMessage}`);
    }
    return response.json();
  }

  private emitProgress(taskId: string, percent: number, status: string): void {
    this.emit("video_progress", { taskId, percent, status });
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
