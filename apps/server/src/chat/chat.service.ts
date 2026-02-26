import { Inject, Injectable, Logger } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../database/database.service.js";
import { AgentService } from "../agent/agent.service.js";

@Injectable()
export class ChatService {
  private readonly logger = new Logger("ChatService");

  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(AgentService) private agentService: AgentService,
  ) {}

  /**
   * Process a user message: save to DB, send to agent, save response.
   */
  async processMessage(userId: string, text: string, generationMode?: string) {
    // Save user message
    const userMsgId = `msg_${Date.now()}_${randomUUID().slice(0, 8)}`;
    this.db.saveChatMessage(userMsgId, userId, "user", text);

    // Send to agent
    const result = await this.agentService.sendMessage(userId, text, generationMode);

    // Save agent response
    const agentMsgId = `msg_${Date.now()}_${randomUUID().slice(0, 8)}`;

    // Extract media paths from the response (images + videos)
    const imagePaths = this.extractImagePaths(result.finalAnswer);
    const videoPaths = this.extractVideoPaths(result.finalAnswer);
    const allMedia = [...imagePaths, ...videoPaths];
    const metadata = allMedia.length > 0
      ? JSON.stringify({ images: imagePaths, videos: videoPaths })
      : "{}";

    this.db.saveChatMessage(agentMsgId, userId, "assistant", result.finalAnswer, metadata);

    // Save generation records for images
    for (const imgPath of imagePaths) {
      const genId = `gen_${Date.now()}_${randomUUID().slice(0, 8)}`;
      this.db.saveGeneration(genId, userId, text, imgPath, "completed", JSON.stringify({ type: "image" }));
    }

    // Save generation records for videos
    for (const vidPath of videoPaths) {
      const genId = `gen_${Date.now()}_${randomUUID().slice(0, 8)}`;
      this.db.saveGeneration(genId, userId, text, vidPath, "completed", JSON.stringify({ type: "video" }));
    }

    return {
      id: agentMsgId,
      role: "assistant",
      content: result.finalAnswer,
      images: imagePaths,
      videos: videoPaths,
      steps: result.steps,
    };
  }

  /**
   * Get chat history for a user.
   */
  getChatHistory(userId: string) {
    const messages = this.db.getChatHistory(userId);
    return messages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      metadata: JSON.parse(m.metadata || "{}"),
      createdAt: m.created_at,
    }));
  }

  /**
   * Clear chat history for a user.
   */
  clearHistory(userId: string) {
    this.db.clearChatHistory(userId);
  }

  /**
   * Extract image file paths from agent response text.
   */
  private extractImagePaths(text: string): string[] {
    const paths: string[] = [];
    // Match paths like /storage/output/img_xxx.png or storage/output/img_xxx.png
    const regex = /(?:\/)?storage\/output\/[^\s"']+\.(?:png|jpg|jpeg|webp)/gi;
    const matches = text.match(regex);
    if (matches) {
      paths.push(...matches);
    }

    // Also match absolute paths
    const absRegex = /\/[^\s"']*\/storage\/output\/[^\s"']+\.(?:png|jpg|jpeg|webp)/gi;
    const absMatches = text.match(absRegex);
    if (absMatches) {
      for (const p of absMatches) {
        if (!paths.includes(p)) {
          paths.push(p);
        }
      }
    }

    return paths;
  }

  /**
   * Extract video file paths from agent response text.
   */
  private extractVideoPaths(text: string): string[] {
    const paths: string[] = [];
    // Match paths like /storage/output/vid_xxx.mp4 or storage/output/vid_xxx.mp4
    const regex = /(?:\/)?storage\/output\/[^\s"']+\.(?:mp4|webm|mov)/gi;
    const matches = text.match(regex);
    if (matches) {
      paths.push(...matches);
    }

    // Also match absolute paths
    const absRegex = /\/[^\s"']*\/storage\/output\/[^\s"']+\.(?:mp4|webm|mov)/gi;
    const absMatches = text.match(absRegex);
    if (absMatches) {
      for (const p of absMatches) {
        if (!paths.includes(p)) {
          paths.push(p);
        }
      }
    }

    return paths;
  }
}
