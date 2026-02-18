import {
  Controller,
  Get,
  Inject,
  Put,
  Post,
  Body,
  Req,
  Param,
  UseGuards,
  UseInterceptors,
  UploadedFile,
  BadRequestException,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { JwtAuthGuard } from "../auth/auth.guard.js";
import { UsersService } from "./users.service.js";
import type { UpdateProfileDto } from "./dto/update-profile.dto.js";

@Controller("users")
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(@Inject(UsersService) private usersService: UsersService) {}

  @Get("me")
  getProfile(@Req() req: any) {
    return this.usersService.getProfile(req.user.sub);
  }

  @Put("me")
  updateProfile(@Req() req: any, @Body() dto: UpdateProfileDto) {
    return this.usersService.updateProfile(req.user.sub, dto);
  }

  @Post("me/photo")
  @UseInterceptors(FileInterceptor("photo", { dest: "/tmp/uploads" }))
  uploadPhoto(@Req() req: any, @UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException("No photo file provided");
    }
    return this.usersService.uploadPhoto(req.user.sub, file);
  }

  @Post("me/photo/:photoId/activate")
  setActivePhoto(@Req() req: any, @Param("photoId") photoId: string) {
    return this.usersService.setActivePhoto(req.user.sub, photoId);
  }

  @Get("me/generations")
  getGenerations(@Req() req: any) {
    return this.usersService.getGenerations(req.user.sub);
  }
}
