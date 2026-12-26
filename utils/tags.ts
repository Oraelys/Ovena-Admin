/**
 * utils/tags.ts
 *
 * Two jobs:
 *
 * 1. A tiny in-memory id → name cache for GlobalTags. TagGroups and the
 *    business review only carry tag IDS, so any screen that shows a group's
 *    tags needs names. Every GlobalTag the app fetches or saves is remembered
 *    here (services/tagsApi.ts feeds it), and primeTagNames() can fill it up
 *    front.
 *
 * 2. Lenient parsers for the two payloads whose shape isn't confirmed:
 *      GET …/businesses/{id}/tag-suggestions/   → parseBusinessReview()
 *      GET …/new-tag-suggestions/               → parseNewSuggestions()
 *    They look for the likeliest field names and fall back gracefully; when
 *    nothing is recognised the screens say so and offer the raw response
 *    (which is also logged in full). Once the real shapes are known, tighten
 *    these — they're the only code that guesses.
 */

import {
  NewTagSuggestion,
  ParsedBusinessReview,
  ReviewCategory,
  ReviewTag,
} from '@/types/tags';

// ── id → name cache ─────────────────────────────────────────────────────────

const tagNames = new Map<number, string>();

export function rememberTag(tag: { id: number; name: string }): void {
  tagNames.set(tag.id, tag.name);
}

export function rememberTags(tags: { id: number; name: string }[]): void {
  tags.forEach(rememberTag);
}

export function tagNameFor(id: number): string {
  return tagNames.get(id) ?? `Tag #${id}`;
}

// ── helpers ─────────────────────────────────────────────────────────────────

type Obj = Record<string, any>;

const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);

function toId(v: unknown): number | null {
  if (isObj(v)) return toId(v.id);
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

function firstString(o: Obj, keys: string[]): string | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
}

function firstNumber(o: Obj, keys: string[]): number | null {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

/** First array found under any of `keys`, searching up to `depth` levels in. */
function findArray(data: unknown, keys: string[], depth = 2): unknown[] | null {
  if (Array.isArray(data)) return data;
  if (!isObj(data) || depth < 0) return null;
  for (const k of keys) {
    const v = data[k];
    if (Array.isArray(v)) return v;
  }
  for (const k of keys) {
    const v = data[k];
    if (isObj(v)) {
      const nested = findArray(v, keys, depth - 1);
      if (nested) return nested;
    }
  }
  return null;
}

// ── business review ─────────────────────────────────────────────────────────

function toReviewTag(t: unknown): ReviewTag | null {
  if (t === null || t === undefined) return null;
  if (typeof t === 'number') return { id: t, name: tagNameFor(t) };
  if (typeof t === 'string') return t.trim() ? { id: null, name: t.trim() } : null;
  if (!isObj(t)) return null;

  const id = toId(t.id ?? t.tag_id ?? t.global_tag_id ?? t.global_tag ?? t.tag);
  const name =
    firstString(t, ['name', 'tag_name', 'label', 'slug']) ??
    (isObj(t.tag) ? firstString(t.tag, ['name', 'label']) : null) ??
    (id !== null ? tagNameFor(id) : 'Tag');
  const score = firstNumber(t, ['score', 'similarity', 'confidence']) ?? undefined;
  if (id !== null) rememberTag({ id, name });
  return { id, name, score };
}

function toReviewTags(value: unknown): ReviewTag[] {
  if (!Array.isArray(value)) return [];
  return value.map(toReviewTag).filter((t): t is ReviewTag => t !== null);
}

function firstTagList(o: Obj, keys: string[]): ReviewTag[] {
  for (const k of keys) if (Array.isArray(o[k])) return toReviewTags(o[k]);
  return [];
}

export function parseBusinessReview(data: unknown): ParsedBusinessReview {
  const rows = findArray(data, ['categories', 'category_suggestions', 'results', 'data', 'items']);
  const root: Obj = isObj(data) ? data : {};
  const businessName =
    firstString(root, ['business_name']) ??
    (isObj(root.business) ? firstString(root.business, ['business_name', 'name']) : null) ??
    firstString(root, ['name']);

  if (!rows) return { recognised: false, businessName, categories: [] };

  const categories: ReviewCategory[] = [];
  rows.forEach((row, index) => {
    if (!isObj(row)) return;
    const id = toId(row.id ?? row.category_id ?? row.category);
    const name =
      firstString(row, ['name', 'category_name', 'title']) ??
      (isObj(row.category) ? firstString(row.category, ['name', 'title']) : null) ??
      (id !== null ? `Category #${id}` : `Category ${index + 1}`);

    const current = firstTagList(row, ['current_tags', 'tags', 'current', 'assigned_tags', 'existing_tags']);
    const currentIds = new Set(current.map((t) => t.id).filter((x): x is number => x !== null));
    // A suggestion that's already applied isn't a suggestion.
    const suggested = firstTagList(row, ['suggested_tags', 'suggestions', 'suggested', 'tag_suggestions']).filter(
      (t) => t.id === null || !currentIds.has(t.id),
    );

    categories.push({ key: id !== null ? String(id) : `row-${index}`, id, name, current, suggested });
  });

  return { recognised: true, businessName, categories };
}

// ── new tag suggestions ─────────────────────────────────────────────────────

const TITLE_KEYS = [
  'name', 'suggested_name', 'suggested_tag', 'label', 'term', 'representative',
  'canonical', 'canonical_name', 'cluster_name', 'tag', 'text', 'title',
];
const USAGE_KEYS = ['usage', 'usage_count', 'count', 'total_usage', 'uses', 'category_count', 'frequency'];

function memberNames(o: Obj): string[] {
  for (const value of Object.values(o)) {
    if (!Array.isArray(value) || value.length === 0) continue;
    const names = value
      .map((m) => (typeof m === 'string' ? m : isObj(m) ? firstString(m, ['name', 'label', 'category_name']) : null))
      .filter((n): n is string => !!n);
    if (names.length) return names;
  }
  return [];
}

export function parseNewSuggestions(data: unknown): NewTagSuggestion[] {
  let rows = findArray(data, ['suggestions', 'clusters', 'new_tags', 'gaps', 'results', 'data', 'items']);
  if (!rows && isObj(data)) {
    // last resort: the first array-valued property
    rows = Object.values(data).find((v): v is unknown[] => Array.isArray(v)) ?? null;
  }
  if (!rows) return [];

  return rows.map((row, index): NewTagSuggestion => {
    if (typeof row === 'string') {
      return { key: `s-${index}`, title: row, usage: null, members: [], raw: { name: row } };
    }
    const o: Obj = isObj(row) ? row : { value: row };
    const members = memberNames(o);
    const title = firstString(o, TITLE_KEYS) ?? members[0] ?? `Suggestion ${index + 1}`;
    return {
      key: `s-${index}-${title}`,
      title,
      usage: firstNumber(o, USAGE_KEYS),
      members: members.filter((m) => m !== title),
      raw: o,
    };
  });
}
