import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, readdirSync, statSync } from "node:fs";
import { resolve, extname, basename } from "node:path";
import type { LongTermMemory } from "./LongTermMemory.js";

/**
 * PhotoStore — persistent storage for user reference photos.
 *
 * Stores photos on disk (storage/photos/) and tracks metadata in LongTermMemory.
 * On startup, scans disk to reconstruct state — so photos survive process restarts
 * even though LTM is in-memory only.
 */

export interface StoredPhoto {
  id: string;
  originalFilename: string;
  storedPath: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: number;
  isActive: boolean;
}

const MIME_MAP: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

const ALLOWED_EXTENSIONS = new Set(Object.keys(MIME_MAP));
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

export class PhotoStore {
  private photos: Map<string, StoredPhoto> = new Map();
  private photosDir: string;
  private ltm: LongTermMemory;

  constructor(ltm: LongTermMemory, baseDir?: string) {
    this.ltm = ltm;
    this.photosDir = baseDir ?? resolve(process.cwd(), "storage", "photos");

    if (!existsSync(this.photosDir)) {
      mkdirSync(this.photosDir, { recursive: true });
    }

    // Scan disk on startup to reconstruct state
    this.scanExistingPhotos();
  }

  /**
   * Store a photo from a local file path.
   * Copies the file into storage/photos/ with a unique name.
   * Creates an LTM fact referencing the stored path.
   * Automatically marks the new photo as active.
   */
  storeFromPath(sourcePath: string): StoredPhoto {
    const resolvedPath = resolve(sourcePath);

    if (!existsSync(resolvedPath)) {
      throw new Error(`Photo file not found: ${resolvedPath}`);
    }

    const ext = extname(resolvedPath).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      throw new Error(`Unsupported format: ${ext}. Allowed: ${[...ALLOWED_EXTENSIONS].join(", ")}`);
    }

    const stat = statSync(resolvedPath);
    if (stat.size > MAX_SIZE_BYTES) {
      throw new Error(`Photo too large: ${(stat.size / 1024 / 1024).toFixed(1)}MB. Max: 10MB.`);
    }

    const id = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const originalFilename = basename(resolvedPath);
    const storedFilename = `${id}${ext}`;
    const storedPath = resolve(this.photosDir, storedFilename);
    const mimeType = MIME_MAP[ext] ?? "image/jpeg";

    // Copy file to storage
    copyFileSync(resolvedPath, storedPath);

    // Deactivate all existing photos
    for (const photo of this.photos.values()) {
      photo.isActive = false;
    }

    const photo: StoredPhoto = {
      id,
      originalFilename,
      storedPath,
      mimeType,
      sizeBytes: stat.size,
      uploadedAt: Date.now(),
      isActive: true,
    };

    this.photos.set(id, photo);

    // Store metadata in LTM
    this.ltm.store({
      id: `user_photo_${id}`,
      content: `User reference photo: ${originalFilename} (${mimeType}, ${(stat.size / 1024).toFixed(0)}KB). Stored at: ${storedPath}`,
      tags: ["user-photo", "reference", "active"],
      source: "photo-upload",
      createdAt: Date.now(),
    });

    return photo;
  }

  /**
   * Get the currently active photo.
   * Returns null if no photo has been uploaded.
   */
  getActivePhoto(): StoredPhoto | null {
    for (const photo of this.photos.values()) {
      if (photo.isActive) return photo;
    }
    return null;
  }

  /**
   * Read the active photo as a base64 string for Gemini API.
   * Returns null if no active photo.
   */
  getActivePhotoBase64(): { data: string; mimeType: string } | null {
    const active = this.getActivePhoto();
    if (!active || !existsSync(active.storedPath)) return null;

    const buffer = readFileSync(active.storedPath);
    return {
      data: buffer.toString("base64"),
      mimeType: active.mimeType,
    };
  }

  /**
   * List all stored photos.
   */
  listPhotos(): StoredPhoto[] {
    return Array.from(this.photos.values()).sort((a, b) => b.uploadedAt - a.uploadedAt);
  }

  /**
   * Set a specific photo as active.
   */
  setActive(photoId: string): void {
    const photo = this.photos.get(photoId);
    if (!photo) {
      throw new Error(`Photo not found: ${photoId}`);
    }

    // Deactivate all, then activate the chosen one
    for (const p of this.photos.values()) {
      p.isActive = false;
    }
    photo.isActive = true;
  }

  /**
   * Check if any photos exist.
   */
  hasPhotos(): boolean {
    return this.photos.size > 0;
  }

  /**
   * Get photo count.
   */
  size(): number {
    return this.photos.size;
  }

  /**
   * Scan storage/photos/ on startup to reconstruct state from disk.
   * This ensures photos survive process restarts even though LTM is in-memory.
   */
  private scanExistingPhotos(): void {
    if (!existsSync(this.photosDir)) return;

    const files = readdirSync(this.photosDir);
    let latestTimestamp = 0;
    let latestId: string | null = null;

    for (const file of files) {
      const ext = extname(file).toLowerCase();
      if (!ALLOWED_EXTENSIONS.has(ext)) continue;

      const filePath = resolve(this.photosDir, file);
      const stat = statSync(filePath);
      const mimeType = MIME_MAP[ext] ?? "image/jpeg";

      // Extract ID from filename (format: photo_<timestamp>_<random>.ext)
      const nameWithoutExt = file.replace(ext, "");
      const id = nameWithoutExt;

      const photo: StoredPhoto = {
        id,
        originalFilename: file,
        storedPath: filePath,
        mimeType,
        sizeBytes: stat.size,
        uploadedAt: stat.mtimeMs,
        isActive: false,
      };

      this.photos.set(id, photo);

      // Track the most recent photo to mark as active
      if (stat.mtimeMs > latestTimestamp) {
        latestTimestamp = stat.mtimeMs;
        latestId = id;
      }
    }

    // Mark the most recent photo as active
    if (latestId) {
      this.photos.get(latestId)!.isActive = true;
    }

    if (this.photos.size > 0) {
      // Seed LTM with photo facts for agent context
      for (const photo of this.photos.values()) {
        this.ltm.store({
          id: `user_photo_${photo.id}`,
          content: `User reference photo: ${photo.originalFilename} (${photo.mimeType}, ${(photo.sizeBytes / 1024).toFixed(0)}KB). Stored at: ${photo.storedPath}`,
          tags: ["user-photo", "reference", ...(photo.isActive ? ["active"] : [])],
          source: "photo-scan",
          createdAt: photo.uploadedAt,
        });
      }
    }
  }
}
