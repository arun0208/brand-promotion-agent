import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { IoAdapter } from "@nestjs/platform-socket.io";
import { AppModule } from "./app.module.js";

async function bootstrap() {
  console.log(`
╔══════════════════════════════════════════════════════════════╗
║   Personal Brand Agent Orchestrator — Web Server v0.1.0     ║
║   NestJS + WebSocket + Agent Core                           ║
╚══════════════════════════════════════════════════════════════╝
  `);

  const app = await NestFactory.create(AppModule);

  // Enable CORS for Next.js frontend
  app.enableCors({
    origin: process.env.FRONTEND_URL || "http://localhost:3000",
    credentials: true,
  });

  // Enable WebSocket with Socket.io
  app.useWebSocketAdapter(new IoAdapter(app));

  // API prefix
  app.setGlobalPrefix("api");

  const port = process.env.PORT || 3001;
  await app.listen(port);

  console.log(`  🚀 Server running on http://localhost:${port}`);
  console.log(`  📡 WebSocket available at ws://localhost:${port}/chat`);
  console.log(`  🌐 Frontend expected at ${process.env.FRONTEND_URL || "http://localhost:3000"}`);
  console.log();
}

bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
