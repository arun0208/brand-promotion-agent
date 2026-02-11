# How It Works — Personal Brand Agent Orchestrator

A multi-agent system that generates Instagram influencer content. You upload your photo, tell it about a brand, and it creates a promotional image of **you** with that product.

---

## The Big Picture

```
You (CLI)
  │
  ├─ Upload your photo once (remembered forever)
  │
  ├─ Type: "Create a post for Nike Air Zoom Pegasus, highlight comfort and speed"
  │
  ▼
Three AI agents work together:
  1. Brand Researcher    → learns about Nike/Pegasus
  2. Creative Planner    → writes a detailed image prompt
  3. Image Generator     → creates the actual image of YOU with the product
  │
  ▼
Image saved to storage/output/ → shown to you
```

---

## The Three Agents

Think of it like a creative agency with three people:

### 1. Orchestrator — The Creative Director

- **Job:** Decides what to do and in what order
- **Doesn't:** Write prompts or generate images
- **Does:** Call the other two agents, review their work, present the final result

The Orchestrator is the brain. It reads your request, figures out the steps, and delegates to the specialists. If the Planner's output looks off, the Orchestrator can ask for a revision.

### 2. Creative Planner — The Prompt Engineer

- **Job:** Turn your request into a detailed image generation prompt
- **Doesn't:** Call any APIs or generate images
- **Does:** Think about composition, lighting, camera angle, product placement, your pose

The Planner knows your personal brand (face, style, color palette) from the config file. When a reference photo is available, it focuses on the **scene** (environment, product placement, lighting) instead of describing your face — because the photo handles that.

Its output is a structured JSON:

```
{
  "main_prompt": "Using the person from the reference photo, casual athletic pose...",
  "negative_prompt": "blurry, distorted faces, text overlays...",
  "subject": { pose, emotion, clothing },
  "environment": { setting, lighting, background, props },
  "camera": { angle, shot_type, lens },
  "brand_placement": { product_position, logo_visibility },
  "style": { aesthetic, color_grading }
}
```

### 3. Image Generator — The Executor

- **Job:** Take the prompt and actually create the image
- **Doesn't:** Think or reason about what to create
- **Does:** Call the image API (Gemini) with the prompt + your reference photo

When your reference photo is available, it sends both the photo and the prompt to Gemini as a multi-part request:
```
[your photo as base64] + [text: "Using the person in this photo, generate..."]
```

This is how Gemini creates an image that looks like **you**.

---

## The Flow Step by Step

Here's what happens when you type a prompt:

```
Step 1: You type your request
         "Create a post for Nike Air Zoom Pegasus"
              │
Step 2: CLI asks about your reference photo
         "Use existing photo 'me.jpg'? (yes/new/skip)"
              │
Step 3: Gateway receives your message
         ├─ Safety check (is the message okay?)
         ├─ Brand safety check (no blocked terms?)
         ├─ Finds/creates your session
         └─ Injects your active reference photo
              │
Step 4: Orchestrator starts thinking (LLM call #1)
         "I need to research Nike first"
         → Calls brand_research tool
              │
Step 5: Brand Research runs (LLM call #2)
         Returns: Nike's visual identity, target audience,
         brand colors (orange/black), Pegasus features, etc.
              │
Step 6: Orchestrator continues (LLM call #3)
         "Good research. Now I'll send this to the Planner"
         → Calls creative_planner tool
              │
Step 7: Creative Planner runs (LLM call #4)
         Knows your face, style, and brand constraints.
         Returns: Detailed image prompt JSON
              │
Step 8: Orchestrator reviews (LLM call #5)
         "Looks good. Time to generate the image"
         → Calls nano_banana_generate tool
              │
Step 9: You approve the generation
         "Approve? (y/n)" → y
              │
Step 10: Image Generator runs
          Sends to Gemini: [your photo] + [prompt text]
          Gemini returns: a new image of you with Pegasus
              │
Step 11: Image saved to storage/output/
          Orchestrator summarizes the result (LLM call #6)
              │
Step 12: You see the result
          "Image generated! Saved to storage/output/img_12345.png"
```

**Total: 6 LLM calls + 1 image API call per generation.**

---

## The Gateway — Air Traffic Control

The Gateway is the central hub. Everything passes through it:

```
                    ┌──────────────────────┐
                    │       Gateway         │
                    │   (Control Plane)     │
                    ├──────────────────────┤
 User message ───> │  Safety Policy        │
                    │  Session Manager      │
                    │  Lane Executor        │
                    │  Tool Router          │───> brand_research
                    │  Approval Gate        │───> creative_planner
                    │  Event Emitter        │───> nano_banana_generate
                    └──────────────────────┘
```

Key responsibilities:
- **Routes messages** to the right session
- **Enforces policies** (safety, brand safety, tool approval)
- **Routes tool calls** from the Orchestrator to the right agent/tool
- **Handles approval** — you must approve before an image is generated
- **Injects context** — attaches your reference photo to every request

---

