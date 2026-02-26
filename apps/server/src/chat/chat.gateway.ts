import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayConnection,
  OnGatewayDisconnect,
  ConnectedSocket,
  MessageBody,
} from "@nestjs/websockets";
import { Inject, Logger, OnModuleInit } from "@nestjs/common";
import { Server, Socket } from "socket.io";
import { JwtService } from "@nestjs/jwt";
import { ChatService } from "./chat.service.js";
import { AgentService } from "../agent/agent.service.js";

/**
 * ChatGateway — WebSocket gateway for real-time chat with the agent.
 * Named ChatGateway to avoid collision with the core agent Gateway class.
 */
@WebSocketGateway({
  namespace: "/chat",
  cors: { origin: "*" },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect, OnModuleInit {
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger("ChatGateway");
  // userId -> Socket mapping
  private userSockets = new Map<string, Socket>();
  // socketId -> userId mapping
  private socketUsers = new Map<string, string>();

  constructor(
    @Inject(ChatService) private chatService: ChatService,
    @Inject(AgentService) private agentService: AgentService,
    @Inject(JwtService) private jwtService: JwtService,
  ) {}

  /**
   * Called after NestJS has fully initialized all dependencies.
   * This is where we set up event listeners on injected services.
   */
  onModuleInit() {
    this.logger.log("ChatGateway initializing — registering agent event listeners");

    // Listen for agent events and forward to appropriate user's socket
    this.agentService.on("agent_step", (step: any) => {
      // Broadcast step to all connected users (we'll refine per-user later)
      this.server?.emit("agent_step", {
        type: step.type,
        content: step.content,
        timestamp: step.timestamp,
      });
    });

    this.agentService.on("agent_reply", (msg: any) => {
      const userId = msg.sessionId?.split(":")?.[1];
      if (userId) {
        const socket = this.userSockets.get(userId);
        if (socket) {
          socket.emit("agent_reply", {
            text: msg.text,
            sessionId: msg.sessionId,
          });
        }
      }
    });

    this.agentService.on("approval_request", (data: any) => {
      // Send approval request to all connected sockets
      this.server?.emit("approval_request", {
        approvalId: data.approvalId,
        toolName: data.call.toolName,
        reason: data.reason,
        args: data.call.args,
      });
    });

    this.agentService.on("video_progress", (data: any) => {
      // Broadcast video progress to all connected sockets
      this.server?.emit("video_progress", {
        taskId: data.taskId,
        percent: data.percent,
        status: data.status,
      });
    });
  }

  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.replace("Bearer ", "");

      if (!token) {
        this.logger.warn(`Client ${client.id} connected without token — disconnecting`);
        client.disconnect();
        return;
      }

      const payload = await this.jwtService.verifyAsync(token);
      const userId = payload.sub;

      this.userSockets.set(userId, client);
      this.socketUsers.set(client.id, userId);

      this.logger.log(`User ${userId} connected (socket: ${client.id})`);

      // Send chat history on connect
      const history = this.chatService.getChatHistory(userId);
      client.emit("chat_history", history);
    } catch (err) {
      this.logger.warn(`Auth failed for ${client.id}: ${err}`);
      client.disconnect();
    }
  }

  handleDisconnect(client: Socket) {
    const userId = this.socketUsers.get(client.id);
    if (userId) {
      this.userSockets.delete(userId);
      this.socketUsers.delete(client.id);
      this.logger.log(`User ${userId} disconnected`);
    }
  }

  @SubscribeMessage("message")
  async handleMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { text: string; generationMode?: string },
  ) {
    const userId = this.socketUsers.get(client.id);
    if (!userId) {
      client.emit("error", { message: "Not authenticated" });
      return;
    }

    this.logger.log(`Message from ${userId}: ${data.text.slice(0, 100)} [mode: ${data.generationMode ?? "image"}]`);

    // Emit "processing" state
    client.emit("agent_status", { status: "processing", message: "Agent is working..." });

    try {
      const result = await this.chatService.processMessage(userId, data.text, data.generationMode);

      client.emit("agent_response", {
        id: result.id,
        role: "assistant",
        content: result.content,
        images: result.images,
      });

      client.emit("agent_status", { status: "idle" });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Error processing message: ${message}`);
      client.emit("agent_error", { message });
      client.emit("agent_status", { status: "idle" });
    }
  }

  @SubscribeMessage("approval_response")
  handleApprovalResponse(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { approvalId: string; approved: boolean },
  ) {
    const resolved = this.agentService.resolveApproval(data.approvalId, data.approved);
    if (resolved) {
      this.logger.log(
        `Approval ${data.approvalId}: ${data.approved ? "approved" : "denied"}`,
      );
    }
  }

  @SubscribeMessage("clear_history")
  handleClearHistory(@ConnectedSocket() client: Socket) {
    const userId = this.socketUsers.get(client.id);
    if (userId) {
      this.chatService.clearHistory(userId);
      client.emit("chat_history", []);
    }
  }
}
