import { Controller, Get, Param, Res, NotFoundException } from "@nestjs/common";
import { Response } from "express";
import { resolve } from "node:path";
import { existsSync } from "node:fs";

@Controller("images")
export class ImagesController {
  private outputDir = resolve(process.cwd(), "storage", "output");
  private photosDir = resolve(process.cwd(), "storage", "photos");

  @Get("output/:filename")
  serveOutputImage(@Param("filename") filename: string, @Res() res: Response) {
    // Sanitize filename — no path traversal
    const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "");
    const filepath = resolve(this.outputDir, safe);

    if (!existsSync(filepath)) {
      throw new NotFoundException("Image not found");
    }

    // Determine content type
    const ext = safe.split(".").pop()?.toLowerCase();
    const contentType =
      ext === "png"
        ? "image/png"
        : ext === "jpg" || ext === "jpeg"
          ? "image/jpeg"
          : ext === "webp"
            ? "image/webp"
            : "application/octet-stream";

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
    const contentType =
      ext === "png"
        ? "image/png"
        : ext === "jpg" || ext === "jpeg"
          ? "image/jpeg"
          : ext === "webp"
            ? "image/webp"
            : "application/octet-stream";

    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.sendFile(filepath);
  }
}
