# Personal Brand Agent Orchestrator — Implementation Plan

## Overview
Build a multi-agent system for automated Instagram content generation, following OpenClaw's architecture exactly. The system takes brand/product details as input and produces AI-generated Instagram-ready images featuring the user's personal brand.

## Architecture

```
[ CLI ]
    ↓
Channel Adapter (CliAdapter)
    ↓
Gateway (control plane — policy, routing, events)
    ↓
Session (STM + LTM references)
    ↓
Lane (serialized per-session)
    ↓
Orchestrator Agent (Creative Director — routes, validates, decides)
    /                    \
Creative Planner Agent    Image Generation Agent
(prompt engineering)      (Nano Banana API calls)
    \                    /
    Memory System (STM: JSONL, LTM: Map + config seed)
    ↓
Approval Layer (interactive, configurable auto-approve)
    ↓
Final Asset Output (saved images + metadata)
```

## Directory Structure

```
personal-brand-agent-orchestrator/
├── apps/cli/main.ts                     # Bootstrap — wires everything
├── core/
│   ├── types.ts                         # All shared types (extends OpenClaw types)
│   ├── gateway/
│   │   ├── Gateway.ts                   # Control plane — message handling, routing
│   │   ├── MessageRouter.ts             # Routes to sessions
│   │   └── ToolController.ts            # Mediates tool execution + approval
│   ├── agents/
│   │   ├── AgentRunner.ts               # Base reasoning loop (from OpenClaw)
│   │   ├── AgentState.ts                # Step tracking
│   │   ├── AgentResult.ts               # Result formatting
│   │   ├── OrchestratorAgent.ts         # Creative Director — routes between agents
│   │   ├── CreativePlannerAgent.ts      # Analyzes brand + user → produces image prompt
│   │   └── ImageGenAgent.ts             # Calls Nano Banana API, returns assets
│   ├── memory/
│   │   ├── ShortTermMemory.ts           # Per-session (brand, product, campaign)
│   │   ├── LongTermMemory.ts            # Persistent (face, style, history)
│   │   └── PersonalBrandStore.ts        # Seed loader + LTM extension for brand data
│   ├── sessions/
│   │   ├── Session.ts                   # Conversation context
│   │   └── SessionManager.ts            # Create/retrieve sessions
│   ├── lanes/
│   │   ├── Lane.ts                      # Per-session task queue
│   │   └── LaneExecutor.ts              # Manages all lanes
│   ├── policies/
│   │   ├── SafetyPolicy.ts              # Message validation
│   │   ├── ToolPolicy.ts                # Tool execution rules
│   │   ├── MemoryPolicy.ts              # Memory storage rules
│   │   └── BrandSafetyPolicy.ts         # Brand-specific content guardrails
│   └── tools/
│       ├── ToolRegistry.ts              # Tool registration
│       ├── ToolTypes.ts                 # Tool interfaces
│       └── NanoBananaImageTool.ts       # Image generation tool (placeholder API)
├── runtime/
│   ├── llm/
│   │   ├── LLMClient.ts                # Provider interface
│   │   ├── ClientFactory.ts            # Creates clients by provider
│   │   ├── OpenAIClient.ts             # OpenAI wrapper
│   │   ├── GroqClient.ts               # Groq wrapper
│   │   └── ModelFallback.ts            # Cascading fallback
│   └── prompts/
│       ├── PromptBuilder.ts            # Base prompt assembly
│       ├── system.md                   # System instructions
│       ├── orchestrator.md             # Orchestrator persona
│       ├── creative-planner.md         # Creative planner persona
│       └── image-gen.md                # Image gen agent instructions
├── channels/
│   ├── ChannelAdapter.ts               # Base interface
│   └── cli/CliAdapter.ts               # CLI interface with slash commands
├── storage/
│   └── output/                         # Generated images saved here
├── config/
│   ├── models.yaml                     # LLM model definitions
│   ├── runtime.yaml                    # Agent, memory, safety settings
│   ├── tools.yaml                      # Tool policies
│   └── personal-brand.yaml             # Seed: face, style, preferences
├── package.json
└── tsconfig.json
```

## Implementation Phases

