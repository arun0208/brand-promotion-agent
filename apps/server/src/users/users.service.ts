import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { resolve, extname, basename } from "node:path";
import { mkdirSync, existsSync, copyFileSync, statSync } from "node:fs";
import { DatabaseService } from "../database/database.service.js";
import { AgentService } from "../agent/agent.service.js";
import type { UpdateProfileDto } from "./dto/update-profile.dto.js";

const ALLOWED_PHOTO_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const MAX_PHOTO_SIZE = 10 * 1024 * 1024; // 10MB

@Injectable()
export class UsersService {
  private photosDir: string;

  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(AgentService) private agentService: AgentService,
  ) {
    this.photosDir = resolve(process.cwd(), "storage", "photos");
    if (!existsSync(this.photosDir)) {
      mkdirSync(this.photosDir, { recursive: true });
    }
  }

  getProfile(userId: string) {
    const user = this.db.findUserById(userId);
    if (!user) throw new NotFoundException("User not found");

    const activePhoto = this.db.getActivePhoto(userId);
    const photos = this.db.getUserPhotos(userId);

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      brandProfile: JSON.parse(user.brand_profile || "{}"),
      activePhoto: activePhoto
        ? {
            id: activePhoto.id,
            filename: activePhoto.original_filename,
            storedPath: activePhoto.stored_path,
            mimeType: activePhoto.mime_type,
            sizeBytes: activePhoto.size_bytes,
            uploadedAt: activePhoto.uploaded_at,
          }
        : null,
      photos: photos.map((p) => ({
        id: p.id,
        filename: p.original_filename,
        mimeType: p.mime_type,
        sizeBytes: p.size_bytes,
        isActive: p.is_active === 1,
        uploadedAt: p.uploaded_at,
      })),
    };
  }

  updateProfile(userId: string, dto: UpdateProfileDto) {
    const user = this.db.findUserById(userId);
    if (!user) throw new NotFoundException("User not found");

    if (dto.name) {
      this.db.updateUserName(userId, dto.name);
    }

    if (dto.brandProfile) {
      const existing = JSON.parse(user.brand_profile || "{}");
      const merged = { ...existing, ...dto.brandProfile };
      this.db.updateUserProfile(userId, JSON.stringify(merged));
    }

    return this.getProfile(userId);
  }

  uploadPhoto(userId: string, file: Express.Multer.File) {
    const ext = extname(file.originalname).toLowerCase();
    if (!ALLOWED_PHOTO_EXTENSIONS.includes(ext)) {
      throw new Error(
        `Invalid file type: ${ext}. Allowed: ${ALLOWED_PHOTO_EXTENSIONS.join(", ")}`,
      );
    }
    if (file.size > MAX_PHOTO_SIZE) {
      throw new Error(`File too large: ${(file.size / 1024 / 1024).toFixed(1)}MB. Max: 10MB`);
    }

    const photoId = `photo_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const filename = `${photoId}${ext}`;
    const storedPath = resolve(this.photosDir, filename);

    // Copy file from multer temp to storage
    copyFileSync(file.path, storedPath);

    // Determine MIME type
    const mimeMap: Record<string, string> = {
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
    };
    const mimeType = mimeMap[ext] || "image/jpeg";

    // Save to database
    this.db.savePhoto(photoId, userId, file.originalname, storedPath, mimeType, file.size);

    // Also set as reference photo in the agent's PhotoStore
    try {
      this.agentService.setUserPhoto(storedPath);
    } catch (err) {
      // Non-critical — agent can still work
    }

    return {
      id: photoId,
      filename: file.originalname,
      storedPath,
      mimeType,
      sizeBytes: file.size,
      isActive: true,
    };
  }

  setActivePhoto(userId: string, photoId: string) {
    this.db.setActivePhoto(userId, photoId);

    // Update agent PhotoStore
    const photo = this.db
      .getUserPhotos(userId)
      .find((p) => p.id === photoId);
    if (photo) {
      try {
        this.agentService.setUserPhoto(photo.stored_path);
      } catch {}
    }

    return { success: true };
  }

  getGenerations(userId: string) {
    const rows = this.db.getUserGenerations(userId);
    return rows.map((r) => ({
      id: r.id,
      prompt: r.prompt,
      imagePath: r.image_path,
      status: r.status,
      metadata: JSON.parse(r.metadata || "{}"),
      createdAt: r.created_at,
    }));
  }
}
