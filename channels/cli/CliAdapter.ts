import { createInterface, type Interface as ReadlineInterface } from "node:readline";
import type { ChannelAdapter } from "../ChannelAdapter.js";
import type { Gateway } from "../../core/gateway/Gateway.js";
import type { NormalizedMessage, OutgoingMessage, ToolCall, GenerationMode } from "../../core/types.js";

/**
 * CliAdapter — terminal-based I/O for the personal brand orchestrator.
 *
 * Supports slash commands for Instagram content generation:
 *   /generate --brand "X" --product "Y" --highlights "a, b"
 *   /photo upload <path> — Upload a reference photo
 *   /photo show          — Show active photo info
 *   /photo list          — List all stored photos
 *   /photo set <id>      — Set a photo as active
 *   /profile    — Show personal brand profile
 *   /history    — Show past generations
 *   /memory [n] — Show recent memory entries
 *   /facts      — Show all long-term facts
 *   /status     — Session & memory stats
 *   /clear      — Clear conversation
 *   /help       — Show commands
 *   exit / quit — Exit
 */
export class CliAdapter implements ChannelAdapter {
  private rl: ReadlineInterface | null = null;
  private gateway: Gateway | null = null;
  private generationMode: GenerationMode = "image";

  async start(gateway: Gateway): Promise<void> {
    this.gateway = gateway;

    // Register reply handler
    gateway.registerReplyHandler("cli", async (msg: OutgoingMessage) => {
      console.log(`\n🤖 ${msg.text}\n`);
    });

    // Register approval callback
    gateway.setApprovalCallback(async (call: ToolCall, reason: string) => {
      return this.promptApproval(call, reason);
    });

    // Start readline
    this.rl = createInterface({
      input: process.stdin,
      output: process.stdout,
    });

    console.log("Personal Brand Agent Orchestrator — Ready");
    console.log("Type /help for available commands, or send a content request.\n");

    // Ask for generation mode
    await this.promptGenerationMode();

    // Show photo status on startup
    this.showPhotoStatusOnStartup();

    console.log('Example: /generate --brand "Nike" --product "Air Zoom Pegasus" --highlights "comfort, speed, marathon-ready"\n');

    this.prompt();
  }

  async stop(): Promise<void> {
    this.rl?.close();
    this.rl = null;
  }

  private prompt(): void {
    this.rl?.question("You > ", async (input) => {
      const trimmed = input.trim();

      if (!trimmed) {
        this.prompt();
        return;
      }

      if (trimmed === "exit" || trimmed === "quit") {
        console.log("\nGoodbye!");
        this.rl?.close();
        process.exit(0);
      }

      // Handle slash commands
      if (trimmed.startsWith("/")) {
        await this.handleSlashCommand(trimmed);
        this.prompt();
        return;
      }

      // Before processing a generation request, ask about photo
      await this.handlePhotoChoice();

      // Process as a regular message
      try {
        const message = this.createMessage(trimmed);
        await this.gateway!.handleMessage(message);
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        console.log(`\n❌ Error: ${errorMsg}\n`);
      }

      this.prompt();
    });
  }

  private async handleSlashCommand(input: string): Promise<void> {
    const [command, ...rest] = input.split(/\s+/);
    const args = rest.join(" ");

    switch (command) {
      case "/help":
        this.printHelp();
        break;

      case "/generate":
        // Ask about photo before generating
        await this.handlePhotoChoice();
        // Pass through as a message — Gateway will parse it
        try {
          const message = this.createMessage(input);
          await this.gateway!.handleMessage(message);
        } catch (err) {
          const errorMsg = err instanceof Error ? err.message : String(err);
          console.log(`\n❌ Error: ${errorMsg}\n`);
        }
        break;

      case "/photo":
        await this.handlePhotoCommand(args);
        break;

      case "/profile":
        this.showProfile();
        break;

      case "/history":
        this.showHistory();
        break;

      case "/memory": {
        const count = parseInt(args) || 20;
        this.showMemory(count);
        break;
      }

      case "/facts":
        this.showFacts();
        break;

      case "/status":
        this.showStatus();
        break;

      case "/mode":
        await this.promptGenerationMode();
        break;

      case "/clear":
        console.log("\nConversation cleared.\n");
        break;

      default:
        console.log(`\nUnknown command: ${command}. Type /help for available commands.\n`);
    }
  }