### Phase 1: Foundation (Core Infrastructure)
Files to create:
1. **package.json** — Dependencies: openai, groq-sdk, better-sqlite3, js-yaml, uuid, node-fetch
2. **tsconfig.json** — TypeScript config with path aliases matching OpenClaw
3. **core/types.ts** — All shared types. Extends OpenClaw types with:
   - `ContentRequest` (brand, product, highlights, campaign goal, content type)
   - `ImagePrompt` (detailed structured prompt for image gen)
   - `GeneratedAsset` (image URL/path, metadata, prompt used)
   - `PersonalBrandProfile` (face features, style prefs, color palette, avoid list)
   - `ContentType` = "photo" | "reel" | "carousel"
   - `ApprovalStatus` = "pending" | "approved" | "rejected" | "auto-approved"

### Phase 2: Memory System
4. **core/memory/ShortTermMemory.ts** — Direct from OpenClaw. Per-session: brand, product, campaign context
5. **core/memory/LongTermMemory.ts** — Direct from OpenClaw. Persistent facts with keyword search
6. **core/memory/PersonalBrandStore.ts** — NEW. Loads `personal-brand.yaml` seed into LTM on startup. Provides typed access to face description, style preferences, color palette, avoid list. Updates LTM when user provides feedback on generated content.
7. **config/personal-brand.yaml** — Seed file with structure:
   ```yaml
   identity:
     face_description: "..."
     body_type: "..."
     skin_tone: "..."
     hair: "..."
   style:
     preferred_angles: [...]
     clothing_style: "..."
     color_palette: [...]
     aesthetic: "..."
   constraints:
     never_show: [...]
     always_include: [...]
   history:
     successful_posts: []
   ```

### Phase 3: Policies & Safety
8. **core/policies/SafetyPolicy.ts** — From OpenClaw (message length, rate limiting)
9. **core/policies/ToolPolicy.ts** — From OpenClaw (allow/deny lists)
10. **core/policies/MemoryPolicy.ts** — From OpenClaw (block sensitive data)
11. **core/policies/BrandSafetyPolicy.ts** — NEW. Validates content requests against brand guidelines. Blocks inappropriate combinations. Checks brand name validity.

### Phase 4: Session & Lane Infrastructure
12. **core/sessions/Session.ts** — From OpenClaw
13. **core/sessions/SessionManager.ts** — From OpenClaw
14. **core/lanes/Lane.ts** — From OpenClaw
15. **core/lanes/LaneExecutor.ts** — From OpenClaw

### Phase 5: LLM Runtime
16. **runtime/llm/LLMClient.ts** — Interface from OpenClaw
17. **runtime/llm/ClientFactory.ts** — From OpenClaw
18. **runtime/llm/OpenAIClient.ts** — From OpenClaw
19. **runtime/llm/GroqClient.ts** — From OpenClaw
20. **runtime/llm/ModelFallback.ts** — From OpenClaw

### Phase 6: Tools
21. **core/tools/ToolRegistry.ts** — From OpenClaw
22. **core/tools/ToolTypes.ts** — From OpenClaw
23. **core/tools/NanoBananaImageTool.ts** — NEW. Placeholder API client with:
    - `generate(prompt: string, options: ImageGenOptions): Promise<GeneratedAsset>`
    - Configurable endpoint, API key, model params
    - Mock mode for testing (returns placeholder image paths)
    - Structured as an OpenClaw Tool (definition + execute)

### Phase 7: Agents (The Heart)
24. **core/agents/AgentRunner.ts** — Base from OpenClaw
25. **core/agents/AgentState.ts** — From OpenClaw
26. **core/agents/AgentResult.ts** — From OpenClaw
27. **core/agents/OrchestratorAgent.ts** — NEW. The Creative Director:
    - Receives ContentRequest from Gateway
    - Decides content type (photo/reel/carousel)
    - Loads personal brand from LTM
    - Calls CreativePlannerAgent to produce prompt
    - Presents prompt for user approval (if approval enabled)
    - Sends approved prompt to ImageGenAgent
    - Returns final assets
    - Does NOT generate images or write prompts itself
28. **core/agents/CreativePlannerAgent.ts** — NEW. The Prompt Engineer:
    - Receives brand + product + personal brand profile
    - Uses LLM to reason about optimal visual composition
    - Outputs a structured, production-grade ImagePrompt including:
      - Face description, pose, emotion
      - Environment/background
      - Camera angle, lighting
      - Brand/product placement
      - Instagram realism constraints
      - Negative prompt (what to avoid)
    - Never calls APIs
