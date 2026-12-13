/**
 * types/driverManagement.ts
 *
 * Types for driver management — the driver list, a driver's documents, and
 * the three review actions:
 *
 *   POST /api/admin/employees/drivers/{driver_id}/approve/
 *   POST /api/admin/employees/drivers/{driver_id}/status/
 *        { action: "approve" | "suspend" | "block" | "activate", reason }
 *   POST /api/admin/employees/drivers/{driver_id}/documents/{document_id}/review/
 *        { status: "approved" | "rejected", rejection_reason }
 *   (all: SUPERVISOR, ADMIN, OPERATIONS, OWNER — document review also SUPPORT)
 *
 * ManagedDriver mirrors the confirmed GET /api/admin/employees/drivers/ row
 * (see the field list in appDataApi.ts). Everything about DOCUMENTS and the
 * action RESPONSES is ⚠️ UNVERIFIED — typed from the Swagger report:
 *   - the report documents the review endpoint but NOT how to list a
 *     driver's documents, so DriverDocument is a best guess (id, doc_type,
 *     status are the only fields the report shows) and the file/URL field
 *     name is unknown — see documentUrl() in utils/drivers.ts.
 */

export interface ManagedDriverUser {
  id: number;
  email: string | null;
  phone_number: string | null;
  is_active: boolean;
  is_approved: boolean;
}

export interface ManagedDriver {
  id: number;
  user?: ManagedDriverUser | null;
  first_name: string;
  last_name: string;
  gender?: string | null;
  is_online: boolean;
  is_available: boolean;
  last_location_update?: string | null;
  vehicle_make?: string | null;
  vehicle_type?: string | null;
  vehicle_number?: string | null;
  total_deliveries: number;
  avg_rating: number | string;
  created_at?: string;
  latest_onboarding_status?: string | null;
  latest_onboarding_submitted_at?: string | null;
  pending_documents_count: number;
  pending_onboarding_submissions_count: number;
  /** Fallbacks, in case the flags ever sit on the driver instead of the user. */
  is_active?: boolean;
  is_approved?: boolean;
}

// ── documents ───────────────────────────────────────────────────────────────

/** ⚠️ UNVERIFIED shape — see header. The index signature keeps whatever
 *  file/URL field the real backend uses reachable without a type error. */
export interface DriverDocument {
  id: number;
  doc_type: string; // e.g. "delivery_bag"
  status: string; // expected: "pending" | "approved" | "rejected"
  rejection_reason?: string | null;
  created_at?: string;
  uploaded_at?: string;
  reviewed_at?: string | null;
  [key: string]: unknown;
}

export type DocumentReviewStatus = 'approved' | 'rejected';

export interface ReviewDocumentPayload {
  status: DocumentReviewStatus;
  /** Required by the UI when rejecting; sent as "" when approving. */
  rejection_reason?: string;
}

export interface ReviewDocumentResponse {
  detail: string;
  driver_id: number;
  document_id: number;
  doc_type: string;
  status: string;
}

// ── driver actions ──────────────────────────────────────────────────────────

export type DriverStatusAction = 'approve' | 'suspend' | 'block' | 'activate';

export interface ApproveDriverResponse {
  detail: string;
  is_approved: boolean;
}

export interface DriverStatusResponse {
  detail: string;
  driver_id: number;
  is_active: boolean;
  is_approved: boolean;
  reason?: string;
}