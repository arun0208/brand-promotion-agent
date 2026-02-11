/**
 * Definitive Google AI Test — v3
 *
 * Tests your API key with:
 *   1. Raw HTTP fetch (bypasses SDK — proves if the key works at all)
 *   2. SDK with correct model names
 *   3. Vertex AI mode (if GOOGLE_CLOUD_PROJECT is set)
 *
 * Run:
 *   GOOGLE_AI_API_KEY=your-key npx tsx test-imagen.ts
 *
 *   # Also test Vertex AI:
 *   GOOGLE_CLOUD_PROJECT=your-project-id npx tsx test-imagen.ts
 */
import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GOOGLE_AI_API_KEY;
const projectId = process.env.GOOGLE_CLOUD_PROJECT;
const location = process.env.GOOGLE_CLOUD_LOCATION ?? "us-central1";

if (!apiKey && !projectId) {
  console.error("Set at least one of:");
  console.error("  GOOGLE_AI_API_KEY=your-key");
  console.error("  GOOGLE_CLOUD_PROJECT=your-project-id");
  process.exit(1);
}

const icon = (v: boolean) => v ? "✅" : "❌";

// ═══════════════════════════════════════════════════════════════════════
// RAW HTTP FETCH — No SDK at all, just native fetch
// ═══════════════════════════════════════════════════════════════════════

async function testRawText(apiVersion: string, model: string): Promise<boolean> {
  const url = `https://generativelanguage.googleapis.com/${apiVersion}/models/${model}:generateContent`;
  console.log(`     URL: ${url}`);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey!,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: "Say hello in one word" }] }],
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      const errMsg = data.error?.message ?? JSON.stringify(data).slice(0, 300);
      console.log(`     ${icon(false)} HTTP ${res.status}: ${errMsg}\n`);
      return false;
    }

    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    console.log(`     ${icon(true)} Response: "${text}"\n`);
    return true;
  } catch (err: any) {
    console.log(`     ${icon(false)} ${err.message}\n`);
    return false;
  }
}