29. **core/agents/ImageGenAgent.ts** — NEW. The Executor:
    - Receives finalized ImagePrompt
    - Calls NanoBananaImageTool
    - Returns GeneratedAsset with metadata
    - No creativity, no thinking — pure execution

### Phase 8: Prompt Templates
30. **runtime/prompts/PromptBuilder.ts** — Extended from OpenClaw to support agent-specific prompts
31. **runtime/prompts/system.md** — System-level instructions
32. **runtime/prompts/orchestrator.md** — Orchestrator persona: "You are a Creative Director..."
33. **runtime/prompts/creative-planner.md** — Planner persona with detailed instructions for image prompt creation
34. **runtime/prompts/image-gen.md** — Image gen agent instructions

### Phase 9: Gateway
35. **core/gateway/Gateway.ts** — Extended from OpenClaw:
    - Parses ContentRequest from user input
    - Loads personal brand into session context
    - Routes to OrchestratorAgent instead of generic AgentRunner
    - Handles approval flow (interactive prompt or auto-approve based on config)
    - Saves generated assets to storage/output/
    - Updates LTM with campaign results on approval
36. **core/gateway/MessageRouter.ts** — From OpenClaw
37. **core/gateway/ToolController.ts** — From OpenClaw with approval callback

### Phase 10: Channel & CLI
38. **channels/ChannelAdapter.ts** — Interface from OpenClaw
39. **channels/cli/CliAdapter.ts** — Extended with Instagram-specific commands:
    - `/generate` — Start new content generation
    - `/brand <name>` — Set brand for current session
    - `/profile` — Show personal brand profile
    - `/history` — Show past generations
    - `/approve` / `/reject` — Approve/reject pending generation
    - `/memory [n]` — Show recent memory
    - `/facts` — Show long-term facts
    - `/status` — Session stats
    - Standard input also works (free-form request)

### Phase 11: Config & Bootstrap
40. **config/models.yaml** — LLM model definitions
41. **config/runtime.yaml** — Runtime settings including approval mode
42. **config/tools.yaml** — Tool policies
43. **apps/cli/main.ts** — Bootstrap:
    - Load config
    - Build LLM fallback chain
    - Create Gateway
    - Register NanoBananaImageTool
    - Load personal brand seed into LTM
    - Start CLI adapter

## Key Design Decisions

1. **Three agents, not one** — Separation of concerns: Orchestrator routes, Planner creates, Executor runs. This prevents prompt pollution and makes each agent focused.

2. **Orchestrator calls agents via tool calls** — The Orchestrator doesn't import other agents directly. It calls them through the tool system, which means the Gateway mediates everything (policy, logging, approval).

3. **Personal brand as LTM seed** — The YAML config loads into LongTermMemory at startup. This means the planner agent accesses brand data the same way it accesses any memory — through the standard `search()` API. No special-casing.

4. **Approval as a gateway concern** — Approval happens in the Gateway, not in agents. Agents propose; the Gateway + user decide. This matches OpenClaw's philosophy.

5. **Image gen as a tool** — NanoBanana is registered as a Tool, not called directly by agents. This means ToolPolicy and ToolController mediate all image generation calls.

6. **Config file + learning** — Start with personal-brand.yaml seed, then evolve through usage. When user approves content, the system learns what works. When they reject, it learns what doesn't.

## Implementation Order

Build in dependency order — each phase can be tested independently:

1. Phase 1 (Foundation) → `npm install && tsc` works
2. Phase 2 (Memory) → Unit testable
3. Phase 3 (Policies) → Unit testable
4. Phase 4 (Sessions/Lanes) → Unit testable
5. Phase 5 (LLM Runtime) → Can call LLM
6. Phase 6 (Tools) → Mock image gen works
7. Phase 7 (Agents) → Full agent loop works
8. Phase 8 (Prompts) → Agent personas defined
9. Phase 9 (Gateway) → End-to-end flow
10. Phase 10 (CLI) → User can interact
11. Phase 11 (Config/Bootstrap) → Production-ready