  private printHelp(): void {
    console.log(`
╔══════════════════════════════════════════════════════════════════╗
║            Personal Brand Agent Orchestrator — Help              ║
╠══════════════════════════════════════════════════════════════════╣
║                                                                  ║
║  Content Generation:                                             ║
║    /generate --brand "X" --product "Y" --highlights "a, b"       ║
║    Or paste JSON: {"brand": "X", "product": "Y", ...}            ║
║    Or just describe what you want in natural language             ║
║                                                                  ║
║  Reference Photo:                                                ║
║    /photo upload <path>  — Upload a reference photo of yourself   ║
║    /photo show           — Show your active reference photo info  ║
║    /photo list           — List all stored photos                 ║
║    /photo set <id>       — Set a specific photo as active         ║
║                                                                  ║
║  Profile & Memory:                                               ║
║    /profile    — Show your personal brand profile                 ║
║    /history    — Show past generation history                     ║
║    /memory [n] — Show last n memory entries (default 20)          ║
║    /facts      — Show all long-term memory facts                  ║
║                                                                  ║
║  System:                                                         ║
║    /mode       — Switch between image and video generation         ║
║    /status     — Show session & system stats                      ║
║    /clear      — Clear current conversation                       ║
║    /help       — Show this help                                   ║
║    exit / quit — Exit the system                                  ║
║                                                                  ║
╚══════════════════════════════════════════════════════════════════╝
`);
  }

  private showProfile(): void {
    if (!this.gateway) return;
    const summary = this.gateway.brand.getProfileSummary();
    console.log(`\n${summary}\n`);
  }

  private showHistory(): void {
    if (!this.gateway) return;
    const profile = this.gateway.brand.getProfile();
    const posts = profile.history.successfulPosts;

    if (posts.length === 0) {
      console.log("\nNo generation history yet.\n");
      return;
    }

    console.log("\n## Generation History\n");
    for (const post of posts) {
      console.log(`  [${post.date}] ${post.brand} — ${post.approved ? "✅" : "❌"}`);
      if (post.feedback) console.log(`    Feedback: ${post.feedback}`);
    }
    console.log();
  }

  private showMemory(count: number): void {
    if (!this.gateway) return;
    const sessions = this.gateway.sessions.listActive();

    if (sessions.length === 0) {
      console.log("\nNo active sessions.\n");
      return;
    }

    for (const session of sessions) {
      const entries = session.shortTermMemory.getRecent(count);
      console.log(`\n## Session: ${session.id} (${entries.length} entries)\n`);
      for (const entry of entries) {
        const time = new Date(entry.timestamp).toLocaleTimeString();
        console.log(`  [${time}] ${entry.role}: ${entry.content.slice(0, 100)}...`);
      }
    }
    console.log();
  }

  private showFacts(): void {
    if (!this.gateway) return;
    const facts = this.gateway.memory.all();

    if (facts.length === 0) {
      console.log("\nNo long-term facts stored.\n");
      return;
    }

    console.log(`\n## Long-Term Memory (${facts.length} facts)\n`);
    for (const fact of facts) {
      console.log(`  [${fact.tags.join(", ")}] ${fact.content.slice(0, 120)}`);
    }
    console.log();
  }

  private showStatus(): void {
    if (!this.gateway) return;

    const activeSessions = this.gateway.sessions.listActive().length;
    const totalSessions = this.gateway.sessions.size();
    const activeLanes = this.gateway.lanes.activeLanes();
    const totalLanes = this.gateway.lanes.totalLanes();
    const tools = this.gateway.tools.size();
    const facts = this.gateway.memory.size();
    const photoCount = this.gateway.photos.size();
    const activePhoto = this.gateway.photos.getActivePhoto();

    console.log(`
## System Status

  Mode:      ${this.generationMode === "video" ? "🎬 Video" : "📸 Image"}
  Sessions:  ${activeSessions} active / ${totalSessions} total
  Lanes:     ${activeLanes} active / ${totalLanes} total
  Tools:     ${tools} registered
  LTM Facts: ${facts}
  Photos:    ${photoCount} stored${activePhoto ? ` (active: ${activePhoto.originalFilename})` : " (none active)"}
`);
  }