## Memory System

### Long-Term Memory (shared, lives forever)

Stores facts about you and your brand. Loaded from `config/personal-brand.yaml` on startup:

```
[personal-brand, identity, face]  → "Young South Asian male, sharp jawline..."
[personal-brand, style]           → "casual modern, fitted t-shirts..."
[personal-brand, colors]          → "deep navy, crisp white, earth tones"
[user-photo, reference, active]   → "User reference photo: me.jpg (image/jpeg)"
```

All agents can search these facts to inform their decisions.

### Short-Term Memory (per session, conversation history)

Keeps the last 200 messages in your conversation. Gives agents context about what you've been asking for.

### Photo Store (persists on disk)

Your reference photos live in `storage/photos/`. The Photo Store:
- Copies your photo to `storage/photos/photo_<timestamp>.jpg`
- Tracks which photo is "active" (most recent by default)
- Survives restarts by scanning the disk on startup
- Provides base64 encoding when Gemini needs it

---

## How Agents Talk to Each Other

Agents **don't** talk directly. They communicate through **tool calls** mediated by the Gateway:

```
Orchestrator                Gateway                 Planner/ImageGen
    │                          │                         │
    ├── "call brand_research"──>│                         │
    │                          ├── BrandResearchTool ────>│
    │                          │<── research results ─────┤
    │<── results ──────────────┤                         │
    │                          │                         │
    ├── "call creative_planner">│                         │
    │                          ├── CreativePlanner ──────>│
    │                          │<── image prompt JSON ────┤
    │<── prompt ───────────────┤                         │
    │                          │                         │
    ├── "call nano_banana"────>│                         │
    │                          ├── [approval check] ─────>│ (you approve)
    │                          ├── ImageGenAgent ────────>│
    │                          │<── generated image ──────┤
    │<── result ───────────────┤                         │
```

This pattern means:
- The Gateway controls all routing
- The Gateway enforces approval before image generation
- Agents can be swapped without touching other agents
- Everything is logged via events

---

## Policies & Safety

Three layers of protection:

| Policy | What it does | When it runs |
|--------|-------------|--------------|
| **Safety Policy** | Checks incoming messages for abuse | Before processing any message |
| **Brand Safety Policy** | Blocks terms like "violence", "nudity", etc. | Before running agents on content requests |
| **Tool Policy** | Controls which tools need approval | Before each tool execution |

Tool approval levels:
- `brand_research` → **Auto-approved** (just asks the LLM a question)
- `creative_planner` → **Auto-approved** (just thinks, no side effects)
- `nano_banana_generate` → **Requires your approval** (costs money, calls API)

---

## Sessions & Lanes

**Sessions** track your conversation. Each unique user gets their own session with its own short-term memory, but all sessions share the same long-term memory.

**Lanes** serialize requests within a session. If you send two messages quickly, they process one at a time (no race conditions). Different users' sessions run in parallel.

```
Session: "cli:user-1"  ──> Lane 1: [msg1] → [msg2] → [msg3]  (serial)
Session: "cli:user-2"  ──> Lane 2: [msg1] → [msg2]            (serial)
                                ↕ parallel ↕
```

---

## LLM Fallback Chain

The system tries multiple LLM models in order. If one fails, it tries the next:

```
Groq llama-3.3-70b  →  Groq llama-3.1-8b  →  OpenAI gpt-4o  →  OpenAI gpt-4o-mini
       (fast)              (smaller)            (powerful)          (cheap)
```

Each model gets 1 retry before moving to the next. If all fail, the request errors out.

---

## Image Generation Providers

The system supports multiple image providers through `NanoBananaImageTool`:

| Provider | Model | Reference Photo? | Detection |
|----------|-------|-------------------|-----------|
| **Gemini (Vertex AI)** | gemini-3-pro-image-preview | Yes (multi-part content) | `GOOGLE_CLOUD_PROJECT` set |
| **Gemini (API Key)** | gemini-3-pro-image-preview | Yes (multi-part content) | `GOOGLE_AI_API_KEY` set |
| **Imagen 4** | imagen-4.0-generate-001 | No (text-to-image only) | `IMAGE_PROVIDER=imagen` |
| **Together AI** | FLUX.1 schnell | No (ignored) | `TOGETHER_API_KEY` set |
| **Mock** | — | Saved in metadata | No API keys set |

Provider is auto-detected from environment variables:
```
GOOGLE_CLOUD_PROJECT exists?  →  Use Vertex AI + Gemini (recommended)
GOOGLE_AI_API_KEY exists?     →  Use Gemini via API key
TOGETHER_API_KEY exists?      →  Use Together AI
Neither?                      →  Mock mode (testing)
```

Override with: `IMAGE_PROVIDER=gemini` or `IMAGE_PROVIDER=imagen`

**Note on Vertex AI:** Google has a known bug where API keys created before billing was enabled get stuck on free-tier quotas. If your API key returns `free_tier_requests limit: 0`, use Vertex AI mode instead — it uses Application Default Credentials and bypasses this bug entirely.

