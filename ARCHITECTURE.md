# Personal Brand Agent Orchestrator — Architecture

## What Is This?

A **multi-agent system** that automates Instagram content generation for personal brand influencer marketing. You give it a brand + product, and it produces Instagram-ready images featuring your personal brand (your face, style, aesthetic).

**The key insight:** Instead of one monolithic AI doing everything, the system splits the work across three specialized agents — each with a single responsibility — coordinated by a central Gateway.

---

## System Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         YOU (CLI)                               │
│  "Create a post for Nike Air Zoom Pegasus, highlight comfort"   │
└──────────────────────────┬──────────────────────────────────────┘
                           │
                           ▼
┌──────────────────────────────────────────────────────────────────┐
│                      CliAdapter                                  │
│  channels/cli/CliAdapter.ts                                      │
│  • Reads user input (text, /commands, JSON)                      │
│  • Displays agent responses                                      │
│  • Handles tool approval prompts (y/n)                           │
└──────────────────────────┬──────────────────────────────────────┘
                           │ NormalizedMessage
                           ▼
┌──────────────────────────────────────────────────────────────────┐
│                       GATEWAY                                    │
│  core/gateway/Gateway.ts — THE CONTROL PLANE                     │
│                                                                  │
│  ┌─────────┐  ┌──────────┐  ┌─────────────┐  ┌──────────────┐  │
│  │ Safety  │  │ Message  │  │    Session   │  │    Lane      │  │
│  │ Policy  │  │ Router   │  │   Manager    │  │  Executor    │  │
│  └────┬────┘  └────┬─────┘  └──────┬───────┘  └──────┬───────┘  │
│       │            │               │                  │          │
│  1. Check      2. Route to     3. Get/create     4. Serialize   │
│     safety        session        session           per-session   │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │              ORCHESTRATOR AGENT LOOP                      │   │
│  │  core/agents/OrchestratorAgent.ts                         │   │
│  │                                                           │   │
│  │  while (not finished && under step limit) {               │   │
│  │    response = callLLM(messages, tools)                    │   │
│  │    if (response.hasToolCalls) {                           │   │
│  │      for (toolCall of response.toolCalls) {               │   │
│  │        result = gateway.handleToolCall(toolCall) ─────────┼───┤
│  │        messages.push(result)                              │   │
│  │      }                                                    │   │
│  │    } else {                                               │   │
│  │      return response.content  // final answer             │   │
│  │    }                                                      │   │
│  │  }                                                        │   │
│  └──────────────────────────────────────────────────────────┘   │
│                                                                  │
│  ┌─────────────────────────┐  ┌────────────────────────────────┐│
│  │   handleToolCall()      │  │          TOOL ROUTING          ││
│  │   switch (toolName) {   │  │                                ││
│  │                         │  │  "creative_planner"            ││
│  │     "creative_planner"──┼──┼──→ CreativePlannerAgent.plan() ││
│  │                         │  │                                ││
│  │     "nano_banana" ──────┼──┼──→ [approval check]            ││
│  │                         │  │     → ImageGenAgent.generate() ││
│  │     default ────────────┼──┼──→ ToolController.execute()    ││
│  │   }                     │  │                                ││
│  └─────────────────────────┘  └────────────────────────────────┘│
└──────────────────────────────────────────────────────────────────┘
```

---

## The Three Agents

### 1. OrchestratorAgent — "The Creative Director"
**File:** `core/agents/OrchestratorAgent.ts`
**Role:** Decides, routes, and validates. Never creates anything itself.

- Receives a `ContentRequest` (brand, product, highlights)
- **Uses the LLM** to decide: what content type? what approach?
- Calls `creative_planner` tool → gets back a structured image prompt
- Reviews the prompt for quality/brand alignment
- Calls `nano_banana_generate` tool → gets back the generated image
- Summarizes results for the user

**Has tools:** `creative_planner`, `nano_banana_generate`
**Has LLM:** Yes (for reasoning and decision-making)

### 2. CreativePlannerAgent — "The Prompt Engineer"
**File:** `core/agents/CreativePlannerAgent.ts`
**Role:** Takes brand + product context and produces a production-grade image prompt.

- Called by the Orchestrator via the `creative_planner` tool
- **Uses the LLM** with zero tools (only thinks, never acts)
- Injects the personal brand profile (face, style, constraints) into the system prompt
- Searches LongTermMemory for past successes with this brand
- Outputs structured JSON:
  ```json
  {
    "main_prompt": "Detailed comma-separated prompt for AI image gen...",
    "negative_prompt": "blurry, distorted faces, watermarks...",
    "subject": { "face_description", "pose", "emotion", "clothing" },
    "environment": { "setting", "lighting", "background", "props" },
    "camera": { "angle", "shot_type", "lens" },
    "brand_placement": { "product_position", "logo_visibility", "brand_colors" },
    "style": { "aesthetic", "color_grading", "instagram_realism" }
  }
  ```

**Has tools:** None (pure reasoning)
**Has LLM:** Yes (for creative prompt engineering)

### 3. ImageGenAgent — "The Executor"
**File:** `core/agents/ImageGenAgent.ts`
**Role:** Takes a finalized prompt and calls the image generation API. Zero creativity.

- Called by the Orchestrator via the `nano_banana_generate` tool
- Extracts `main_prompt` from the planner's structured JSON
- Passes the clean prompt to `NanoBananaImageTool.execute()`
- Returns the generated image path + metadata

**Has tools:** NanoBananaImageTool (Together AI / Gemini)
**Has LLM:** No (pure executor, no thinking)

---

## Request Flow — Step by Step

Here's exactly what happens when you type:
```
Create a post for Nike Air Zoom Pegasus, highlight comfort and speed
```

### Step 1: CLI Input → NormalizedMessage
`CliAdapter.ts` wraps your text into a `NormalizedMessage`:
```
{ id: "msg_...", text: "Create a post for...", sender: "cli-user", channel: "cli" }
```

### Step 2: Gateway.handleMessage()
The Gateway receives the message and runs it through:

1. **SafetyPolicy.evaluateIncoming()** — Deterministic check for blocked content. No LLM call. If denied, throws immediately.

2. **MessageRouter.route()** — Assigns the message to a session (creates one if new). Returns `{ sessionId }`.

3. **LaneExecutor.submit()** — Queues the work into the session's lane. Lanes serialize work per-session — no two messages for the same session run concurrently. Different sessions run in parallel.

### Step 3: Inside the Lane — Parse & Route
Inside `processInLane()`:

1. **ShortTermMemory** — Appends the user message to the session's transcript.

2. **parseContentRequest()** — Tries to parse as:
   - JSON: `{"brand": "Nike", "product": "Air Zoom", ...}`
   - Slash command: `/generate --brand "Nike" --product "Air Zoom"`
   - Falls back to free-form text (wraps into a minimal ContentRequest)

3. **BrandSafetyPolicy.evaluate()** — Validates the content request against brand rules (no blocked terms, field length limits). Deterministic, no LLM.

### Step 4: OrchestratorAgent.run() — LLM Call #1
The Orchestrator starts its reasoning loop:

**System prompt includes:**
- Its role as Creative Director
- Rules (don't write prompts yourself, use tools)
- The personal brand profile (face, style, constraints) via `PersonalBrandStore.getProfileSummary()`

**User message includes:**
- Brand: Nike
- Product: Air Zoom Pegasus
- Highlights: comfort, speed
- Content type: (decide the best option)

**LLM call #1** → The LLM reasons and decides to call the `creative_planner` tool:
```json
{
  "tool_calls": [{
    "name": "creative_planner",
    "arguments": {
      "brand_name": "Nike",
      "product_name": "Air Zoom Pegasus",
      "product_details": "Running shoe for marathon training",
      "highlights": "comfort, speed",
      "tone": "energetic, aspirational"
    }
  }]
}
```

### Step 5: Gateway Routes → CreativePlannerAgent.plan() — LLM Call #2

The Gateway's `handleToolCall()` switch sees `"creative_planner"` and routes to `this.creativePlanner.plan(call)`.

The Creative Planner:
1. Loads the full personal brand profile into its system prompt
2. Searches LTM: `longTermMemory.searchByTags(["history", "nike"])` for past Nike posts
3. **LLM call #2** — with NO tools (just thinks). Produces the structured JSON prompt.

**Output:** A detailed image generation prompt with `main_prompt`, `negative_prompt`, subject/environment/camera/brand_placement/style breakdowns.

The result goes back to the Orchestrator as a tool result.

### Step 6: OrchestratorAgent Loop Continues — LLM Call #3
The Orchestrator receives the planner's output and makes another LLM call to review it.

**LLM call #3** → Reviews the prompt, decides it's good, calls `nano_banana_generate`:
```json
{
  "tool_calls": [{
    "name": "nano_banana_generate",
    "arguments": {
      "prompt": "{the planner's full JSON output}",
      "aspect_ratio": "4:5",
      "image_size": "2K"
    }
  }]
}
```

### Step 7: Gateway Routes → Approval → ImageGenAgent.generate()

The Gateway's `handleToolCall()` switch sees `"nano_banana_generate"`:

1. **Approval check** — If `AUTO_APPROVE=false` (default):
   - Calls `this.approvalCallback(call, reason)`
   - CliAdapter displays the prompt and asks "Approve? (y/n)"
   - User types `y`

2. Routes to `this.imageGenAgent.generate(call)`

3. **ImageGenAgent** extracts `main_prompt` from the JSON string and calls `NanoBananaImageTool.execute()`.

4. **NanoBananaImageTool** calls the active provider (Together AI or Gemini):
   - Sends the prompt to the API
   - Receives base64 image data
   - Saves as PNG to `storage/output/img_<timestamp>.png`
   - Returns path + metadata

### Step 8: Orchestrator Summarizes — LLM Call #4
The image generation result goes back to the Orchestrator.

**LLM call #4** → Summarizes the results for the user:
```
"I've created an Instagram photo for Nike Air Zoom Pegasus.
The image shows you in a dynamic running pose wearing the Air Zoom Pegasus,
captured at golden hour on a coastal trail. Image saved to storage/output/img_1234.png"
```

### Step 9: Response Flows Back
1. Result stored in ShortTermMemory
2. Gateway sends via `replyHandler` → CliAdapter
3. CliAdapter prints: `🤖 I've created an Instagram photo for Nike...`