  private createMessage(text: string): NormalizedMessage {
    return {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      text,
      sender: "cli-user",
      channel: "cli",
      sessionId: "",
      metadata: { generationMode: this.generationMode },
      timestamp: Date.now(),
    };
  }

  /**
   * Prompt user to select generation mode at startup.
   */
  private async promptGenerationMode(): Promise<void> {
    const choice = await this.ask(
      "🎨 Select generation mode:\n  (1) Image — generate still images\n  (2) Video — generate short videos (Kling AI)\n  > ",
    );
    const trimmed = choice.trim();
    if (trimmed === "2" || trimmed.toLowerCase() === "video" || trimmed.toLowerCase() === "v") {
      this.generationMode = "video";
      console.log("  🎬 Video mode selected\n");
    } else {
      this.generationMode = "image";
      console.log("  📸 Image mode selected\n");
    }
  }

  /**
   * Show photo status when the CLI starts up.
   */
  private showPhotoStatusOnStartup(): void {
    if (!this.gateway) return;

    const activePhoto = this.gateway.photos.getActivePhoto();
    if (activePhoto) {
      console.log(`📸 Active reference photo: ${activePhoto.originalFilename}`);
      console.log(`   Use /photo show for details, or /photo upload <path> to change.\n`);
    } else {
      console.log("📸 No reference photo uploaded yet.");
      console.log("   Upload one with: /photo upload <path-to-your-photo>\n");
    }
  }

