import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as yaml from "js-yaml";
import type { PersonalBrandProfile, LongTermFact, PostHistoryEntry } from "../types.js";
import { LongTermMemory } from "./LongTermMemory.js";

/**
 * PersonalBrandStore — loads personal-brand.yaml seed into LTM.
 *
 * Bridges the static config file and the dynamic LongTermMemory.
 * On startup, converts YAML profile into searchable LTM facts.
 * On feedback, updates both the profile and LTM.
 */
export class PersonalBrandStore {
  private profile: PersonalBrandProfile;

  constructor(
    private ltm: LongTermMemory,
    configPath?: string,
  ) {
    const path = configPath ?? resolve(process.cwd(), "config", "personal-brand.yaml");
    this.profile = this.loadProfile(path);
    this.seedLTM();
  }

  private loadProfile(path: string): PersonalBrandProfile {
    try {
      const raw = readFileSync(path, "utf-8");
      return yaml.load(raw) as PersonalBrandProfile;
    } catch {
      console.warn(`[PersonalBrandStore] Could not load ${path}, using defaults`);
      return this.defaultProfile();
    }
  }

  private defaultProfile(): PersonalBrandProfile {
    return {
      identity: {
        faceDescription: "Not configured — update config/personal-brand.yaml",
        bodyType: "average",
        skinTone: "medium",
        hair: "dark, short",
      },
      style: {
        preferredAngles: ["front-facing", "slight angle"],
        clothingStyle: "casual modern",
        colorPalette: ["neutral", "earth tones"],
        aesthetic: "clean, minimal",
      },
      constraints: {
        neverShow: [],
        alwaysInclude: [],
      },
      history: {
        successfulPosts: [],
      },
    };
  }

  /**
   * Seed LongTermMemory with personal brand facts.
   * Each aspect of the profile becomes a searchable fact.
   */
  private seedLTM(): void {
    const now = Date.now();

    // Identity facts
    this.ltm.store({
      id: "brand_face",
      content: `Face description: ${this.profile.identity.faceDescription}`,
      tags: ["personal-brand", "identity", "face"],
      source: "personal-brand.yaml",
      createdAt: now,
    });

    this.ltm.store({
      id: "brand_body",
      content: `Body type: ${this.profile.identity.bodyType}. Skin tone: ${this.profile.identity.skinTone}. Hair: ${this.profile.identity.hair}.`,
      tags: ["personal-brand", "identity", "body"],
      source: "personal-brand.yaml",
      createdAt: now,
    });

    // Style facts
    this.ltm.store({
      id: "brand_style",
      content: `Preferred angles: ${this.profile.style.preferredAngles.join(", ")}. Clothing style: ${this.profile.style.clothingStyle}. Aesthetic: ${this.profile.style.aesthetic}.`,
      tags: ["personal-brand", "style", "visual"],
      source: "personal-brand.yaml",
      createdAt: now,
    });

    this.ltm.store({
      id: "brand_colors",
      content: `Color palette: ${this.profile.style.colorPalette.join(", ")}.`,
      tags: ["personal-brand", "style", "colors"],
      source: "personal-brand.yaml",
      createdAt: now,
    });

    // Constraints
    if (this.profile.constraints.neverShow.length > 0) {
      this.ltm.store({
        id: "brand_never",
        content: `Never show in images: ${this.profile.constraints.neverShow.join(", ")}.`,
        tags: ["personal-brand", "constraints", "avoid"],
        source: "personal-brand.yaml",
        createdAt: now,
      });
    }

    if (this.profile.constraints.alwaysInclude.length > 0) {
      this.ltm.store({
        id: "brand_always",
        content: `Always include in images: ${this.profile.constraints.alwaysInclude.join(", ")}.`,
        tags: ["personal-brand", "constraints", "required"],
        source: "personal-brand.yaml",
        createdAt: now,
      });
    }

    // History facts
    for (const post of this.profile.history.successfulPosts) {
      this.ltm.store({
        id: `brand_history_${post.id}`,
        content: `Past successful post for ${post.brand}: "${post.prompt}". ${post.feedback ? `Feedback: ${post.feedback}` : ""}`,
        tags: ["personal-brand", "history", "success", post.brand.toLowerCase()],
        source: "personal-brand.yaml",
        createdAt: now,
      });
    }
  }

  /**
   * Get the full personal brand profile.
   */
  getProfile(): PersonalBrandProfile {
    return this.profile;
  }

  /**
   * Get a formatted summary for injection into prompts.
   */
  getProfileSummary(): string {
    const p = this.profile;
    return [
      "## Personal Brand Profile",
      "",
      "### Identity",
      `- Face: ${p.identity.faceDescription}`,
      `- Body: ${p.identity.bodyType}`,
      `- Skin tone: ${p.identity.skinTone}`,
      `- Hair: ${p.identity.hair}`,
      "",
      "### Visual Style",
      `- Preferred angles: ${p.style.preferredAngles.join(", ")}`,
      `- Clothing: ${p.style.clothingStyle}`,
      `- Color palette: ${p.style.colorPalette.join(", ")}`,
      `- Aesthetic: ${p.style.aesthetic}`,
      "",
      "### Constraints",
      `- Never show: ${p.constraints.neverShow.length > 0 ? p.constraints.neverShow.join(", ") : "none"}`,
      `- Always include: ${p.constraints.alwaysInclude.length > 0 ? p.constraints.alwaysInclude.join(", ") : "none"}`,
      "",
      `### History: ${p.history.successfulPosts.length} successful posts on record`,
    ].join("\n");
  }

  /**
   * Record a successful post — updates both profile and LTM.
   */
  recordSuccess(entry: PostHistoryEntry): void {
    this.profile.history.successfulPosts.push(entry);

    this.ltm.store({
      id: `brand_history_${entry.id}`,
      content: `Successful post for ${entry.brand}: "${entry.prompt}". ${entry.feedback ? `Feedback: ${entry.feedback}` : ""}`,
      tags: ["personal-brand", "history", "success", entry.brand.toLowerCase()],
      source: "user-feedback",
      createdAt: Date.now(),
    });
  }

  /**
   * Record a rejection — stores what to avoid.
   */
  recordRejection(entry: PostHistoryEntry): void {
    this.ltm.store({
      id: `brand_rejection_${entry.id}`,
      content: `Rejected post for ${entry.brand}: "${entry.prompt}". Reason: ${entry.feedback ?? "no reason given"}.`,
      tags: ["personal-brand", "history", "rejection", entry.brand.toLowerCase()],
      source: "user-feedback",
      createdAt: Date.now(),
    });
  }
}