---

## How Many LLM Calls Per Request?

| # | Who | Purpose | Has Tools? |
|---|-----|---------|------------|
| 1 | Orchestrator | Analyze request, decide to call planner | Yes |
| 2 | Creative Planner | Generate detailed image prompt | No |
| 3 | Orchestrator | Review planner output, decide to generate | Yes |
| 4 | Orchestrator | Summarize final results for user | Yes |

**Total: 4 LLM calls** per content generation request.
Plus **1 API call** to the image generation provider (Together AI / Gemini).

---

## Memory System

### ShortTermMemory (STM)
**File:** `core/memory/ShortTermMemory.ts`
- Per-session conversation transcript
- In-memory array of `MemoryEntry` objects
- Each entry: `{ role, content, timestamp }`
- Max 200 entries (evicts oldest when full)
- Can export to JSONL for persistence
- Used to build LLM conversation context

### LongTermMemory (LTM)
**File:** `core/memory/LongTermMemory.ts`
- Persistent facts and knowledge (cross-session)
- `Map<string, LongTermFact>` — each fact has `id`, `content`, `tags`, `source`
- Keyword search: scores facts by matching content + tags (tags weighted 2x)
- Tag-based search: find facts by specific tags
- Used by CreativePlannerAgent to recall past brand experience