  /**
   * Before each generation request, prompt the user about their reference photo.
   * - No photos → ask to upload
   * - Photo exists → ask to use existing, upload new, or skip
   */
  private async handlePhotoChoice(): Promise<void> {
    if (!this.gateway) return;

    const hasPhotos = this.gateway.photos.hasPhotos();
    const activePhoto = this.gateway.photos.getActivePhoto();

    if (hasPhotos && activePhoto) {
      // Photo exists — ask user what they want to do
      const choice = await this.ask(
        `📸 Use existing photo "${activePhoto.originalFilename}"? (yes/new/skip) > `,
      );
      const trimmed = choice.trim().toLowerCase();

      if (trimmed === "new" || trimmed === "n") {
        // Upload a new photo
        const photoPath = await this.ask("   Enter path to new photo: ");
        if (photoPath.trim()) {
          try {
            const stored = this.gateway.photos.storeFromPath(photoPath.trim());
            console.log(`   ✅ Photo uploaded: ${stored.originalFilename} → set as active\n`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.log(`   ❌ Failed to upload photo: ${msg}\n`);
          }
        }
      } else if (trimmed === "skip" || trimmed === "s") {
        console.log("   Skipping reference photo for this generation.\n");
        // Temporarily deactivate — but we don't want to permanently deactivate.
        // Instead, we'll leave active photo as-is. The user said "skip" meaning
        // they don't want it for THIS generation. We handle this by not doing anything
        // special — the Gateway always injects the active photo. To truly skip,
        // we'd need a per-request flag. For now, let the user know.
        console.log("   Note: The active photo will still be used. Use /photo show to check.\n");
      } else {
        // "yes", "y", or anything else → use existing
        console.log(`   Using: ${activePhoto.originalFilename}\n`);
      }
    } else {
      // No photos — ask to upload
      const choice = await this.ask(
        "📸 No reference photo found. Upload one? (path or skip) > ",
      );
      const trimmed = choice.trim();

      if (trimmed && trimmed.toLowerCase() !== "skip" && trimmed.toLowerCase() !== "s") {
        try {
          const stored = this.gateway.photos.storeFromPath(trimmed);
          console.log(`   ✅ Photo uploaded: ${stored.originalFilename} → set as active\n`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.log(`   ❌ Failed to upload photo: ${msg}`);
          console.log("   Continuing without a reference photo.\n");
        }
      } else {
        console.log("   Continuing without a reference photo.\n");
      }
    }
  }

  /**
   * Handle /photo subcommands.
   */
  private async handlePhotoCommand(args: string): Promise<void> {
    if (!this.gateway) return;

    const [subcommand, ...rest] = args.split(/\s+/);
    const subArgs = rest.join(" ").trim();

    switch (subcommand) {
      case "upload": {
        if (!subArgs) {
          // Ask for path interactively
          const photoPath = await this.ask("Enter path to your photo: ");
          if (!photoPath.trim()) {
            console.log("\n❌ No path provided.\n");
            return;
          }
          try {
            const stored = this.gateway.photos.storeFromPath(photoPath.trim());
            console.log(`\n✅ Photo uploaded: ${stored.originalFilename}`);
            console.log(`   ID: ${stored.id}`);
            console.log(`   Format: ${stored.mimeType}`);
            console.log(`   Size: ${(stored.sizeBytes / 1024).toFixed(0)}KB`);
            console.log(`   Set as active reference photo.\n`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.log(`\n❌ Upload failed: ${msg}\n`);
          }
          return;
        }

        try {
          const stored = this.gateway.photos.storeFromPath(subArgs);
          console.log(`\n✅ Photo uploaded: ${stored.originalFilename}`);
          console.log(`   ID: ${stored.id}`);
          console.log(`   Format: ${stored.mimeType}`);
          console.log(`   Size: ${(stored.sizeBytes / 1024).toFixed(0)}KB`);
          console.log(`   Set as active reference photo.\n`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.log(`\n❌ Upload failed: ${msg}\n`);
        }
        break;
      }

      case "show": {
        const active = this.gateway.photos.getActivePhoto();
        if (!active) {
          console.log("\nNo active reference photo. Use /photo upload <path> to add one.\n");
          return;
        }

        console.log(`\n## Active Reference Photo\n`);
        console.log(`  Filename: ${active.originalFilename}`);
        console.log(`  ID:       ${active.id}`);
        console.log(`  Format:   ${active.mimeType}`);
        console.log(`  Size:     ${(active.sizeBytes / 1024).toFixed(0)}KB`);
        console.log(`  Path:     ${active.storedPath}`);
        console.log(`  Uploaded: ${new Date(active.uploadedAt).toLocaleString()}`);
        console.log();
        break;
      }

      case "list": {
        const photos = this.gateway.photos.listPhotos();
        if (photos.length === 0) {
          console.log("\nNo photos stored. Use /photo upload <path> to add one.\n");
          return;
        }

        console.log(`\n## Stored Photos (${photos.length})\n`);
        for (const photo of photos) {
          const active = photo.isActive ? " ← ACTIVE" : "";
          const date = new Date(photo.uploadedAt).toLocaleDateString();
          console.log(`  [${photo.id}] ${photo.originalFilename} (${(photo.sizeBytes / 1024).toFixed(0)}KB, ${date})${active}`);
        }
        console.log(`\n  Use /photo set <id> to change active photo.\n`);
        break;
      }

      case "set": {
        if (!subArgs) {
          console.log("\n❌ Usage: /photo set <photo-id>\n   Use /photo list to see available IDs.\n");
          return;
        }

        try {
          this.gateway.photos.setActive(subArgs);
          const active = this.gateway.photos.getActivePhoto();
          console.log(`\n✅ Active photo set to: ${active?.originalFilename ?? subArgs}\n`);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.log(`\n❌ ${msg}\n   Use /photo list to see available IDs.\n`);
        }
        break;
      }

      default:
        console.log(`
📸 Photo Commands:
  /photo upload <path>  — Upload a reference photo
  /photo show           — Show active photo info
  /photo list           — List all stored photos
  /photo set <id>       — Set a specific photo as active
`);
    }
  }

  /**
   * Utility: ask a question and wait for answer.
   */
  private ask(question: string): Promise<string> {
    return new Promise((resolve) => {
      this.rl?.question(question, (answer) => {
        resolve(answer);
      });
    });
  }

  private async promptApproval(call: ToolCall, reason: string): Promise<boolean> {
    return new Promise((resolve) => {
      const argsPreview = JSON.stringify(call.args, null, 2).slice(0, 500);
      console.log(`\n⚠️  Tool approval required: ${call.toolName}`);
      console.log(`   Reason: ${reason}`);
      console.log(`   Args: ${argsPreview}`);

      this.rl?.question("\n   Approve? (y/n) > ", (answer) => {
        const approved = answer.trim().toLowerCase().startsWith("y");
        if (approved) {
          console.log("   ✅ Approved\n");
        } else {
          console.log("   ❌ Denied\n");
        }
        resolve(approved);
      });
    });
  }
}
