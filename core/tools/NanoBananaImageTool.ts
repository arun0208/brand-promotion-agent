import { writeFileSync, readFileSync, mkdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { GoogleGenAI } from "@google/genai";
import { fal } from "@fal-ai/client";
import OpenAI from "openai";
import type { ToolDefinition, ToolCall, ToolResult } from "../types.js";
import type { Tool } from "./ToolTypes.js";

/**
 * NanoBananaImageTool — multi-provider image generation tool.
 *
 * Supported providers:
 * 1. "openai"  — OpenAI GPT Image 1.5 (best quality, reference photos, $0.01-$0.17/image)
 * 2. "fal"     — fal.ai Minimax Subject Reference (character consistency, $0.01/image)
 * 3. "gemini"  — Google Gemini native image gen (supports reference photos via generateContent)
 * 4. "imagen"  — Google Imagen 4 (best standalone quality via generateImages, NO reference photos)
 * 5. "together" — Together AI FLUX.1 schnell (fast, free tier available)
 *
 * Supports mock mode for testing without any API key.
 */

export type ImageProvider = "together" | "gemini" | "imagen" | "fal" | "openai";

/**
 * Available Gemini image generation models (paid tier only):
 *
 * 1. "gemini-2.5-flash-image"     — Fast, cheap ($0.039/image at 1K). Max 1K resolution. 1 reference photo.
 * 2. "gemini-3-pro-image-preview" — Best quality ($0.134/image at 1K-2K, $0.24/image at 4K).
 *                                   Up to 14 reference photos. 1K/2K/4K resolution. Thinking mode.
 */
export const GEMINI_MODELS = {
  /** Fast + cheap. $0.039/image. Max 1K. */
  FLASH: "gemini-2.5-flash-image",
  /** Best quality. $0.134/image at 2K. Up to 4K. Thinking mode. */
  PRO: "gemini-3-pro-image-preview",
} as const;

/**
 * Available Imagen models (paid tier only, text-to-image ONLY — no reference photos):
 *
 * NOTE: imagen-3.0-generate-001 has been SHUT DOWN by Google.
 *       Imagen 4 is the current generation.
 *
 * 1. "imagen-4.0-fast-generate-001"  — Fastest, cheapest ($0.02/image)
 * 2. "imagen-4.0-generate-001"       — Standard quality ($0.04/image)
 * 3. "imagen-4.0-ultra-generate-001" — Best quality ($0.06/image)
 */
export const IMAGEN_MODELS = {
  /** Fastest. $0.02/image. */
  FAST: "imagen-4.0-fast-generate-001",
  /** Standard. $0.04/image. */
  STANDARD: "imagen-4.0-generate-001",
  /** Best quality. $0.06/image. */
  ULTRA: "imagen-4.0-ultra-generate-001",
} as const;

/**
 * Available fal.ai models for image generation with reference photos:
 *
 * 1. "fal-ai/minimax/image-01/subject-reference" — Best for character consistency ($0.01/image)
 * 2. "fal-ai/flux-pro/kontext"                   — FLUX Kontext for image editing ($0.04/image)
 */
export const FAL_MODELS = {
  /** Minimax Subject Reference — best for person consistency. $0.01/image. */
  MINIMAX_SUBJECT: "fal-ai/minimax/image-01/subject-reference",
  /** FLUX Kontext Pro — image editing with reference. $0.04/image. */
  FLUX_KONTEXT: "fal-ai/flux-pro/kontext",
} as const;

/**
 * Available OpenAI image generation models:
 *
 * 1. "gpt-image-1.5"   — Best quality, 4x faster, 20% cheaper than v1 ($0.01-$0.17/image)
 * 2. "gpt-image-1"     — Previous gen ($0.02-$0.19/image)
 * 3. "gpt-image-1-mini" — Budget option
 */
export const OPENAI_IMAGE_MODELS = {
  /** GPT Image 1.5 — best quality, fastest. $0.01-$0.17/image depending on quality. */
  GPT_IMAGE_1_5: "gpt-image-1.5",
  /** GPT Image 1 — previous generation. */
  GPT_IMAGE_1: "gpt-image-1",
  /** GPT Image 1 Mini — budget option. */
  GPT_IMAGE_1_MINI: "gpt-image-1-mini",
} as const;

export interface NanoBananaConfig {
  /** Which provider to use: "openai" (default), "fal", "gemini", "imagen", or "together" */
  provider?: ImageProvider;

  /** OpenAI API key (for "openai" provider) */
  openaiApiKey?: string;
  /** OpenAI image model name (default: "gpt-image-1.5") */
  openaiImageModel?: string;
  /** OpenAI image quality: "low" ($0.01), "medium" ($0.03), "high" ($0.17). Default: "medium" */
  openaiQuality?: "low" | "medium" | "high" | "auto";

  /** fal.ai API key (for "fal" provider) */
  falApiKey?: string;
  /** fal.ai model name (default: "fal-ai/minimax/image-01/subject-reference") */
  falModel?: string;

  /** Together AI API key (for "together" provider) */
  togetherApiKey?: string;
  /** Together AI model name (default: "black-forest-labs/FLUX.1-schnell-Free") */
  togetherModel?: string;

  /** Google AI API key (for "gemini" or "imagen" provider) */
  googleApiKey?: string;
  /**
   * Google Cloud Project ID (for Vertex AI mode).
   * When set (with googleCloudLocation), the SDK uses Vertex AI instead of the
   * Google AI Studio endpoint. This bypasses the free-tier quota bug that affects
   * many API keys. Requires: `gcloud auth application-default login`
   */
  googleCloudProject?: string;
  /**
   * Google Cloud location for Vertex AI (default: "us-central1").
   * Only used when googleCloudProject is set.
   */
  googleCloudLocation?: string;
  /**
   * Gemini model name (used when provider is "gemini").
   *   - "gemini-2.5-flash-image"     — fast, cheap ($0.039/image)
   *   - "gemini-3-pro-image-preview" — best quality ($0.134/image), 4K, thinking mode
   * Default: "gemini-3-pro-image-preview"
   */
  model?: string;
  /**
   * Imagen model name (used when provider is "imagen").
   *   - "imagen-4.0-fast-generate-001"  — fastest ($0.02/image)
   *   - "imagen-4.0-generate-001"       — standard ($0.04/image)
   *   - "imagen-4.0-ultra-generate-001" — best quality ($0.06/image)
   * Default: "imagen-4.0-generate-001"
   */
  imagenModel?: string;

  /** Enable mock mode (no API calls) */
  mockMode?: boolean;
  /** Output directory for saved images */
  outputDir?: string;
  /** Default aspect ratio */
  aspectRatio?: string;
  /** Default image size/resolution */
  imageSize?: string;
}

/** Aspect ratio → width/height mapping for Together AI (FLUX) */
const ASPECT_RATIO_MAP: Record<string, { width: number; height: number }> = {
  "1:1": { width: 1024, height: 1024 },
  "4:5": { width: 896, height: 1120 },
  "9:16": { width: 720, height: 1280 },
  "16:9": { width: 1280, height: 720 },
};

export class NanoBananaImageTool implements Tool {
  readonly definition: ToolDefinition = {
    name: "nano_banana_generate",
    description:
      "Generate an image using the Nano Banana image generation API. " +
      "Supports multiple providers: fal.ai (Minimax Subject Reference), Google Gemini, and Together AI. " +
      "Takes a detailed prompt and optional reference photo, returns the generated image path and metadata. " +
      "Used for creating Instagram-ready influencer content with consistent person appearance.",
    parameters: {
      prompt: {
        type: "string",
        description: "The detailed image generation prompt",
        required: true,
      },
      negative_prompt: {
        type: "string",
        description: "What to avoid in the generated image",
        required: false,
      },
      aspect_ratio: {
        type: "string",
        description:
          "Image aspect ratio. Options: '1:1' (Instagram feed square), '4:5' (Instagram portrait), '9:16' (stories/reels), '16:9' (landscape). Default: '1:1'",
        required: false,
      },
      image_size: {
        type: "string",
        description: "Image resolution. Options: '1K', '2K'. Default: '2K'",
        required: false,
      },
      reference_photo_path: {
        type: "string",
        description:
          "Absolute path to a reference photo of the user. When provided, " +
          "Gemini will use this photo to maintain the user's actual appearance in the generated image.",
        required: false,
      },
      reference_photo_mime: {
        type: "string",
        description: "MIME type of the reference photo (e.g., image/jpeg, image/png). Default: image/jpeg",
        required: false,
      },
    },
    requiresApproval: true,
  };

  private config: Required<
    Pick<NanoBananaConfig, "mockMode" | "aspectRatio" | "imageSize" | "model" | "imagenModel" | "provider" | "togetherModel" | "falModel" | "openaiImageModel" | "openaiQuality">
  > &
    NanoBananaConfig;
  private outputDir: string;
  private genai: GoogleGenAI | null = null;
  private openaiClient: OpenAI | null = null;

  constructor(config: NanoBananaConfig = {}) {
    this.config = {
      mockMode: true,
      provider: "openai",
      model: GEMINI_MODELS.PRO,
      imagenModel: IMAGEN_MODELS.STANDARD,
      openaiImageModel: OPENAI_IMAGE_MODELS.GPT_IMAGE_1_5,
      openaiQuality: "medium",
      falModel: FAL_MODELS.MINIMAX_SUBJECT,
      togetherModel: "black-forest-labs/FLUX.1-schnell-Free",
      aspectRatio: "1:1",
      imageSize: "2K",
      ...config,
    };
    this.outputDir = config.outputDir ?? resolve(process.cwd(), "storage", "output");

    if (!existsSync(this.outputDir)) {
      mkdirSync(this.outputDir, { recursive: true });
    }

    // Initialize OpenAI client
    if (this.config.provider === "openai" && this.config.openaiApiKey) {
      this.openaiClient = new OpenAI({ apiKey: this.config.openaiApiKey });
    }

    // Initialize fal.ai client
    if (this.config.provider === "fal" && this.config.falApiKey) {
      fal.config({ credentials: this.config.falApiKey });
    }

    // Initialize Google GenAI client — prefer Vertex AI if project ID is set, else use API key
    if (this.config.provider === "gemini" || this.config.provider === "imagen") {
      if (this.config.googleCloudProject) {
        // Vertex AI mode — uses ADC (gcloud auth application-default login)
        // Bypasses the free-tier quota bug that affects many API keys
        this.genai = new GoogleGenAI({
          vertexai: true,
          project: this.config.googleCloudProject,
          location: this.config.googleCloudLocation ?? "us-central1",
        });
      } else if (this.config.googleApiKey) {
        // API key mode (Google AI Studio)
        this.genai = new GoogleGenAI({ apiKey: this.config.googleApiKey });
      }
    }
  }

  async execute(call: ToolCall): Promise<ToolResult> {
    const prompt = call.args.prompt as string;
    const negativePrompt = (call.args.negative_prompt as string) ?? "";
    const aspectRatio = (call.args.aspect_ratio as string) ?? this.config.aspectRatio;
    const imageSize = (call.args.image_size as string) ?? this.config.imageSize;
    const referencePhotoPath = call.args.reference_photo_path as string | undefined;
    const referencePhotoMime = call.args.reference_photo_mime as string | undefined;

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
        return this.executeMock(call.id, prompt, negativePrompt, aspectRatio, imageSize, referencePhotoPath);
      }

      switch (this.config.provider) {
        case "openai":
          return await this.executeOpenAI(call.id, prompt, negativePrompt, aspectRatio, imageSize, referencePhotoPath, referencePhotoMime);
        case "fal":
          return await this.executeFal(call.id, prompt, negativePrompt, aspectRatio, imageSize, referencePhotoPath, referencePhotoMime);
        case "together":
          if (referencePhotoPath) {
            console.log("  ⚠️  Reference photos are not supported with Together AI. Photo will be ignored.");
          }
          return await this.executeTogetherAI(call.id, prompt, negativePrompt, aspectRatio, imageSize);
        case "gemini":
          return await this.executeGemini(call.id, prompt, negativePrompt, aspectRatio, imageSize, referencePhotoPath, referencePhotoMime);
        case "imagen":
          if (referencePhotoPath) {
            console.log("  ⚠️  Imagen does not support reference photos. Photo will be ignored.");
            console.log("     Use provider=gemini for reference photo support.");
          }
          return await this.executeImagen(call.id, prompt, negativePrompt, aspectRatio, imageSize);
        default:
          return {
            callId: call.id,
            toolName: call.toolName,
            output: "",
            success: false,
            error: `Unknown provider: ${this.config.provider}. Use "openai", "fal", "gemini", "imagen", or "together".`,
          };
      }
    } catch (err) {
      // Extract a clean error message from Google API errors
      let errorMessage: string;
      if (err instanceof Error) {
        // Google API errors often embed JSON in the message — try to extract the human-readable part
        try {
          const parsed = JSON.parse(err.message);
          errorMessage = parsed?.error?.message ?? err.message;
        } catch {
          errorMessage = err.message;
        }
      } else {
        errorMessage = String(err);
      }

      // Also check for common error codes to give actionable guidance
      const errStr = String(err);
      if (errStr.includes("BILLING_DISABLED")) {
        errorMessage += " — Fix: Enable billing at https://console.cloud.google.com/billing";
      } else if (errStr.includes("free_tier")) {
        errorMessage += " — Fix: Your API key is on the free tier. Regenerate it after enabling billing, or use Vertex AI (GOOGLE_CLOUD_PROJECT).";
      } else if (errStr.includes("429") || errStr.includes("RESOURCE_EXHAUSTED")) {
        errorMessage += " — Fix: Rate limit hit. Wait and retry, or check your quota tier.";
      }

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
    negativePrompt: string,
    aspectRatio: string,
    imageSize: string,
    referencePhotoPath?: string,
  ): ToolResult {
    const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const filename = `${id}.json`;
    const filepath = resolve(this.outputDir, filename);

    const metadata = {
      id,
      prompt,
      negativePrompt,
      aspectRatio,
      imageSize,
      referencePhotoPath: referencePhotoPath ?? null,
      provider: this.config.provider,
      model: this.config.provider === "together" ? this.config.togetherModel : this.config.model,
      mockMode: true,
      generatedAt: new Date().toISOString(),
      note: "This is a mock generation. Set GOOGLE_AI_API_KEY for real images.",
    };

    writeFileSync(filepath, JSON.stringify(metadata, null, 2));

    return {
      callId,
      toolName: "nano_banana_generate",
      output: JSON.stringify({
        success: true,
        imageId: id,
        localPath: filepath,
        aspectRatio,
        imageSize,
        format: "mock-json",
        message: "Mock image generated. Metadata saved to " + filepath,
      }),
      success: true,
    };
  }

  // ── OpenAI GPT Image 1.5 ────────────────────────────────────────────

  /**
   * OpenAI mode — calls GPT Image 1.5 via the OpenAI SDK.
   * Supports reference photos: uses images.edit() with input_fidelity="high" for face preservation.
   * Without reference photos: uses images.generate() for text-to-image.
   *
   * Pricing (per 1024x1024 image):
   *   - low: ~$0.01   - medium: ~$0.03   - high: ~$0.17
   */
  private async executeOpenAI(
    callId: string,
    prompt: string,
    negativePrompt: string,
    aspectRatio: string,
    _imageSize: string,
    referencePhotoPath?: string,
    referencePhotoMime?: string,
  ): Promise<ToolResult> {
    if (!this.openaiClient) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "OpenAI API key not configured. Set OPENAI_API_KEY env var.",
      };
    }

    const modelName = this.config.openaiImageModel;
    const quality = this.config.openaiQuality;
    console.log(`  🎨 OpenAI model: ${modelName} (quality: ${quality})`);

    // Build the full prompt — append branding/text overlay instructions + negative prompt
    let fullPrompt = prompt;

    // Reinforce text/branding rendering for promotional images
    fullPrompt += `\n\nBRANDING & TEXT RENDERING INSTRUCTIONS:`;
    fullPrompt += `\n- This image must look like a professional promotional cover photo or Instagram ad.`;
    fullPrompt += `\n- Render all brand logos, product names, and tagline text clearly and legibly on the image.`;
    fullPrompt += `\n- Text should use clean, modern typography that complements the visual design.`;
    fullPrompt += `\n- Ensure text has enough contrast against the background to be easily readable.`;
    fullPrompt += `\n- The brand logo and product name text are essential elements — do NOT omit them.`;

    if (negativePrompt) {
      fullPrompt += `\n\nIMPORTANT: Avoid the following in the generated image: ${negativePrompt}`;
    }

    // Map aspect ratio to OpenAI size format
    const sizeMap: Record<string, "1024x1024" | "1536x1024" | "1024x1536" | "auto"> = {
      "1:1": "1024x1024",
      "16:9": "1536x1024",
      "4:5": "1024x1536",
      "9:16": "1024x1536",
    };
    const size = sizeMap[aspectRatio] ?? "auto";

    let response: OpenAI.Images.ImagesResponse;

    if (referencePhotoPath && existsSync(referencePhotoPath)) {
      // Use images.edit() for reference photo support
      const imageBuffer = readFileSync(referencePhotoPath);
      const mimeType = referencePhotoMime ?? "image/jpeg";
      const ext = mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg";

      // Create a File object from the buffer for the OpenAI SDK
      const imageFile = new File([imageBuffer], `reference.${ext}`, { type: mimeType });

      console.log(`  📸 Reference photo attached (${mimeType}) — using images.edit() with input_fidelity=high`);
      console.log(`  ⏳ Calling OpenAI API...`);

      response = await this.openaiClient.images.edit({
        model: modelName,
        image: [imageFile],
        prompt: `Using the person in the reference photo, generate a new image:\n\n${fullPrompt}`,
        size,
        quality,
        input_fidelity: "high",
        output_format: "png",
        n: 1,
      });
    } else {
      // Use images.generate() for text-only
      console.log(`  ℹ️  No reference photo — using images.generate()`);
      console.log(`  ⏳ Calling OpenAI API...`);

      response = await this.openaiClient.images.generate({
        model: modelName,
        prompt: fullPrompt,
        size,
        quality,
        output_format: "png",
        n: 1,
      });
    }

    // Extract image from response — GPT Image models return b64_json
    const imageData = response.data?.[0];
    if (!imageData?.b64_json) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "OpenAI returned no image data. The prompt may have been filtered by safety policies.",
      };
    }

    // Decode base64 and save as PNG
    const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const imageBuffer = Buffer.from(imageData.b64_json, "base64");
    const filename = `${id}.png`;
    const filepath = resolve(this.outputDir, filename);
    writeFileSync(filepath, imageBuffer);

    console.log(`  ✅ Image saved: ${filepath}`);

    return {
      callId,
      toolName: "nano_banana_generate",
      output: JSON.stringify({
        success: true,
        imageId: id,
        localPath: filepath,
        aspectRatio,
        provider: "openai",
        model: modelName,
        quality,
        format: "png",
        message: `Image generated successfully via OpenAI (${modelName}). Saved to ${filepath}`,
      }),
      success: true,
    };
  }

  // ── fal.ai (Minimax Subject Reference) ──────────────────────────────

  /**
   * fal.ai mode — calls Minimax Subject Reference for character-consistent image generation.
   * Supports reference photos: sends the user's photo + prompt to generate them in a new scene.
   * Model: fal-ai/minimax/image-01/subject-reference ($0.01/image)
   *
   * When no reference photo is provided, falls back to text-only generation.
   */
  private async executeFal(
    callId: string,
    prompt: string,
    negativePrompt: string,
    aspectRatio: string,
    _imageSize: string,
    referencePhotoPath?: string,
    referencePhotoMime?: string,
  ): Promise<ToolResult> {
    if (!this.config.falApiKey) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "fal.ai API key not configured. Set FAL_KEY env var. Get your key at: https://fal.ai/dashboard/keys",
      };
    }

    const modelName = this.config.falModel;
    console.log(`  🎨 fal.ai model: ${modelName}`);

    // Build the full prompt — append negative prompt guidance if provided
    let fullPrompt = prompt;
    if (negativePrompt) {
      fullPrompt += `\n\nIMPORTANT: Avoid the following in the generated image: ${negativePrompt}`;
    }

    // Build input for fal.ai API
    const input: Record<string, unknown> = {
      prompt: fullPrompt,
      aspect_ratio: aspectRatio,
    };

    // Attach reference photo if provided
    if (referencePhotoPath && existsSync(referencePhotoPath)) {
      const imageBase64 = readFileSync(referencePhotoPath).toString("base64");
      const mimeType = referencePhotoMime ?? "image/jpeg";
      // fal.ai accepts data URIs for image_url
      input.image_url = `data:${mimeType};base64,${imageBase64}`;
      console.log(`  📸 Reference photo attached (${mimeType})`);
    } else {
      console.log(`  ℹ️  No reference photo — generating text-only image`);
    }

    console.log(`  ⏳ Calling fal.ai API...`);

    const result = await fal.subscribe(modelName, { input }) as {
      data: {
        images?: Array<{ url?: string; content_type?: string }>;
      };
    };

    const images = result.data?.images;
    if (!images || images.length === 0 || !images[0]?.url) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "fal.ai returned no image. The prompt may have been filtered by safety policies.",
      };
    }

    // Download the image from the URL returned by fal.ai
    const imageUrl = images[0].url;
    console.log(`  ⬇️  Downloading generated image...`);

    const imageResponse = await fetch(imageUrl);
    if (!imageResponse.ok) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: `Failed to download generated image from fal.ai (HTTP ${imageResponse.status})`,
      };
    }

    const imageBuffer = Buffer.from(await imageResponse.arrayBuffer());
    const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const contentType = images[0].content_type ?? imageResponse.headers.get("content-type") ?? "image/png";
    const ext = contentType.includes("jpeg") || contentType.includes("jpg") ? "jpg" : "png";
    const filename = `${id}.${ext}`;
    const filepath = resolve(this.outputDir, filename);
    writeFileSync(filepath, imageBuffer);

    console.log(`  ✅ Image saved: ${filepath}`);

    return {
      callId,
      toolName: "nano_banana_generate",
      output: JSON.stringify({
        success: true,
        imageId: id,
        localPath: filepath,
        aspectRatio,
        provider: "fal",
        model: modelName,
        format: ext,
        message: `Image generated successfully via fal.ai (${modelName}). Saved to ${filepath}`,
      }),
      success: true,
    };
  }

  // ── Together AI (FLUX.1 schnell) ────────────────────────────────────

  /**
   * Together AI mode — calls FLUX.1 schnell via Together AI's OpenAI-compatible API.
   * Endpoint: POST https://api.together.xyz/v1/images/generations
   */
  private async executeTogetherAI(
    callId: string,
    prompt: string,
    negativePrompt: string,
    aspectRatio: string,
    _imageSize: string,
  ): Promise<ToolResult> {
    if (!this.config.togetherApiKey) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "Together AI API key not configured. Set TOGETHER_API_KEY or use mockMode.",
      };
    }

    // Build prompt with negative prompt appended
    let fullPrompt = prompt;
    if (negativePrompt) {
      fullPrompt += `\n\nAvoid: ${negativePrompt}`;
    }

    // Map aspect ratio to pixel dimensions
    const dimensions = ASPECT_RATIO_MAP[aspectRatio] ?? ASPECT_RATIO_MAP["1:1"];

    const requestBody = {
      model: this.config.togetherModel,
      prompt: fullPrompt,
      width: dimensions.width,
      height: dimensions.height,
      steps: 4,
      n: 1,
      response_format: "b64_json",
    };

    const response = await fetch("https://api.together.xyz/v1/images/generations", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${this.config.togetherApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      let errorMessage: string;
      try {
        const errorJson = JSON.parse(errorText);
        errorMessage = errorJson.error?.message ?? errorJson.message ?? errorText;
      } catch {
        errorMessage = errorText;
      }
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: `Together AI API error (${response.status}): ${errorMessage}`,
      };
    }

    const result = await response.json() as {
      id?: string;
      model?: string;
      data?: Array<{ b64_json?: string; url?: string; index?: number }>;
    };

    const imageData = result.data?.[0];
    if (!imageData?.b64_json) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "Together AI returned no image data. The prompt may have been filtered.",
      };
    }

    // Decode base64 and save as PNG
    const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const imageBuffer = Buffer.from(imageData.b64_json, "base64");
    const filename = `${id}.png`;
    const filepath = resolve(this.outputDir, filename);
    writeFileSync(filepath, imageBuffer);

    return {
      callId,
      toolName: "nano_banana_generate",
      output: JSON.stringify({
        success: true,
        imageId: id,
        localPath: filepath,
        aspectRatio,
        width: dimensions.width,
        height: dimensions.height,
        provider: "together",
        model: this.config.togetherModel,
        format: "png",
        message: "Image generated successfully via Together AI (FLUX.1 schnell). Saved to " + filepath,
      }),
      success: true,
    };
  }

  // ── Google Imagen 4 ─────────────────────────────────────────────────

  /**
   * Imagen mode — calls Google Imagen 4 via @google/genai SDK's generateImages().
   * Text-to-image ONLY (no reference photo support).
   * Uses a dedicated image generation endpoint, NOT generateContent().
   *
   * Models:
   *   - imagen-4.0-fast-generate-001  ($0.02/image)
   *   - imagen-4.0-generate-001       ($0.04/image)
   *   - imagen-4.0-ultra-generate-001 ($0.06/image)
   */
  private async executeImagen(
    callId: string,
    prompt: string,
    negativePrompt: string,
    aspectRatio: string,
    _imageSize: string,
  ): Promise<ToolResult> {
    if (!this.genai) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "Google AI API key not configured. Set GOOGLE_AI_API_KEY or use mockMode.",
      };
    }

    const modelName = this.config.imagenModel;
    console.log(`  🎨 Imagen model: ${modelName}`);

    // Build the full prompt — append negative prompt guidance if provided
    let fullPrompt = prompt;
    if (negativePrompt) {
      fullPrompt += `\n\nAvoid: ${negativePrompt}`;
    }

    const response = await this.genai.models.generateImages({
      model: modelName,
      prompt: fullPrompt,
      config: {
        numberOfImages: 1,
        aspectRatio,
      },
    });

    const generatedImages = (response as { generatedImages?: Array<{ image?: { imageBytes?: string } }> }).generatedImages;

    if (!generatedImages || generatedImages.length === 0 || !generatedImages[0]?.image?.imageBytes) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "No image returned from Imagen API. The prompt may have been filtered by safety policies.",
      };
    }

    // Decode base64 and save as PNG
    const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const imageBuffer = Buffer.from(generatedImages[0].image.imageBytes, "base64");
    const filename = `${id}.png`;
    const filepath = resolve(this.outputDir, filename);
    writeFileSync(filepath, imageBuffer);

    console.log(`  ✅ Image saved: ${filepath}`);

    return {
      callId,
      toolName: "nano_banana_generate",
      output: JSON.stringify({
        success: true,
        imageId: id,
        localPath: filepath,
        aspectRatio,
        provider: "imagen",
        model: modelName,
        format: "png",
        message: `Image generated successfully via Imagen 4 (${modelName}). Saved to ${filepath}`,
      }),
      success: true,
    };
  }

  // ── Google Gemini ───────────────────────────────────────────────────

  /**
   * Gemini mode — calls Google Gemini image generation via @google/genai SDK.
   * Supports optional reference photo input for generating images of the user.
   * When a reference photo is provided, builds multi-part contents:
   *   [{ text: prompt }, { inlineData: { data: base64, mimeType } }]
   */
  private async executeGemini(
    callId: string,
    prompt: string,
    negativePrompt: string,
    aspectRatio: string,
    imageSize: string,
    referencePhotoPath?: string,
    referencePhotoMime?: string,
  ): Promise<ToolResult> {
    if (!this.genai) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "Google AI API key not configured. Set GOOGLE_AI_API_KEY or use mockMode.",
      };
    }

    const modelName = this.config.model;
    const isProModel = modelName === GEMINI_MODELS.PRO;

    console.log(`  🎨 Gemini model: ${modelName}${isProModel ? " (Pro — best quality)" : " (Flash — fast)"}`);

    // Build the full prompt — append negative prompt guidance if provided
    let fullPrompt = prompt;
    if (negativePrompt) {
      fullPrompt += `\n\nIMPORTANT: Avoid the following in the generated image: ${negativePrompt}`;
    }

    // Build contents: text-only OR text + reference photo (multi-part)
    let contents: string | Array<{ text: string } | { inlineData: { data: string; mimeType: string } }>;

    if (referencePhotoPath && existsSync(referencePhotoPath)) {
      const imageBase64 = readFileSync(referencePhotoPath).toString("base64");
      const mimeType = referencePhotoMime ?? "image/jpeg";

      // Multi-part: reference photo + text prompt
      // Photo first so Gemini "sees" the person, then the instruction
      contents = [
        { inlineData: { data: imageBase64, mimeType } },
        { text: `Using the person in the reference photo above, generate a new image:\n\n${fullPrompt}` },
      ];

      console.log(`  📸 Reference photo attached (${mimeType})`);
    } else {
      contents = fullPrompt;
    }

    // Validate imageSize — Flash model only supports 1K
    let resolvedImageSize = imageSize;
    if (!isProModel && (imageSize === "2K" || imageSize === "4K")) {
      console.log(`  ⚠️  ${modelName} only supports 1K resolution. Downgrading from ${imageSize} to 1K.`);
      resolvedImageSize = "1K";
    }

    const response = await this.genai.models.generateContent({
      model: modelName,
      contents,
      config: {
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: {
          aspectRatio,
          imageSize: resolvedImageSize,
        },
      },
    });

    // Extract image from response parts
    const parts = response.candidates?.[0]?.content?.parts;
    if (!parts || parts.length === 0) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: "",
        success: false,
        error: "No content returned from Gemini API. The request may have been filtered.",
      };
    }

    const id = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let imagePath: string | undefined;
    let textResponse = "";

    for (const part of parts) {
      if (part.inlineData?.data) {
        // Decode base64 image and save as PNG
        const imageBuffer = Buffer.from(part.inlineData.data, "base64");
        const mimeType = part.inlineData.mimeType ?? "image/png";
        const ext = mimeType.includes("jpeg") ? "jpg" : "png";
        const filename = `${id}.${ext}`;
        const filepath = resolve(this.outputDir, filename);
        writeFileSync(filepath, imageBuffer);
        imagePath = filepath;
      } else if (part.text) {
        textResponse += part.text;
      }
    }

    if (!imagePath) {
      return {
        callId,
        toolName: "nano_banana_generate",
        output: JSON.stringify({
          success: false,
          textResponse,
          message: "API returned text but no image. The prompt may have been filtered.",
        }),
        success: false,
        error: "No image was generated. The content may have been filtered by safety policies.",
      };
    }

    return {
      callId,
      toolName: "nano_banana_generate",
      output: JSON.stringify({
        success: true,
        imageId: id,
        localPath: imagePath,
        aspectRatio,
        imageSize: resolvedImageSize,
        provider: "gemini",
        model: modelName,
        format: "png",
        textResponse: textResponse || undefined,
        message: `Image generated successfully via Gemini (${modelName}). Saved to ${imagePath}`,
      }),
      success: true,
    };
  }
}
