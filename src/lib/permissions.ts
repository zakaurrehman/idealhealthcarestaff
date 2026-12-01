import type { StaffPermissions } from "@/types";

export const DEFAULT_STAFF_PERMISSIONS: StaffPermissions = {
  dashboard: true,
  jobs: { view: true, create: false, edit: false, delete: false },
  applications: { view: true, edit: true, delete: false },
  facilities: { view: true, edit: false, delete: false },
  candidates: { view: true, edit: true, delete: false },
  referrals: { view: true, edit: true },
  analytics: false,
};

export const FULL_PERMISSIONS: StaffPermissions = {
  dashboard: true,
  jobs: { view: true, create: true, edit: true, delete: true },
  applications: { view: true, edit: true, delete: true },
  facilities: { view: true, edit: true, delete: true },
  candidates: { view: true, edit: true, delete: true },
  referrals: { view: true, edit: true },
  analytics: true,
};

const NONE = { view: false, edit: false, delete: false };

/**
 * Fills in modules added after a staff account was created. Missing modules
 * default to "no access" so older accounts never gain rights silently.
 */
export function normalizePermissions(p?: Partial<StaffPermissions> | null): StaffPermissions {
  return {
    dashboard: Boolean(p?.dashboard),
    jobs: { view: false, create: false, edit: false, delete: false, ...p?.jobs },
    applications: { ...NONE, ...p?.applications },
    facilities: { ...NONE, ...p?.facilities },
    candidates: { ...NONE, ...p?.candidates },
    referrals: { view: false, edit: false, ...p?.referrals },
    analytics: Boolean(p?.analytics),
  };
}