### PersonalBrandStore
**File:** `core/memory/PersonalBrandStore.ts`
- Bridges `config/personal-brand.yaml` → LongTermMemory
- On startup: converts YAML profile into searchable LTM facts
  - `brand_face` → "Face description: ..."
  - `brand_body` → "Body type: ... Skin tone: ... Hair: ..."
  - `brand_style` → "Preferred angles: ... Clothing: ... Aesthetic: ..."
  - `brand_colors` → "Color palette: ..."
  - `brand_never` → "Never show in images: ..."
  - `brand_always` → "Always include in images: ..."
  - `brand_history_*` → Past successful posts per brand
- Provides `getProfileSummary()` for prompt injection
- Learning: `recordSuccess()` and `recordRejection()` update both profile and LTM

---

## Policy System (Deterministic — No LLM)

| Policy | File | What It Does |
|--------|------|-------------|
| **SafetyPolicy** | `core/policies/SafetyPolicy.ts` | Evaluates incoming messages for blocked patterns |
| **BrandSafetyPolicy** | `core/policies/BrandSafetyPolicy.ts` | Validates ContentRequests (blocked terms, field limits) |
| **ToolPolicy** | `core/policies/ToolPolicy.ts` | Controls which tools are allowed/blocked |
| **MemoryPolicy** | `core/policies/MemoryPolicy.ts` | Validates facts before LTM storage |

All policies are pure functions — no LLM calls, no API calls. They run in microseconds.

---

## Approval Flow

