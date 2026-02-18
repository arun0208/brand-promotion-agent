import { Module } from "@nestjs/common";
import { MulterModule } from "@nestjs/platform-express";
import { UsersController } from "./users.controller.js";
import { UsersService } from "./users.service.js";

@Module({
  imports: [
    MulterModule.register({ dest: "/tmp/uploads" }),
  ],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
