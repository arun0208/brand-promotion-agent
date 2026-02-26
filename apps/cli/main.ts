import { Gateway } from "../../core/gateway/Gateway.js";
import { NanoBananaImageTool, GEMINI_MODELS, IMAGEN_MODELS, FAL_MODELS, OPENAI_IMAGE_MODELS } from "../../core/tools/NanoBananaImageTool.js";
import type { ImageProvider } from "../../core/tools/NanoBananaImageTool.js";
import { KlingVideoTool } from "../../core/tools/KlingVideoTool.js";
import { ModelFallback } from "../../runtime/llm/ModelFallback.js";
import { CliAdapter } from "../../channels/cli/CliAdapter.js";
import type { LLMClientOptions } from "../../core/types.js";

/**
 * apps/cli/main.ts — the BIOS of the Personal Brand Agent Orchestrator.
 *
 * Responsibilities:
 * - Bootstrap the system
 * - Configure LLM providers
 * - Create Gateway with all agents
 * - Wire CLI channel
 *
 * Does NOT:
 * - Reason
 * - Make policy decisions
 * - Execute tools
 */

async function main(): Promise<void> {
  console.log("╔══════════════════════════════════════════════════════╗");
  console.log("║   Personal Brand Agent Orchestrator v0.1.0          ║");
  console.log("║   Instagram Content Generation — Multi-Agent System ║");
  console.log("╚══════════════════════════════════════════════════════╝\n");

  // 1. Build model list from available API keys
  const models: LLMClientOptions[] = [];

  const groqKey = process.env.GROQ_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (groqKey) {
    models.push(
      {
        provider: "groq",
        model: "llama-3.3-70b-versatile",
        apiKey: groqKey,
        maxTokens: 4096,
        temperature: 0.7,
      },
      {
        provider: "groq",
        model: "llama-3.1-8b-instant",
        apiKey: groqKey,
        maxTokens: 4096,
        temperature: 0.7,
      },
    );
  }

  if (openaiKey) {
    models.push(
      {
        provider: "openai",
        model: "gpt-4o",
        apiKey: openaiKey,
        maxTokens: 4096,
        temperature: 0.7,
      },
      {
        provider: "openai",
        model: "gpt-4o-mini",
        apiKey: openaiKey,
        maxTokens: 4096,
        temperature: 0.7,
      },
    );
  }

  if (models.length === 0) {
    console.error("Error: No LLM API keys found.");
    console.error("Set at least one of:");
    console.error("  export GROQ_API_KEY=your-key-here");
    console.error("  export OPENAI_API_KEY=your-key-here");
    process.exit(1);
  }

  console.log(
    `LLM providers: ${models.map((m) => `${m.provider}/${m.model}`).join(", ")}`,
  );

  // 2. Configure LLM with fallback
  const llm = new ModelFallback({ models, maxRetries: 1 });

  // 3. Configure image generation tool (multi-provider: OpenAI / fal.ai / Gemini / Together AI)
  const falKey = process.env.FAL_KEY;
  const togetherKey = process.env.TOGETHER_API_KEY;
  const googleAiKey = process.env.GOOGLE_AI_API_KEY;
  const googleCloudProject = process.env.GOOGLE_CLOUD_PROJECT;
  const googleCloudLocation = process.env.GOOGLE_CLOUD_LOCATION ?? "us-central1";

  // Auto-detect provider and auth mode:
  //   1. OpenAI (OPENAI_API_KEY) — best quality, reference photos, recommended
  //   2. fal.ai (FAL_KEY) — cheapest ($0.01/image), character consistency
  //   3. Vertex AI (GOOGLE_CLOUD_PROJECT) — Google Gemini via Vertex
  //   4. API key (GOOGLE_AI_API_KEY) — Google AI Studio
  //   5. Together AI — fallback, no reference photo support
  //   6. Mock mode — no API keys at all
  let imageProvider: ImageProvider = "openai";
  let hasImageKey = false;
  let usingVertexAI = false;

  if (openaiKey) {
    // OpenAI — best quality, reference photos via images.edit()
    imageProvider = "openai";
    hasImageKey = true;
  } else if (falKey) {
    imageProvider = "fal";
    hasImageKey = true;
  } else if (googleCloudProject) {
    imageProvider = "gemini";
    hasImageKey = true;
    usingVertexAI = true;
  } else if (googleAiKey) {
    imageProvider = "gemini";
    hasImageKey = true;
  } else if (togetherKey) {
    imageProvider = "together";
    hasImageKey = true;
  }

  // Allow explicit override via env var
  const explicitProvider = process.env.IMAGE_PROVIDER as ImageProvider | undefined;
  if (explicitProvider && (explicitProvider === "openai" || explicitProvider === "fal" || explicitProvider === "together" || explicitProvider === "gemini" || explicitProvider === "imagen")) {
    imageProvider = explicitProvider;
  }

  // Resolve model names from env vars or defaults
  const openaiImageModel = process.env.OPENAI_IMAGE_MODEL ?? OPENAI_IMAGE_MODELS.GPT_IMAGE_1_5;
  const openaiQuality = (process.env.OPENAI_IMAGE_QUALITY ?? "medium") as "low" | "medium" | "high" | "auto";
  const falModel = process.env.FAL_MODEL ?? FAL_MODELS.MINIMAX_SUBJECT;
  const geminiModel = process.env.GEMINI_IMAGE_MODEL ?? GEMINI_MODELS.PRO;
  const imagenModel = process.env.IMAGEN_MODEL ?? IMAGEN_MODELS.STANDARD;

  const imageTool = new NanoBananaImageTool({
    provider: imageProvider,
    openaiApiKey: openaiKey,
    openaiImageModel,
    openaiQuality,
    falApiKey: falKey,
    falModel,
    togetherApiKey: togetherKey,
    togetherModel: process.env.TOGETHER_IMAGE_MODEL ?? "black-forest-labs/FLUX.1-schnell-Free",
    googleApiKey: googleAiKey,
    googleCloudProject,
    googleCloudLocation,
    model: geminiModel,
    imagenModel,
    mockMode: !hasImageKey, // Auto-enable mock mode if no API key
    aspectRatio: "1:1",
    imageSize: "2K",
  });

  if (hasImageKey) {
    if (imageProvider === "openai") {
      console.log(`Image generation: OpenAI GPT Image 1.5 (best quality, reference photos)`);
      console.log(`  Model: ${openaiImageModel}, Quality: ${openaiQuality}`);
    } else if (imageProvider === "fal") {
      console.log(`Image generation: fal.ai Minimax Subject Reference ($0.01/image)`);
      console.log(`  Model: ${falModel} (supports reference photos)`);
    } else if (imageProvider === "gemini") {
      if (usingVertexAI) {
        console.log(`Image generation: Vertex AI (bypasses free-tier quota bug)`);
        console.log(`  Project: ${googleCloudProject}, Location: ${googleCloudLocation}`);
      }
      const modelLabel = geminiModel === GEMINI_MODELS.PRO
        ? "Gemini 3 Pro Image (best quality, $0.13/image)"
        : "Gemini 2.5 Flash Image (fast, $0.04/image)";
      console.log(`Image generation: ${modelLabel}`);
      console.log(`  Model: ${geminiModel} (supports reference photos)`);
    } else if (imageProvider === "imagen") {
      const priceMap: Record<string, string> = {
        [IMAGEN_MODELS.FAST]: "$0.02/image",
        [IMAGEN_MODELS.STANDARD]: "$0.04/image",
        [IMAGEN_MODELS.ULTRA]: "$0.06/image",
      };
      console.log(`Image generation: Imagen 4 (${priceMap[imagenModel] ?? "paid"})`);
      console.log(`  Model: ${imagenModel}`);
    } else {
      console.log(`Image generation: Together AI (FLUX.1 schnell)`);
    }
  } else {
    console.log(`Image generation: MOCK MODE (no API key found)`);
    console.log(`  Option 1 (recommended): OPENAI_API_KEY=your-key (GPT Image 1.5 — best quality)`);
    console.log(`  Option 2: FAL_KEY=your-key (fal.ai — $0.01/image)`);
    console.log(`  Option 3: GOOGLE_CLOUD_PROJECT=your-project (Vertex AI)`);
  }

  // 4. Configure video generation tool (Kling AI)
  const klingAccessKey = process.env.KLING_ACCESS_KEY;
  const klingSecretKey = process.env.KLING_SECRET_KEY;

  const videoTool = new KlingVideoTool({
    klingAccessKey,
    klingSecretKey,
    mockMode: !klingAccessKey || !klingSecretKey,
    duration: (parseInt(process.env.VIDEO_DURATION ?? "5") as 5 | 10) || 5,
    mode: (process.env.VIDEO_MODE as "std" | "pro") ?? "std",
  });

  if (klingAccessKey && klingSecretKey) {
    console.log(`Video generation: Kling AI (model: kling-v1-6)`);
  } else {
    console.log(`Video generation: MOCK MODE (set KLING_ACCESS_KEY + KLING_SECRET_KEY for real videos)`);
  }

  // 5. Create Gateway (the control plane)
  const gateway = new Gateway({
    llm,
    imageTool,
    videoTool,
    autoApprove: process.env.AUTO_APPROVE === "true",
  });

  // 6. Set up observability (log all events)
  const verbose = process.env.VERBOSE === "true";
  gateway.on("*", (event: { type: string; payload?: unknown }) => {
    if (event.type === "error") {
      console.error(`\n[event:error]`, JSON.stringify(event.payload, null, 2));
    }
    if (event.type === "tool_executed") {
      const p = event.payload as { toolName?: string; success?: boolean; error?: string };
      const status = p.success ? "✅" : "❌";
      console.log(`\n  [tool:${p.toolName}] ${status}${p.error ? ` — ${p.error}` : ""}`);
    }
    if (verbose) {
      console.log(`[event:${event.type}]`, JSON.stringify(event.payload).slice(0, 300));
    }
  });

  // 7. Show loaded personal brand info
  const brandProfile = gateway.brand.getProfile();
  console.log(`Personal brand: ${brandProfile.identity.faceDescription.slice(0, 60)}...`);
  console.log(`LTM facts loaded: ${gateway.memory.size()}`);
  console.log();

  // 8. Start CLI channel adapter
  const cli = new CliAdapter();
  await cli.start(gateway);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
