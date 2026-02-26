import { Controller, Get, Param, Res, NotFoundException } from "@nestjs/common";
import { Response } from "express";
import { resolve } from "node:path";
import { existsSync } from "node:fs";

@Controller("images")
export class ImagesController {
  private outputDir = resolve(process.cwd(), "storage", "output");
  private photosDir = resolve(process.cwd(), "storage", "photos");

  @Get("output/:filename")
  serveOutputFile(@Param("filename") filename: string, @Res() res: Response) {
    // Sanitize filename — no path traversal
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "");
    const filepath = resolve(this.outputDir, safe);

    if (!existsSync(filepath)) {
      throw new NotFoundException("File not found");
    }

    // Determine content type (supports images and videos)
    const ext = safe.split(".").pop()?.toLowerCase();
    const contentType = this.getContentType(ext);

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(filepath);
  }

  @Get("photos/:filename")
  servePhoto(@Param("filename") filename: string, @Res() res: Response) {
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "");
    const filepath = resolve(this.photosDir, safe);

    if (!existsSync(filepath)) {
      throw new NotFoundException("Photo not found");
    }

    const ext = safe.split(".").pop()?.toLowerCase();
    const contentType = this.getContentType(ext);

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(filepath);
  }

  private getContentType(ext?: string): string {
    switch (ext) {
      case "png": return "image/png";
      case "jpg": case "jpeg": return "image/jpeg";
      case "webp": return "image/webp";
      case "mp4": return "video/mp4";
      case "webm": return "video/webm";
      case "mov": return "video/quicktime";
      default: return "application/octet-stream";
    }
  }
}
