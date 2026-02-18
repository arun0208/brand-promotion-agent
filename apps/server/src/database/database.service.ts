import { Injectable, OnModuleInit } from "@nestjs/common";
import Database from "better-sqlite3";
import { resolve } from "node:path";
import { mkdirSync, existsSync } from "node:fs";

@Injectable()
export class DatabaseService implements OnModuleInit {
  private db!: Database.Database;

  onModuleInit() {
    const dbDir = resolve(process.cwd(), "storage", "db");
    if (!existsSync(dbDir)) {
      mkdirSync(dbDir, { recursive: true });
    }

    const dbPath = resolve(dbDir, "web-app.sqlite");
    this.db = new Database(dbPath);
    this.db.pragma("journal_mode = WAL");
    this.db.pragma("foreign_keys = ON");
    this.createTables();
  }

  private createTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        brand_profile TEXT DEFAULT '{}',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_photos (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        original_filename TEXT NOT NULL,
        stored_path TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        size_bytes INTEGER NOT NULL,
        is_active INTEGER DEFAULT 0,
        uploaded_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS generations (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        prompt TEXT NOT NULL,
        image_path TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        metadata TEXT DEFAULT '{}',
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS chat_messages (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        metadata TEXT DEFAULT '{}',
        created_at INTEGER NOT NULL
      );
    `);
  }

  get instance(): Database.Database {
    return this.db;
  }

  // ── User Methods ──────────────────────────────────────────────────

  createUser(id: string, email: string, passwordHash: string, name: string) {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO users (id, email, password_hash, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, email, passwordHash, name, now, now);
  }

  findUserByEmail(email: string) {
    return this.db
      .prepare(`SELECT * FROM users WHERE email = ?`)
      .get(email) as UserRow | undefined;
  }

  findUserById(id: string) {
    return this.db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(id) as UserRow | undefined;
  }

  updateUserProfile(id: string, brandProfile: string) {
    this.db
      .prepare(`UPDATE users SET brand_profile = ?, updated_at = ? WHERE id = ?`)
      .run(brandProfile, Date.now(), id);
  }

  updateUserName(id: string, name: string) {
    this.db
      .prepare(`UPDATE users SET name = ?, updated_at = ? WHERE id = ?`)
      .run(name, Date.now(), id);
  }

  // ── Photo Methods ─────────────────────────────────────────────────

  savePhoto(
    id: string,
    userId: string,
    originalFilename: string,
    storedPath: string,
    mimeType: string,
    sizeBytes: number,
  ) {
    // Deactivate existing photos for this user
    this.db
      .prepare(`UPDATE user_photos SET is_active = 0 WHERE user_id = ?`)
      .run(userId);
    // Insert new photo as active
    this.db
      .prepare(
        `INSERT INTO user_photos (id, user_id, original_filename, stored_path, mime_type, size_bytes, is_active, uploaded_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      )
      .run(id, userId, originalFilename, storedPath, mimeType, sizeBytes, Date.now());
  }

  getActivePhoto(userId: string) {
    return this.db
      .prepare(`SELECT * FROM user_photos WHERE user_id = ? AND is_active = 1`)
      .get(userId) as PhotoRow | undefined;
  }

  getUserPhotos(userId: string) {
    return this.db
      .prepare(`SELECT * FROM user_photos WHERE user_id = ? ORDER BY uploaded_at DESC`)
      .all(userId) as PhotoRow[];
  }

  setActivePhoto(userId: string, photoId: string) {
    this.db
      .prepare(`UPDATE user_photos SET is_active = 0 WHERE user_id = ?`)
      .run(userId);
    this.db
      .prepare(`UPDATE user_photos SET is_active = 1 WHERE id = ? AND user_id = ?`)
      .run(photoId, userId);
  }

  // ── Generation Methods ────────────────────────────────────────────

  saveGeneration(
    id: string,
    userId: string,
    prompt: string,
    imagePath: string | null,
    status: string,
    metadata: string,
  ) {
    this.db
      .prepare(
        `INSERT INTO generations (id, user_id, prompt, image_path, status, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, userId, prompt, imagePath, status, metadata, Date.now());
  }

  updateGeneration(id: string, imagePath: string, status: string, metadata: string) {
    this.db
      .prepare(`UPDATE generations SET image_path = ?, status = ?, metadata = ? WHERE id = ?`)
      .run(imagePath, status, metadata, id);
  }

  getUserGenerations(userId: string, limit = 50) {
    return this.db
      .prepare(
        `SELECT * FROM generations WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`,
      )
      .all(userId, limit) as GenerationRow[];
  }

  // ── Chat Message Methods ──────────────────────────────────────────

  saveChatMessage(
    id: string,
    userId: string,
    role: string,
    content: string,
    metadata: string = "{}",
  ) {
    this.db
      .prepare(
        `INSERT INTO chat_messages (id, user_id, role, content, metadata, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, userId, role, content, metadata, Date.now());
  }

  getChatHistory(userId: string, limit = 100) {
    return this.db
      .prepare(
        `SELECT * FROM chat_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT ?`,
      )
      .all(userId, limit) as ChatMessageRow[];
  }

  clearChatHistory(userId: string) {
    this.db.prepare(`DELETE FROM chat_messages WHERE user_id = ?`).run(userId);
  }
}

// ── Row Types ────────────────────────────────────────────────────────

export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  brand_profile: string;
  created_at: number;
  updated_at: number;
}

export interface PhotoRow {
  id: string;
  user_id: string;
  original_filename: string;
  stored_path: string;
  mime_type: string;
  size_bytes: number;
  is_active: number;
  uploaded_at: number;
}

export interface GenerationRow {
  id: string;
  user_id: string;
  prompt: string;
  image_path: string | null;
  status: string;
  metadata: string;
  created_at: number;
}

export interface ChatMessageRow {
  id: string;
  user_id: string;
  role: string;
  content: string;
  metadata: string;
  created_at: number;
}
