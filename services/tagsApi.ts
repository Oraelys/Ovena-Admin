/**
 * services/tagsApi.ts
 *
 * Every call for the food classification (tags) section — reads AND writes in
 * one file (types/tags.ts lists the endpoints). Same conventions as the other
 * services: Bearer token passed in, global fetch (already patched by
 * authFetch for 401 → refresh → retry), one error class, readable logs.
 *
 * ⚠️ UNVERIFIED, called out where they matter:
 *   - the business tag-suggestions and new-tag-suggestions RESPONSES are
 *     logged in full (no shape is known yet) and returned untouched; see
 *     utils/tags.ts for how they're read.
 *   - `?search=` on the two list endpoints is Django REST Framework's default
 *     SearchFilter name; none of the Swagger entries list it. If the backend
 *     uses another name, change TAG_SEARCH_PARAM. If it ignores it, the list
 *     simply comes back unfiltered.
 *   - clearing a tag's group is sent as `group: null`.
 */

import { rememberTag, rememberTags } from '@/utils/tags';
import {
  GlobalTag,
  GlobalTagInput,
  NewTagSuggestionParams,
  TagGroup,
  TagGroupInput,
  TagPage,
} from '@/types/tags';

const BASE_URL = 'https://ovena-backend-production.up.railway.app';
const LOG_TAG = '[TagsApi]';

/** Name of the free-text query parameter on the list endpoints. */
export const TAG_SEARCH_PARAM = 'search';

class TagsApiError extends Error {
  status: number;
  endpoint: string;
  constructor(message: string, status: number, endpoint: string) {
    super(message);
    this.status = status;
    this.endpoint = endpoint;
    this.name = 'TagsApiError';
  }
}

/** DRF validation errors look like { field: ["msg"] } with no `detail` —
 *  flatten them so the admin sees WHICH field was rejected. */
function errorMessage(data: any, status: number, endpoint: string): string {
  if (typeof data?.message === 'string' && data.message) return data.message;
  if (typeof data?.detail === 'string' && data.detail) return data.detail;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const lines = Object.entries(data).map(([key, value]) => {
      const text = Array.isArray(value)
        ? value.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).join(', ')
        : typeof value === 'string'
          ? value
          : JSON.stringify(value);
      return `${key}: ${text}`;
    });
    if (lines.length) return lines.join('\n');
  }
  return `Request failed (${status}) for ${endpoint}`;
}

async function request<T>(
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  endpoint: string,
  accessToken: string,
  body?: Record<string, unknown>,
): Promise<T> {
  console.log(`${LOG_TAG} 🌐 ${method} →`, endpoint, body ? JSON.stringify(body) : '');

  const res = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const raw = await res.text();
  let data: any = {};
  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      console.error(`${LOG_TAG} ❌ Non-JSON response [${method} ${endpoint}]:`, raw.slice(0, 300));
      throw new TagsApiError(
        `Server returned a non-JSON response (HTTP ${res.status}) for ${endpoint}.`,
        res.status,
        endpoint,
      );
    }
  }

  if (!res.ok) {
    console.error(`${LOG_TAG} ❌ Failed [${method} ${endpoint}]:`, JSON.stringify(data, null, 2));
    throw new TagsApiError(errorMessage(data, res.status, endpoint), res.status, endpoint);
  }
  return data as T;
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const parts = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
}

/** A bare array or a { results } page — always hand back a page. */
function toPage<T>(data: any): TagPage<T> {
  if (Array.isArray(data)) return { count: data.length, next: null, previous: null, results: data as T[] };
  return {
    count: typeof data?.count === 'number' ? data.count : (data?.results?.length ?? 0),
    next: data?.next ?? null,
    previous: data?.previous ?? null,
    results: Array.isArray(data?.results) ? (data.results as T[]) : [],
  };
}

