"use client";
import { create } from "zustand";
import { connectSocket, disconnectSocket, getSocket } from "@/lib/ws";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  images?: string[];
  metadata?: any;
  createdAt: number;
}

interface AgentStatus {
  status: "idle" | "processing" | "researching" | "planning" | "generating";
  message?: string;
}

interface ApprovalRequest {
  approvalId: string;
  toolName: string;
  reason: string;
  args?: any;
}

interface ChatState {
  messages: ChatMessage[];
  agentStatus: AgentStatus;
  pendingApproval: ApprovalRequest | null;
  isConnected: boolean;

  connect: (token: string) => void;
  disconnect: () => void;
  sendMessage: (text: string) => void;
  respondToApproval: (approvalId: string, approved: boolean) => void;
  clearMessages: () => void;
  addMessage: (msg: ChatMessage) => void;
}

export const useChatStore = create<ChatState>((set, get) => ({
  messages: [],
  agentStatus: { status: "idle" },
  pendingApproval: null,
  isConnected: false,

  connect: (token: string) => {
    const socket = connectSocket(token);

    socket.on("connect", () => {
      set({ isConnected: true });
    });

    socket.on("disconnect", () => {
      set({ isConnected: false });
    });

    socket.on("chat_history", (history: any[]) => {
      const messages: ChatMessage[] = history.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        images: m.metadata?.images,
        metadata: m.metadata,
        createdAt: m.createdAt,
      }));
      set({ messages });
    });

    socket.on("agent_response", (data: any) => {
      const msg: ChatMessage = {
        id: data.id,
        role: "assistant",
        content: data.content,
        images: data.images,
        createdAt: Date.now(),
      };
      set((state) => ({ messages: [...state.messages, msg] }));
    });

    socket.on("agent_status", (status: AgentStatus) => {
      set({ agentStatus: status });
    });

    socket.on("agent_step", (step: any) => {
      // Update status based on step content
      const content = step.content?.toLowerCase() || "";
      let status: AgentStatus["status"] = "processing";
      if (content.includes("brand_research")) status = "researching";
      else if (content.includes("creative_planner")) status = "planning";
      else if (content.includes("nano_banana") || content.includes("generate"))
        status = "generating";

      set({ agentStatus: { status, message: step.content } });
    });

    socket.on("approval_request", (data: ApprovalRequest) => {
      set({ pendingApproval: data });
    });

    socket.on("agent_error", (data: { message: string }) => {
      const errorMsg: ChatMessage = {
        id: `err_${Date.now()}`,
        role: "assistant",
        content: `❌ Error: ${data.message}`,
        createdAt: Date.now(),
      };
      set((state) => ({
        messages: [...state.messages, errorMsg],
        agentStatus: { status: "idle" },
      }));
    });
  },

  disconnect: () => {
    disconnectSocket();
    set({ isConnected: false });
  },

  sendMessage: (text: string) => {
    const socket = getSocket();
    if (!socket) return;

    // Add user message optimistically
    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: "user",
      content: text,
      createdAt: Date.now(),
    };
    set((state) => ({
      messages: [...state.messages, userMsg],
      agentStatus: { status: "processing", message: "Sending to agent..." },
    }));

    socket.emit("message", { text });
  },

  respondToApproval: (approvalId: string, approved: boolean) => {
    const socket = getSocket();
    if (!socket) return;

    socket.emit("approval_response", { approvalId, approved });
    set({ pendingApproval: null });
  },

  clearMessages: () => {
    const socket = getSocket();
    if (socket) {
      socket.emit("clear_history");
    }
    set({ messages: [] });
  },

  addMessage: (msg: ChatMessage) => {
    set((state) => ({ messages: [...state.messages, msg] }));
  },
}));