Image generation requires explicit user approval (configurable).

```
Orchestrator calls nano_banana_generate
        │
        ▼
  Gateway.handleToolCall()
        │
        ▼
  AUTO_APPROVE=true? ──yes──→ ImageGenAgent.generate()
        │                            │
        no                           ▼
        │                     NanoBananaImageTool.execute()
        ▼                            │
  approvalCallback(call, reason)     ▼
        │                     Image saved to storage/output/
        ▼
  CliAdapter shows prompt + args
  "Approve? (y/n)"
        │
        ▼
  y → proceed to ImageGenAgent
  n → return error "User denied"
```

**Override:** Set `AUTO_APPROVE=true` to skip approval prompts.

---

## Image Generation — Multi-Provider

**File:** `core/tools/NanoBananaImageTool.ts`

The system supports two image generation providers:

### Together AI (FLUX.1 schnell) — Default
- **Endpoint:** `POST https://api.together.xyz/v1/images/generations`
- **Model:** `black-forest-labs/FLUX.1-schnell-Free`
- **Auth:** `Authorization: Bearer $TOGETHER_API_KEY`
- **Features:** Free tier, fast (~1.8s), supports width/height/steps/negative_prompt
- **Aspect ratio mapping:**
  - `1:1` → 1024x1024 (Instagram feed square)
  - `4:5` → 896x1120 (Instagram portrait)
  - `9:16` → 720x1280 (Stories/Reels)
  - `16:9` → 1280x720 (Landscape)

### Google Gemini — Alternative
- **SDK:** `@google/genai` → `models.generateContent()`
- **Model:** `gemini-2.5-flash-image`
- **Auth:** `GOOGLE_AI_API_KEY`
- **Features:** Multimodal (returns text + image), native aspect ratio support

### Provider Auto-Detection
```
TOGETHER_API_KEY set?  → use Together AI
GOOGLE_AI_API_KEY set? → use Gemini
Neither set?           → mock mode (saves metadata JSON, no real image)
```
**Override:** `IMAGE_PROVIDER=together` or `IMAGE_PROVIDER=gemini`

---

## Lane System (Concurrency Control)

**Files:** `core/lanes/Lane.ts`, `core/lanes/LaneExecutor.ts`

```
Session A ──→ Lane A ──→ [task1] → [task2] → [task3]  (serial)
Session B ──→ Lane B ──→ [task1] → [task2]             (serial)
                    ↑
                    └── Lanes A and B run CONCURRENTLY
```

- One Lane per session
- Tasks within a Lane run serially (prevents race conditions on shared session state)
- Different sessions' Lanes run concurrently
- Simple promise queue implementation

---

## LLM Fallback Chain

**File:** `runtime/llm/ModelFallback.ts`

```
Request → Groq llama-3.3-70b-versatile
            │
            ├── success → return
            └── fail → retry once
                          │
                          └── fail → Groq llama-3.1-8b-instant
                                      │
                                      ├── success → return
                                      └── fail → GPT-4o
                                                  │
                                                  ├── success → return
                                                  └── fail → GPT-4o-mini
                                                              │
                                                              └── fail → throw "All models failed"
```

Each model gets `maxRetries + 1` attempts before falling to the next. Supports mixing providers (Groq + OpenAI) in the same chain.

---

## Directory Structure

