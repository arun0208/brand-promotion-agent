import {
  Inject,
  Injectable,
  ConflictException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import bcrypt from "bcrypt";
import { randomUUID } from "node:crypto";
import { DatabaseService } from "../database/database.service.js";
import type { SignupDto } from "./dto/signup.dto.js";
import type { LoginDto } from "./dto/login.dto.js";

@Injectable()
export class AuthService {
  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(JwtService) private jwtService: JwtService,
  ) {}

  async signup(dto: SignupDto) {
    // Check if user already exists
    const existing = this.db.findUserByEmail(dto.email);
    if (existing) {
      throw new ConflictException("Email already registered");
    }

    // Hash password
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const userId = randomUUID();

    // Create user
    this.db.createUser(userId, dto.email, passwordHash, dto.name);

    // Generate token
    const token = await this.jwtService.signAsync({
      sub: userId,
      email: dto.email,
    });

    return {
      user: { id: userId, email: dto.email, name: dto.name },
      token,
    };
  }

  async login(dto: LoginDto) {
    const user = this.db.findUserByEmail(dto.email);
    if (!user) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const passwordValid = await bcrypt.compare(dto.password, user.password_hash);
    if (!passwordValid) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const token = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        brandProfile: JSON.parse(user.brand_profile || "{}"),
      },
      token,
    };
  }

  async validateToken(token: string) {
    try {
      return await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException("Invalid token");
    }
  }
}