export interface ListParams {
  limit?: number;
  offset?: number;
  /** Free-text query, sent to the server. */
  search?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// Global tags
// ════════════════════════════════════════════════════════════════════════════

// GET /api/admin/tags/global-tags/list/?limit&offset[&search]
export async function fetchGlobalTags(
  accessToken: string,
  { limit = 20, offset = 0, search }: ListParams = {},
): Promise<TagPage<GlobalTag>> {
  const data = await request<unknown>(
    'GET',
    `/api/admin/tags/global-tags/list/${buildQuery({
      limit,
      offset,
      [TAG_SEARCH_PARAM]: search?.trim() || undefined,
    })}`,
    accessToken,
  );
  const page = toPage<GlobalTag>(data);
  rememberTags(page.results);
  return page;
}

// GET /api/admin/tags/global-tags/{id}/
export async function fetchGlobalTag(id: number, accessToken: string): Promise<GlobalTag> {
  const tag = await request<GlobalTag>('GET', `/api/admin/tags/global-tags/${id}/`, accessToken);
  rememberTag(tag);
  return tag;
}

// POST /api/admin/tags/global-tags/   (idempotent, case-insensitively)
export async function createGlobalTag(input: GlobalTagInput, accessToken: string): Promise<GlobalTag> {
  const body: Record<string, unknown> = { name: input.name.trim() };
  if (input.group) body.group = input.group;
  const tag = await request<GlobalTag>('POST', '/api/admin/tags/global-tags/', accessToken, body);
  rememberTag(tag);
  return tag;
}

// PUT /api/admin/tags/global-tags/{id}/   — full replacement ({ name, group })
export async function replaceGlobalTag(
  id: number,
  input: GlobalTagInput,
  accessToken: string,
): Promise<GlobalTag> {
  const tag = await request<GlobalTag>('PUT', `/api/admin/tags/global-tags/${id}/`, accessToken, {
    name: input.name.trim(),
    group: input.group ?? null,
  });
  rememberTag(tag);
  return tag;
}

// PATCH /api/admin/tags/global-tags/{id}/ — only the fields passed
export async function updateGlobalTag(
  id: number,
  changes: Partial<GlobalTagInput>,
  accessToken: string,
): Promise<GlobalTag> {
  const body: Record<string, unknown> = {};
  if (changes.name !== undefined) body.name = changes.name.trim();
  if (changes.group !== undefined) body.group = changes.group; // null clears it (⚠️ unverified)
  const tag = await request<GlobalTag>('PATCH', `/api/admin/tags/global-tags/${id}/`, accessToken, body);
  rememberTag(tag);
  return tag;
}

// DELETE /api/admin/tags/global-tags/{id}/
export async function deleteGlobalTag(id: number, accessToken: string): Promise<void> {
  await request<unknown>('DELETE', `/api/admin/tags/global-tags/${id}/`, accessToken);
}

let primePromise: Promise<void> | null = null;

/**
 * Walks every page of GlobalTags once so ids can be shown as names (tag
 * groups and category tags only carry ids). Safe to call repeatedly — it
 * shares one run and never throws.
 */
export function primeTagNames(accessToken: string): Promise<void> {
  if (primePromise) return primePromise;
  primePromise = (async () => {
    try {
      for (let page = 0; page < 20; page++) {
        const res = await fetchGlobalTags(accessToken, { limit: 100, offset: page * 100 });
        if (!res.next || res.results.length === 0) break;
      }
    } catch (err) {
      console.warn(`${LOG_TAG} ⚠️ Could not preload tag names:`, err instanceof Error ? err.message : err);
      primePromise = null; // let a later call retry
    }
  })();
  return primePromise;
}

// ════════════════════════════════════════════════════════════════════════════
// Tag groups
// ════════════════════════════════════════════════════════════════════════════

// GET /api/admin/tags/tag-groups/?limit&offset[&search]
export async function fetchTagGroups(
  accessToken: string,
  { limit = 20, offset = 0, search }: ListParams = {},
): Promise<TagPage<TagGroup>> {
  const data = await request<unknown>(
    'GET',
    `/api/admin/tags/tag-groups/${buildQuery({
      limit,
      offset,
      [TAG_SEARCH_PARAM]: search?.trim() || undefined,
    })}`,
    accessToken,
  );
  return toPage<TagGroup>(data);
}

// GET /api/admin/tags/tag-groups/{id}/
export function fetchTagGroup(id: number, accessToken: string): Promise<TagGroup> {
  return request<TagGroup>('GET', `/api/admin/tags/tag-groups/${id}/`, accessToken);
}

function groupBody(input: TagGroupInput): Record<string, unknown> {
  return {
    name: input.name.trim(),
    images: input.images.trim(),
    tags: input.tags,
    allow_reassign: input.allow_reassign,
  };
}

// POST /api/admin/tags/tag-groups/
export function createTagGroup(input: TagGroupInput, accessToken: string): Promise<TagGroup> {
  return request<TagGroup>('POST', '/api/admin/tags/tag-groups/', accessToken, groupBody(input));
}

// PUT /api/admin/tags/tag-groups/{id}/ — full replacement (the tag list is replaced)
export function replaceTagGroup(id: number, input: TagGroupInput, accessToken: string): Promise<TagGroup> {
  return request<TagGroup>('PUT', `/api/admin/tags/tag-groups/${id}/`, accessToken, groupBody(input));
}

// PATCH /api/admin/tags/tag-groups/{id}/ — only the fields passed
export function updateTagGroup(
  id: number,
  changes: Partial<TagGroupInput>,
  accessToken: string,
): Promise<TagGroup> {
  const body: Record<string, unknown> = {};
  if (changes.name !== undefined) body.name = changes.name.trim();
  if (changes.images !== undefined) body.images = changes.images.trim();
  if (changes.tags !== undefined) body.tags = changes.tags;
  if (changes.allow_reassign !== undefined) body.allow_reassign = changes.allow_reassign;
  return request<TagGroup>('PATCH', `/api/admin/tags/tag-groups/${id}/`, accessToken, body);
}

// DELETE /api/admin/tags/tag-groups/{id}/
export async function deleteTagGroup(id: number, accessToken: string): Promise<void> {
  await request<unknown>('DELETE', `/api/admin/tags/tag-groups/${id}/`, accessToken);
}

// ════════════════════════════════════════════════════════════════════════════
// Category tagging + suggestions
// ════════════════════════════════════════════════════════════════════════════

// GET /api/admin/tags/businesses/{business_id}/tag-suggestions/
// Response shape NOT known yet → logged IN FULL, returned untouched.
export async function fetchBusinessTagSuggestions(
  businessId: number,
  accessToken: string,
): Promise<unknown> {
  const data = await request<unknown>(
    'GET',
    `/api/admin/tags/businesses/${businessId}/tag-suggestions/`,
    accessToken,
  );
  console.log(
    `${LOG_TAG} 🏷️ business ${businessId} tag-suggestions — ⚠️ UNVERIFIED SHAPE, full body:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// POST /api/admin/tags/categories/{category_id}/tags/   { tag_ids }
// FULLY REPLACES the category's tags: ids left out are removed, new ids added.
export async function replaceCategoryTags(
  categoryId: number,
  tagIds: number[],
  accessToken: string,
): Promise<unknown> {
  const data = await request<unknown>(
    'POST',
    `/api/admin/tags/categories/${categoryId}/tags/`,
    accessToken,
    { tag_ids: tagIds },
  );
  console.log(
    `${LOG_TAG} ✅ category ${categoryId} tags replaced — ⚠️ UNVERIFIED SHAPE:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

// GET /api/admin/tags/new-tag-suggestions/?threshold&min_usage&cluster_threshold
// Response shape NOT known yet → logged IN FULL, returned untouched.
export async function fetchNewTagSuggestions(
  params: NewTagSuggestionParams,
  accessToken: string,
): Promise<unknown> {
  const data = await request<unknown>(
    'GET',
    `/api/admin/tags/new-tag-suggestions/${buildQuery({
      threshold: params.threshold,
      min_usage: params.min_usage,
      cluster_threshold: params.cluster_threshold,
    })}`,
    accessToken,
  );
  console.log(
    `${LOG_TAG} 💡 new-tag-suggestions — ⚠️ UNVERIFIED SHAPE, full body:`,
    JSON.stringify(data, null, 2),
  );
  return data;
}

export { TagsApiError };
