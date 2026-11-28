export type MealPeriod = 'breakfast' | 'lunch' | 'dinner';
export const MEAL_PERIODS: readonly MealPeriod[] = ['breakfast', 'lunch', 'dinner'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
export const MEAL_LABEL: Record<MealPeriod, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };

export type StaffRole = 'administrator' | 'content_editor' | 'feedback_reviewer';
export type StaffStatus = 'pending' | 'active' | 'deactivated';
export type Section = 'menu' | 'offerings' | 'contacts' | 'products';
export type VersionStatus = 'draft' | 'verified' | 'published' | 'archived';
export const ROLE_LABEL: Record<StaffRole, string> = {
  administrator: 'Administrator',
  content_editor: 'Content editor',
  feedback_reviewer: 'Feedback reviewer',
};

export interface MenuEntry {
  id: string;
  version_id: string;
  day_of_week: number;
  meal_period: MealPeriod;
  position: number;
  name: string;
  source_label: string | null;
  note: string | null;
}

export type OfferingKind = 'semester_plan' | 'walk_in' | 'snacks' | 'takeaway';
export type ProductCategory = 'snacks' | 'drinks' | 'ice_cream' | 'fast_foods';
export const PRODUCT_CATEGORIES: ProductCategory[] = ['snacks', 'drinks', 'ice_cream', 'fast_foods'];
export const PRODUCT_CATEGORY_LABEL: Record<ProductCategory, string> = {
  snacks: 'Snacks',
  drinks: 'Drinks',
  ice_cream: 'Ice cream',
  fast_foods: 'Fast Foods (On Order)',
};

/** A Snacks & Drinks product (A-30); URLs are derived from the stored paths. */
export interface ProductEntry {
  id: string;
  version_id: string;
  category: ProductCategory;
  name: string;
  price_ugx: number;
  width: number;
  height: number;
  sort_order: number;
  url: string;
  thumbUrl: string;
}

export interface OfferingEntry {
  id: string;
  version_id: string;
  code: string;
  kind: OfferingKind;
  dev_label?: string;
  public_name: string | null;
  price_ugx: number | null;
  price_basis: 'per_semester' | 'per_meal' | null;
  inclusions_text: string;
  show_publicly: boolean;
  sort_order: number;
}

export type ContactKind =
  'phone' | 'whatsapp' | 'email' | 'location' | 'opening_hours' | 'service_hours' | 'bank_account';
export interface ContactEntry {
  id: string;
  version_id: string;
  kind: ContactKind;
  meal_period: MealPeriod | null;
  label: string;
  value: string;
  account_name: string | null;
  bank_name: string | null;
  show_publicly: boolean;
  sort_order: number;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  starts_at: string;
  ends_at: string | null;
  status: 'draft' | 'published' | 'archived';
}

export interface ContentVersion {
  id: string;
  section: Section;
  status: VersionStatus;
  label: string | null;
  based_on_version_id: string | null;
  verified_by: string | null;
  verified_at: string | null;
  published_by: string | null;
  published_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface MealPhoto {
  id: string;
  version_id: string;
  day_of_week: number;
  meal_period: MealPeriod;
  alt_text: string;
  width: number;
  height: number;
  url: string;
  thumbUrl: string;
}

export interface GalleryPhoto {
  id: string;
  alt_text: string;
  caption: string | null;
  width: number;
  height: number;
  url: string;
  thumbUrl: string;
  status?: 'draft' | 'published' | 'archived';
  sort_order?: number;
}
