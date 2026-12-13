/**
 * types/userActions.ts
 *
 * Types for the admin user-account actions:
 *   POST  /api/admin/users/{user_id}/reset-password/  (SUPPORT, SUPERVISOR, ADMIN, OWNER)
 *   PATCH /api/admin/users/{user_id}/status/          (SUPERVISOR, ADMIN, OWNER, OPERATIONS)
 *
 * ⚠️ UNVERIFIED — typed from the Swagger report, not captured responses.
 */

// ── reset-password ──────────────────────────────────────────────────────────
// Body: { new_password?: string } — omitted/empty → server generates a
// 12-character alphanumeric password.
export interface ResetPasswordResponse {
  detail: string;
  user_id: number;
  /** Echoes the custom password too, when one was supplied. Never log this. */
  temporary_password: string;
}

// ── status ──────────────────────────────────────────────────────────────────
export interface UpdateUserStatusPayload {
  is_active: boolean;
  reason?: string;
}

export interface UpdateUserStatusResponse {
  detail: string; // server message — the app shows its own wording instead
  user_id: number;
  is_active: boolean;
  reason?: string;
}