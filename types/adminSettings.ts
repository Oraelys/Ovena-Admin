/**
 * types/adminSettings.ts
 *
 *   GET   /api/admin/settings/   (any admin)
 *   PATCH /api/admin/settings/   (ADMIN, SUPERVISOR, OWNER, OPERATIONS) — partial: send only the fields that changed
 *
 * ⚠️ UNVERIFIED — typed from the Swagger report, not a captured response.
 * Note the mixed number types the report shows: percentages and the radius
 * are JSON numbers (4.0, 15.0) while money is a decimal STRING ("500.00").
 * Holiday mode is deliberately excluded from this API ("per project
 * specification"); there is also no operating-hours field.
 *
 * (types/settings.ts is the older MOCK shape — SystemSettings — and is
 * unrelated to these.)
 */

export interface AdminSettings {
  service_fee_percent: number;
  delivery_base_fee_ngn: string;
  restaurant_commission_percent: number;
  referral_reward_ngn: string;
  minimum_order_ngn: string;
  delivery_radius_km: number;
  maintenance_mode: boolean;
}

/** Any subset of the fields — "All fields are optional; updates apply partially". */
export type AdminSettingsPatch = Partial<AdminSettings>;

export interface UpdateAdminSettingsResponse {
  detail: string;
  /** Echo of the fields that were updated. */
  updated: AdminSettingsPatch;
}