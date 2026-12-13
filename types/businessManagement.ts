/**
 * types/businessManagement.ts
 *
 * Types for business (restaurant) management.
 *
 *   GET   /api/admin/employees/businesses/                    → list (shape below is a REAL captured response)
 *   PATCH /api/admin/employees/businesses/{id}/               { business_id, onboarding_complete } → { onboarding_complete }
 *   GET   /api/admin/employees/businesses/{id}/commission/    → BusinessCommission (types/finance.ts)
 *   POST  /api/admin/employees/businesses/{id}/commission/    { business_id, commission_rate } (updateBusinessCommission)
 *   POST  /api/admin/employees/businesses/{id}/status/        { business_id, action, reason }
 *
 * ⚠️ The list rows carry NO status / featured / hidden flags — only
 * onboarding_complete — so the UI can't show a business's current status;
 * the status popup therefore offers every action. If the backend adds those
 * flags to the list or a detail endpoint, add them here and the page can
 * show them.
 *
 * ⚠️ Everything about the PATCH / status RESPONSES is UNVERIFIED beyond
 * what's described in the request (PATCH returns { onboarding_complete }).
 * The earlier Swagger report showed the status response including
 * `onboarding_complete`, which is read if present.
 */

export interface BusinessAdminUser {
  id: number;
  /** Either can be null (seen in real data). */
  email: string | null;
  phone_number: string | null;
}

export interface ManagedBusiness {
  id: number;
  business_name: string;
  /** Inconsistent casing in real data ("Restaurant" / "restaurant"). */
  business_type: string;
  country: string; // ISO-ish code, e.g. "NG", "GH"
  business_address: string;
  email: string;
  phone_number: string;
  onboarding_complete: boolean;
  created_at: string; // ISO
  branches_count: number;
  /** null when the business has no admin account yet (seen in real data). */
  admin_user: BusinessAdminUser | null;
}

// ── onboarding PATCH ────────────────────────────────────────────────────────
export interface BusinessOnboardingResponse {
  onboarding_complete: boolean;
}

// ── status POST ─────────────────────────────────────────────────────────────
export type BusinessStatusAction =
  | 'approve'
  | 'suspend'
  | 'activate'
  | 'feature'
  | 'unfeature'
  | 'hide'
  | 'unhide';

export interface BusinessStatusResponse {
  detail?: string;
  business_id?: number;
  business_name?: string;
  /** Present in the Swagger example; read if the server sends it. */
  onboarding_complete?: boolean;
  reason?: string;
}