---

## CLI Commands

```
Content Generation:
  /generate --brand "X" --product "Y" --highlights "a, b"
  Or just type naturally: "Create a Nike Pegasus post"

Reference Photo:
  /photo upload <path>   — Upload your photo
  /photo show            — See active photo info
  /photo list            — List all stored photos
  /photo set <id>        — Switch active photo

Profile & Memory:
  /profile               — Your brand profile
  /history               — Past generations
  /memory [n]            — Recent conversation entries
  /facts                 — All stored facts

System:
  /status                — System stats
  /help                  — Show commands
  exit                   — Quit
```

---

## Project Structure

```
personal-brand-agent-orchestrator/
│
├── apps/cli/main.ts              ← Entry point (bootstraps everything)
│
├── channels/
│   ├── ChannelAdapter.ts         ← Interface for I/O channels
│   └── cli/CliAdapter.ts         ← Terminal adapter (readline)
│
├── core/
│   ├── types.ts                  ← All shared TypeScript types
│   │
│   ├── gateway/
│   │   ├── Gateway.ts            ← Control plane (heart of the system)
│   │   ├── MessageRouter.ts      ← Routes messages to sessions
│   │   └── ToolController.ts     ← Executes tools with policy checks
│   │
│   ├── agents/
│   │   ├── OrchestratorAgent.ts  ← Creative Director (decides + routes)
│   │   ├── CreativePlannerAgent.ts ← Prompt Engineer (writes prompts)
│   │   └── ImageGenAgent.ts      ← Executor (calls image API)
│   │
│   ├── tools/
│   │   ├── ToolRegistry.ts       ← Tool name → implementation map
│   │   ├── NanoBananaImageTool.ts ← Multi-provider image generation
│   │   └── BrandResearchTool.ts  ← LLM-powered brand research
│   │
│   ├── memory/
│   │   ├── LongTermMemory.ts     ← Fact store (searchable, shared)
│   │   ├── ShortTermMemory.ts    ← Conversation transcript (per session)
│   │   ├── PersonalBrandStore.ts ← Loads brand profile → LTM
│   │   └── PhotoStore.ts         ← Reference photo management
│   │
│   ├── policies/
│   │   ├── SafetyPolicy.ts       ← Message-level safety
│   │   ├── BrandSafetyPolicy.ts  ← Content-level brand safety
│   │   └── ToolPolicy.ts         ← Tool approval control
│   │
│   ├── sessions/
│   │   ├── Session.ts            ← Per-user session state
│   │   └── SessionManager.ts     ← Session lifecycle
│   │
│   └── lanes/
│       ├── Lane.ts               ← Serial task queue
│       └── LaneExecutor.ts       ← Per-session lane management
│
├── runtime/
│   ├── llm/
│   │   ├── ModelFallback.ts      ← Try models in order until success
│   │   ├── ClientFactory.ts      ← Create LLM client by provider
│   │   ├── OpenAIClient.ts       ← OpenAI/GPT adapter
│   │   └── GroqClient.ts         ← Groq/Llama adapter
│   │
│   └── prompts/
│       └── PromptBuilder.ts      ← Prompt assembly utilities
│
├── config/
│   ├── personal-brand.yaml       ← Your face, style, constraints
│   ├── models.yaml               ← LLM model definitions
│   ├── runtime.yaml              ← System settings
│   └── tools.yaml                ← Tool policies
│
└── storage/
    ├── photos/                   ← Your reference photos (persistent)
    └── output/                   ← Generated images
```

---

## Environment Variables

```bash
# LLM (at least one required)
GROQ_API_KEY=...           # Groq (fast, free tier)
OPENAI_API_KEY=...         # OpenAI (powerful, paid)

# Image Generation — pick ONE approach:

# Option A: Vertex AI (RECOMMENDED — bypasses free-tier quota bugs)
GOOGLE_CLOUD_PROJECT=...   # Your Google Cloud project ID
GOOGLE_CLOUD_LOCATION=...  # Default: us-central1
# Requires: gcloud auth application-default login

# Option B: API Key (simpler, but may hit free-tier quota bug)
GOOGLE_AI_API_KEY=...      # From https://aistudio.google.com/api-keys

# Option C: Together AI (free, no reference photo support)
TOGETHER_API_KEY=...       # Together AI FLUX.1

# Optional
IMAGE_PROVIDER=gemini      # Force provider: gemini, imagen, or together
GEMINI_IMAGE_MODEL=...     # Default: gemini-3-pro-image-preview
IMAGEN_MODEL=...           # Default: imagen-4.0-generate-001
AUTO_APPROVE=true          # Skip approval prompts
VERBOSE=true               # Log everything
```

---

## Running

```bash
# Install
npm install

# Build
npm run build

# Run (dev mode with tsx)
npm run dev

# Run (built)
node dist/apps/cli/main.js
```

On startup you'll see which providers are active and whether a reference photo is loaded. Then just start typing.
