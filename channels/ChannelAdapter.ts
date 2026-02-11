import type { Gateway } from "../core/gateway/Gateway.js";

/**
 * ChannelAdapter — base interface for all I/O adapters.
 */
export interface ChannelAdapter {
  start(gateway: Gateway): Promise<void>;
  stop(): Promise<void>;
}