```
personal-brand-agent-orchestrator/
├── apps/
│   └── cli/
│       └── main.ts                    # Bootstrap — wires everything together
├── channels/
│   ├── ChannelAdapter.ts              # Interface for I/O adapters
│   └── cli/
│       └── CliAdapter.ts              # Terminal I/O, slash commands, approval
├── config/
│   ├── personal-brand.yaml            # Your face, style, constraints (seeds LTM)
│   ├── models.yaml                    # LLM model definitions
│   ├── runtime.yaml                   # Agent, memory, safety settings
│   └── tools.yaml                     # Tool policies and provider config
├── core/
│   ├── types.ts                       # All shared TypeScript types
│   ├── agents/
│   │   ├── OrchestratorAgent.ts       # Creative Director (LLM + tools)
│   │   ├── CreativePlannerAgent.ts    # Prompt Engineer (LLM, no tools)
│   │   ├── ImageGenAgent.ts           # Executor (no LLM, just tool)
│   │   ├── AgentRunner.ts             # Base reasoning loop (max 20 steps)
│   │   ├── AgentState.ts              # Step tracking, limits
│   │   └── AgentResult.ts             # Result builder
│   ├── gateway/
│   │   ├── Gateway.ts                 # THE control plane — everything passes through
│   │   ├── MessageRouter.ts           # Message → session routing
│   │   └── ToolController.ts          # Tool policy + registry bridge
│   ├── lanes/
│   │   ├── Lane.ts                    # Per-session serial queue
│   │   └── LaneExecutor.ts            # Lane manager
│   ├── memory/
│   │   ├── ShortTermMemory.ts         # Per-session transcript (JSONL)
│   │   ├── LongTermMemory.ts          # Persistent facts (Map)
│   │   └── PersonalBrandStore.ts      # YAML → LTM bridge
│   ├── policies/
│   │   ├── SafetyPolicy.ts            # Incoming message safety
│   │   ├── BrandSafetyPolicy.ts       # Content request validation
│   │   ├── ToolPolicy.ts              # Tool allow/block rules
│   │   └── MemoryPolicy.ts            # LTM storage validation
│   └── tools/
│       ├── NanoBananaImageTool.ts      # Multi-provider image gen (Together/Gemini)
│       ├── ToolRegistry.ts             # Tool registration + lookup
│       └── ToolTypes.ts                # Tool interface
├── runtime/
│   ├── llm/
│   │   ├── LLMClient.ts               # LLM interface
│   │   ├── OpenAIClient.ts            # OpenAI SDK adapter
│   │   ├── GroqClient.ts              # Groq SDK adapter
│   │   ├── ClientFactory.ts           # Provider → client factory
│   │   └── ModelFallback.ts           # Cascading fallback chain
│   └── prompts/
│       ├── PromptBuilder.ts            # Loads .md prompt files
│       ├── system.md                   # Base system prompt
│       ├── orchestrator.md             # Orchestrator persona
│       ├── creative-planner.md         # Planner persona
│       └── image-gen.md                # Image gen persona
├── storage/
│   └── output/                         # Generated images land here
├── package.json
└── tsconfig.json
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `GROQ_API_KEY` | One of these | Groq LLM provider |
| `OPENAI_API_KEY` | required | OpenAI LLM provider |
| `TOGETHER_API_KEY` | Optional | Together AI image gen (preferred, free) |
| `GOOGLE_AI_API_KEY` | Optional | Gemini image gen (alternative) |
| `IMAGE_PROVIDER` | Optional | Force provider: `together` or `gemini` |
| `TOGETHER_IMAGE_MODEL` | Optional | Override Together model name |
| `GEMINI_IMAGE_MODEL` | Optional | Override Gemini model name |
| `AUTO_APPROVE` | Optional | `true` to skip image gen approval |
| `VERBOSE` | Optional | `true` for detailed event logging |

---

## Input Formats

The system accepts three input formats:

### 1. Natural Language (Free-form)
```
Create a post for Nike Air Zoom Pegasus highlighting comfort and speed
```

### 2. JSON
```json
{
  "brand": "Nike",
  "product": "Air Zoom Pegasus",
  "details": "Premium running shoe for marathon training",
  "highlights": ["comfort", "speed", "marathon-ready"],
  "campaign_goal": "Marathon season launch",
  "tone": "energetic"
}
```

### 3. Slash Command
```
/generate --brand "Nike" --product "Air Zoom Pegasus" --highlights "comfort, speed" --goal "marathon launch"
```

---

## Design Principles

1. **Single Responsibility** — Each agent does one thing. The Orchestrator decides, the Planner creates prompts, the Executor generates images.

2. **Gateway as Control Plane** — All tool calls, policy checks, and routing go through the Gateway. Agents never talk to each other directly.

3. **Tool-Mediated Communication** — Agents communicate through tool calls, not direct function calls. The Orchestrator calls `creative_planner` as a tool, the Gateway intercepts and routes to CreativePlannerAgent.

4. **Deterministic Policies** — Safety, brand, tool, and memory policies are pure functions. No LLM calls, predictable behavior, microsecond execution.

5. **Memory Separation** — STM (per-session, ephemeral) vs LTM (cross-session, persistent). Personal brand profile seeds LTM at startup and evolves from usage feedback.

6. **Provider Agnostic** — Both LLM (Groq/OpenAI) and image gen (Together AI/Gemini) are swappable via env vars. Fallback chains handle provider failures gracefully.

7. **Lane Serialization** — One lane per session prevents race conditions. Different sessions run concurrently.
