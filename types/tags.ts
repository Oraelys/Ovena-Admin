/**
 * types/tags.ts
 *
 * Food classification ("tags") — Ops tab → Food Classification.
 *
 *   GET    /api/admin/tags/businesses/{business_id}/tag-suggestions/
 *            every category of one business, with current + suggested tags
 *   POST   /api/admin/tags/categories/{category_id}/tags/   { tag_ids: [] }
 *            the admin's final decision — FULLY REPLACES the category's tags
 *   GET    /api/admin/tags/global-tags/list/?limit&offset    paginated
 *   POST   /api/admin/tags/global-tags/                      { name, group? }
 *   GET|PUT|PATCH|DELETE /api/admin/tags/global-tags/{id}/
 *   GET    /api/admin/tags/new-tag-suggestions/?threshold&min_usage&cluster_threshold
 *            platform-wide gap finder: category names in use with no GlobalTag
 *   GET    /api/admin/tags/tag-groups/?limit&offset          paginated
 *   POST   /api/admin/tags/tag-groups/                       { name, images, tags[], allow_reassign }
 *   GET|PUT|PATCH|DELETE /api/admin/tags/tag-groups/{id}/
 *
 * ⚠️ CONFIRMED shapes: GlobalTag, TagGroup and the paginated envelope (from
 * the Swagger examples). NOT confirmed: the business tag-suggestions payload
 * and the new-tag-suggestions payload — both are logged in full and parsed
 * leniently (see utils/tags.ts), so they're typed loosely here.
 */

export interface GlobalTag {
  id: number;
  name: string;
  slug: string;
  /** Tag group id, if the tag belongs to one. */
  group: number | null;
  group_name: string | null;
}

export interface TagGroup {
  id: number;
  name: string;
  slug: string;
  /** Swagger types this as a plain string (an image URL). */
  images: string | null;
  /** Ids of the GlobalTags in the group. */
  tags: number[];
  tags_count: number;
}

export interface TagPage<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface GlobalTagInput {
  name: string;
  /** Omit for "no group". */
  group?: number | null;
}

export interface TagGroupInput {
  name: string;
  images: string;
  tags: number[];
  /** Move tags that already belong to another group into this one. */
  allow_reassign: boolean;
}

export interface NewTagSuggestionParams {
  /** 0–1: how close a category name must be to an existing tag to count as covered. */
  threshold: number;
  /** Minimum number of categories using a name before it's worth suggesting. */
  min_usage: number;
  /** 0–1: how similar two names must be to be clustered together. */
  cluster_threshold: number;
}

export const DEFAULT_SUGGESTION_PARAMS: NewTagSuggestionParams = {
  threshold: 0.5,
  min_usage: 2,
  cluster_threshold: 0.75,
};

// ── parsed shapes for the two unconfirmed payloads ──────────────────────────

/** A tag as shown in the business review. `id` is null if the backend sent a
 *  bare name — such a tag can be displayed but never saved. */
export interface ReviewTag {
  id: number | null;
  name: string;
  /** Similarity / confidence for a suggestion, when the backend sends one. */
  score?: number;
}

export interface ReviewCategory {
  /** Stable key for UI state (the category id as a string). */
  key: string;
  /** Numeric id for the POST, or null if it couldn't be read. */
  id: number | null;
  name: string;
  current: ReviewTag[];
  suggested: ReviewTag[];
}

export interface ParsedBusinessReview {
  /** True if a list of categories was found in the response at all. */
  recognised: boolean;
  businessName: string | null;
  categories: ReviewCategory[];
}

export interface NewTagSuggestion {
  key: string;
  title: string;
  /** How many categories use this name, if the backend says. */
  usage: number | null;
  /** Other names clustered with it. */
  members: string[];
  raw: Record<string, unknown>;
}