async function testRawImageGen(model: string): Promise<boolean> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  console.log(`     URL: ${url}`);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey!,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: "Generate a simple image of a red circle on white background" }] }],
        generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
        },
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      const errMsg = data.error?.message ?? JSON.stringify(data).slice(0, 300);
      console.log(`     ${icon(false)} HTTP ${res.status}: ${errMsg}\n`);
      return false;
    }

    const parts = data.candidates?.[0]?.content?.parts;
    const hasImage = parts?.some((p: any) => p.inlineData?.data);
    if (hasImage) {
      console.log(`     ${icon(true)} Got image data!\n`);
    } else {
      const text = parts?.find((p: any) => p.text)?.text?.slice(0, 100);
      console.log(`     ⚠️  No image. Text: "${text}"\n`);
    }
    return hasImage ?? false;
  } catch (err: any) {
    console.log(`     ${icon(false)} ${err.message}\n`);
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// SDK TESTS
// ═══════════════════════════════════════════════════════════════════════

async function testSDKText(ai: GoogleGenAI, model: string): Promise<boolean> {
  try {
    const response = await ai.models.generateContent({
      model,
      contents: "Say hello in one word",
    });
    const text = response.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    console.log(`     ${icon(true)} Response: "${text}"\n`);
    return true;
  } catch (err: any) {
    console.log(`     ${icon(false)} ${err.message?.slice(0, 250)}\n`);
    return false;
  }
}

async function testSDKImage(ai: GoogleGenAI, model: string): Promise<boolean> {
  try {
    const response = await ai.models.generateContent({
      model,
      contents: "Generate a simple image of a red circle on white background",
      config: {
        responseModalities: ["TEXT", "IMAGE"],
      },
    });
    const parts = response.candidates?.[0]?.content?.parts;
    const hasImage = parts?.some((p: any) => p.inlineData?.data);
    if (hasImage) {
      console.log(`     ${icon(true)} Got image!\n`);
      return true;
    }
    const text = parts?.find((p: any) => p.text)?.text?.slice(0, 100);
    console.log(`     ⚠️  No image. Text: "${text}"\n`);
    return false;
  } catch (err: any) {
    console.log(`     ${icon(false)} ${err.message?.slice(0, 250)}\n`);
    return false;
  }
}

async function testSDKImagen(ai: GoogleGenAI, model: string): Promise<boolean> {
  try {
    const response = await ai.models.generateImages({
      model,
      prompt: "A red circle on a white background",
      config: { numberOfImages: 1, aspectRatio: "1:1" },
    });
    const images = (response as any).generatedImages;
    if (images?.[0]?.image?.imageBytes) {
      console.log(`     ${icon(true)} Got image!\n`);
      return true;
    }
    console.log(`     ${icon(false)} No image data\n`);
    return false;
  } catch (err: any) {
    console.log(`     ${icon(false)} ${err.message?.slice(0, 250)}\n`);
    return false;
  }
}

// ═══════════════════════════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════════════════════════

async function main() {
  console.log("═══════════════════════════════════════════════════════════");
  console.log("  Google AI — Definitive Test Suite v3");
  console.log("═══════════════════════════════════════════════════════════");
  if (apiKey) console.log(`  API Key:    ${apiKey.slice(0, 8)}...${apiKey.slice(-4)}`);
  if (projectId) console.log(`  Project ID: ${projectId}`);
  console.log("");

  const R: Record<string, boolean> = {};

  // ── PART A: Raw HTTP (no SDK) ────────────────────────────────────
  if (apiKey) {
    console.log("╔══════════════════════════════════════════════════════╗");
    console.log("║  PART A: Raw HTTP (no SDK — pure key test)          ║");
    console.log("╚══════════════════════════════════════════════════════╝\n");

    console.log("  A1. gemini-2.0-flash text (v1beta)");
    R["A1_v1beta_text"] = await testRawText("v1beta", "gemini-2.0-flash");

    console.log("  A2. gemini-2.0-flash text (v1)");
    R["A2_v1_text"] = await testRawText("v1", "gemini-2.0-flash");

    console.log("  A3. gemini-2.5-flash-image (v1beta, image gen — CORRECT model name)");
    R["A3_flash_img"] = await testRawImageGen("gemini-2.5-flash-image");

    console.log("  A4. gemini-3-pro-image-preview (v1beta, image gen — best model)");
    R["A4_pro_img"] = await testRawImageGen("gemini-3-pro-image-preview");
  }

  // ── PART B: SDK with API key ─────────────────────────────────────
  if (apiKey) {
    console.log("╔══════════════════════════════════════════════════════╗");
    console.log("║  PART B: SDK with API Key                           ║");
    console.log("╚══════════════════════════════════════════════════════╝\n");

    const ai = new GoogleGenAI({ apiKey });

    console.log("  B1. SDK → gemini-2.0-flash (text)");
    R["B1_sdk_text"] = await testSDKText(ai, "gemini-2.0-flash");

    console.log("  B2. SDK → gemini-2.5-flash-image (image gen)");
    R["B2_sdk_flash_img"] = await testSDKImage(ai, "gemini-2.5-flash-image");

    console.log("  B3. SDK → gemini-3-pro-image-preview (image gen)");
    R["B3_sdk_pro_img"] = await testSDKImage(ai, "gemini-3-pro-image-preview");

    console.log("  B4. SDK → imagen-4.0-generate-001 (generateImages)");
    R["B4_imagen"] = await testSDKImagen(ai, "imagen-4.0-generate-001");
  }

  // ── PART C: Vertex AI ────────────────────────────────────────────
  if (projectId) {
    console.log("╔══════════════════════════════════════════════════════╗");
    console.log("║  PART C: Vertex AI (project-based billing)          ║");
    console.log("╚══════════════════════════════════════════════════════╝\n");

    const ai = new GoogleGenAI({
      vertexai: true,
      project: projectId,
      location,
    });

    console.log("  C1. Vertex AI → gemini-2.0-flash (text)");
    R["C1_vtx_text"] = await testSDKText(ai, "gemini-2.0-flash");

    console.log("  C2. Vertex AI → gemini-2.5-flash-image (image gen)");
    R["C2_vtx_flash_img"] = await testSDKImage(ai, "gemini-2.5-flash-image");

    console.log("  C3. Vertex AI → gemini-3-pro-image-preview (image gen)");
    R["C3_vtx_pro_img"] = await testSDKImage(ai, "gemini-3-pro-image-preview");

    console.log("  C4. Vertex AI → imagen-4.0-generate-001 (generateImages)");
    R["C4_vtx_imagen"] = await testSDKImagen(ai, "imagen-4.0-generate-001");
  }

  // ── SUMMARY ──────────────────────────────────────────────────────
  console.log("═══════════════════════════════════════════════════════════");
  console.log("  RESULTS");
  console.log("═══════════════════════════════════════════════════════════\n");

  for (const [key, val] of Object.entries(R)) {
    console.log(`  ${key.padEnd(20)} ${icon(val)}`);
  }

  // ── DIAGNOSIS ────────────────────────────────────────────────────
  const anyApiKeyWork = R["A1_v1beta_text"] || R["A2_v1_text"] || R["B1_sdk_text"];
  const anyImageWork = R["A3_flash_img"] || R["A4_pro_img"] || R["B2_sdk_flash_img"] || R["B3_sdk_pro_img"];
  const anyVertexWork = R["C1_vtx_text"] || R["C2_vtx_flash_img"] || R["C3_vtx_pro_img"];
  const anyVertexImage = R["C2_vtx_flash_img"] || R["C3_vtx_pro_img"] || R["C4_vtx_imagen"];

  console.log("\n═══════════════════════════════════════════════════════════");
  console.log("  DIAGNOSIS");
  console.log("═══════════════════════════════════════════════════════════\n");

  if (anyImageWork) {
    console.log("  ✅ IMAGE GENERATION WORKS!");
    const bestModel = R["B3_sdk_pro_img"] || R["A4_pro_img"] ? "gemini-3-pro-image-preview" : "gemini-2.5-flash-image";
    console.log(`  Best model: ${bestModel}`);
    console.log("  Your key is on paid tier. The app should work now.");
    console.log(`\n  To run the app:`);
    console.log(`    GOOGLE_AI_API_KEY=your-key IMAGE_PROVIDER=gemini npx tsx apps/cli/main.ts`);
  } else if (anyVertexImage) {
    console.log("  ✅ VERTEX AI IMAGE GENERATION WORKS!");
    console.log("  Your API key is stuck on free tier, but Vertex AI bypasses it.");
    const bestModel = R["C3_vtx_pro_img"] ? "gemini-3-pro-image-preview" : R["C2_vtx_flash_img"] ? "gemini-2.5-flash-image" : "imagen-4.0-generate-001";
    console.log(`  Best model: ${bestModel}`);
    console.log(`\n  To run the app:`);
    console.log(`    GOOGLE_CLOUD_PROJECT=${projectId} IMAGE_PROVIDER=gemini npx tsx apps/cli/main.ts`);
  } else if (anyApiKeyWork && !anyImageWork) {
    console.log("  ⚠️  Text works but image generation fails.");
    console.log("  Your key has SOME access but image models are blocked.");
    console.log("  This is likely the known Google billing bug.\n");
    console.log("  FIXES:");
    console.log("  1. Create a NEW Google Cloud project + new API key:");
    console.log("     → https://console.cloud.google.com (new project)");
    console.log("     → Enable billing on the new project");
    console.log("     → https://aistudio.google.com/api-keys (new key in new project)");
    console.log("");
    console.log("  2. Use Vertex AI (run 'gcloud auth application-default login' first):");
    console.log("     → GOOGLE_CLOUD_PROJECT=your-project-id npx tsx test-imagen.ts");
  } else {
    console.log("  ❌ NOTHING WORKS — your key is completely stuck on free tier.\n");
    console.log("  FIXES:");
    console.log("  1. Create a BRAND NEW Google Cloud project + API key:");
    console.log("     a. Go to https://console.cloud.google.com");
    console.log("     b. Click 'New Project' → create it");
    console.log("     c. Go to Billing → link billing to the NEW project");
    console.log("     d. Go to https://aistudio.google.com/api-keys");
    console.log("     e. Click 'Create API Key' → select the NEW project");
    console.log("     f. Use that new key\n");
    console.log("  2. Use Vertex AI:");
    console.log("     a. Install gcloud: https://cloud.google.com/sdk/docs/install");
    console.log("     b. gcloud auth application-default login");
    console.log("     c. GOOGLE_CLOUD_PROJECT=your-project npx tsx test-imagen.ts\n");
    console.log("  3. Contact Google Support (P1 case): https://cloud.google.com/support");
  }

  console.log("\n═══════════════════════════════════════════════════════════\n");
}

main();
