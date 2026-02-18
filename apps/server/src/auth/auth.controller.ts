import { Body, Controller, Inject, Post, Get, UseGuards, Req } from "@nestjs/common";
import { AuthService } from "./auth.service.js";
import { JwtAuthGuard } from "./auth.guard.js";
import { SignupDto } from "./dto/signup.dto.js";
import { LoginDto } from "./dto/login.dto.js";
import { DatabaseService } from "../database/database.service.js";

@Controller("auth")
export class AuthController {
  constructor(
    @Inject(AuthService) private authService: AuthService,
    @Inject(DatabaseService) private db: DatabaseService,
  ) {}

  @Post("signup")
  async signup(@Body() dto: SignupDto) {
    return this.authService.signup(dto);
  }

  @Post("login")
  async login(@Body() dto: LoginDto) {
    return this.authService.login(dto);
  }

  @Get("me")
  @UseGuards(JwtAuthGuard)
  async me(@Req() req: any) {
    const user = this.db.findUserById(req.user.sub);
    if (!user) return null;

    const activePhoto = this.db.getActivePhoto(user.id);

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      brandProfile: JSON.parse(user.brand_profile || "{}"),
      activePhoto: activePhoto
        ? {
            id: activePhoto.id,
            filename: activePhoto.original_filename,
            mimeType: activePhoto.mime_type,
            uploadedAt: activePhoto.uploaded_at,
          }
        : null,
    };
  }
}
