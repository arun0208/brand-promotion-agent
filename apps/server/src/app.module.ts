import { Module } from "@nestjs/common";
import { DatabaseModule } from "./database/database.module.js";
import { AuthModule } from "./auth/auth.module.js";
import { AgentModule } from "./agent/agent.module.js";
import { ChatModule } from "./chat/chat.module.js";
import { UsersModule } from "./users/users.module.js";
import { ImagesModule } from "./images/images.module.js";

@Module({
  imports: [
    DatabaseModule,
    AuthModule,
    AgentModule,
    ChatModule,
    UsersModule,
    ImagesModule,
  ],
})
export class AppModule {}
