/**
 * types/enforcement.ts
 *
 * Types for the enforcement section (Users hub → 05): penalties,
 * suspensions, identity bans and appeals.
 *
 *   GET  /api/admin/penalties/            ?user_id= ?role= ?is_active=
 *   POST /api/admin/penalties/            issue a strike (3 / 6 ACTIVE points auto-trigger
 *                                         a temporary / permanent suspension server-side)
 *   POST /api/admin/penalties/{id}/void/
 *
 *   GET  /api/admin/suspensions/          ?user_id= ?business_id= ?scope= ?active=true
 *   POST /api/admin/suspensions/          profile / account-wide / business-wide
 *   POST /api/admin/suspensions/{id}/lift/
 *
 *   GET  /api/admin/identity-bans/        BanClusters + their linked IdentityBans
 *   POST /api/admin/identity-bans/        ban linked accounts + denylist identifiers
 *   POST /api/admin/identity-bans/{cluster_id}/lift/
 *
 *   GET  /api/admin/appeals/              ?status=pending
 *   POST /api/admin/appeals/{id}/review/  approve / reject (+ optional void_penalties)
 *
 * ⚠️ Only the POST BODIES are confirmed (from the Swagger examples). The GET
 * row shapes are NOT — so every row type below is deliberately loose: the
 * handful of fields we expect are optional, and the index signature keeps
 * anything else the backend sends reachable. Read the "UNVERIFIED SHAPE"
 * logs in Metro and tighten these once the real rows are known.
 * A user can hold several PROFILES (customer, driver, business admin …);
 * penalties and profile-scoped suspensions attach to one profile via `role`.
 */

/** A related object the backend may send either as a bare id or expanded. */
export type RelatedRef = number | string | { id: number | string; [key: string]: unknown };

/**
 * A fixed target for an issue form opened from somewhere that already knows
 * who it's about (the user detail screen). The form then hides its user /
 * profile / business pickers and applies to exactly this.
 */
export interface EnforcementTarget {
  userId: number;
  /** The profile (role) the action applies to, e.g. "driver". Omit for a
   *  whole-account action (identity bans). */
  role?: string;
  /** The business that profile belongs to, when it has one. */
  businessId?: number;
  /** Shown at the top of the popup, e.g. "Driver · ada@example.com". */
  label: string;
}

// ── penalties ───────────────────────────────────────────────────────────────

export interface Penalty {
  id: number;
  user_id?: number;
  user?: RelatedRef | null;
  role?: string;
  reason?: string;
  points?: number;
  category?: string;
  business_id?: number | null;
  business?: RelatedRef | null;
  is_active?: boolean;
  status?: string;
  expires_at?: string | null;
  created_at?: string;
  voided_at?: string | null;
  [key: string]: unknown;
}

export interface IssuePenaltyPayload {
  user_id: number;
  role: string;
  reason: string;
  points: number;
  category: string;
  business_id?: number;
  expires_at?: string;
  evidence_asset_ids?: string[];
}

// ── suspensions ─────────────────────────────────────────────────────────────

export type SuspensionScope = 'profile' | 'account' | 'business';
export type SuspensionLevel = 'temporary' | 'permanent';

export interface Suspension {
  id: number;
  scope?: SuspensionScope | string;
  level?: SuspensionLevel | string;
  user_id?: number;
  user?: RelatedRef | null;
  role?: string;
  business_id?: number | null;
  business?: RelatedRef | null;
  reason?: string;
  restrictions?: string[];
  is_active?: boolean;
  active?: boolean;
  status?: string;
  starts_at?: string;
  expires_at?: string | null;
  created_at?: string;
  lifted_at?: string | null;
  [key: string]: unknown;
}

export interface IssueSuspensionPayload {
  scope: SuspensionScope;
  level: SuspensionLevel;
  user_id?: number;
  /** "" for account / business scope (the Swagger example sends ""). */
  role?: string;
  business_id?: number;
  reason: string;
  restrictions?: string[];
  duration_days?: number;
  expires_at?: string;
  revoke_tokens: boolean;
}

// ── identity bans ───────────────────────────────────────────────────────────

export type BanLevel = 'temporary' | 'permanent';

/** One BanCluster (the unit that gets lifted), with its linked IdentityBans. */
export interface BanCluster {
  id: number;
  reason?: string;
  level?: BanLevel | string;
  is_active?: boolean;
  active?: boolean;
  status?: string;
  expires_at?: string | null;
  created_at?: string;
  lifted_at?: string | null;
  [key: string]: unknown;
}

export interface IssueIdentityBanPayload {
  reason: string;
  level: BanLevel;
  user_ids: number[];
  phones: string[];
  emails: string[];
  bvns: string[];
  nins: string[];
  bank_accounts: string[];
  device_ids: string[];
  expires_at?: string;
  revoke_tokens: boolean;
}

// ── appeals ─────────────────────────────────────────────────────────────────

/** ⚠️ The appeals body hasn't been seen yet — it's logged in full by
 *  fetchAppeals(). Fully loose until then. */
export interface Appeal {
  id: number;
  status?: string;
  [key: string]: unknown;
}

export type AppealDecision = 'approve' | 'reject';

export interface ReviewAppealPayload {
  decision: AppealDecision;
  /** Also void the penalties behind the appealed action. */
  void_penalties?: boolean;
  note?: string;
}

// ── action responses (⚠️ UNVERIFIED) ────────────────────────────────────────

export interface EnforcementActionResponse {
  detail?: string;
  message?: string;
  [key: string]: unknown;
}

/** Server-side filters the list endpoints accept. */
export interface PenaltyFilters {
  user_id?: number;
  role?: string;
  is_active?: boolean;
}
export interface SuspensionFilters {
  user_id?: number;
  business_id?: number;
  scope?: SuspensionScope;
  active?: boolean;
}
export interface AppealFilters {
  status?: string;
}
