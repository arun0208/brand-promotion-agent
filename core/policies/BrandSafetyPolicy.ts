import type { ContentRequest, PolicyResult } from "../types.js";

/**
 * BrandSafetyPolicy — content-specific guardrails.
 *
 * Validates content requests before they reach agents.
 * Deterministic rules — no LLM calls.
 */

const BLOCKED_CONTENT_TERMS = [
  "illegal",
  "violence",
  "hate speech",
  "nudity",
  "explicit",
  "drugs",
  "weapons",
  "gambling",
];

const MAX_HIGHLIGHTS = 10;
const MAX_PRODUCT_DETAILS_LENGTH = 5000;

export class BrandSafetyPolicy {
  evaluate(request: ContentRequest): PolicyResult {
    // Brand name required
    if (!request.brandName.trim()) {
      return { decision: "deny", reason: "Brand name is required" };
    }

    // Product name required
    if (!request.productName.trim()) {
      return { decision: "deny", reason: "Product name is required" };
    }

    // Product details length
    if (request.productDetails.length > MAX_PRODUCT_DETAILS_LENGTH) {
      return {
        decision: "deny",
        reason: `Product details exceed ${MAX_PRODUCT_DETAILS_LENGTH} characters`,
      };
    }

    // Highlights limit
    if (request.highlights.length > MAX_HIGHLIGHTS) {
      return {
        decision: "deny",
        reason: `Too many highlights (max ${MAX_HIGHLIGHTS})`,
      };
    }

    // Check for blocked content in all text fields
    const allText = [
      request.brandName,
      request.productName,
      request.productDetails,
      ...request.highlights,
      request.campaignGoal ?? "",
      request.tone ?? "",
      request.additionalNotes ?? "",
    ]
      .join(" ")
      .toLowerCase();

    for (const term of BLOCKED_CONTENT_TERMS) {
      if (allText.includes(term)) {
        return {
          decision: "deny",
          reason: `Content contains blocked term: "${term}"`,
        };
      }
    }

    return { decision: "allow", reason: "Content request passed brand safety checks" };
  }
}
