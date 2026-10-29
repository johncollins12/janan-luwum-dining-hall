// Plain constants (no Zod) so client components stay small.
export const FEEDBACK_CATEGORIES = ['food', 'service', 'cleanliness', 'prices', 'menu_suggestion', 'other'] as const;
export const CATEGORY_LABEL: Record<(typeof FEEDBACK_CATEGORIES)[number], string> = {
  food: 'Food quality',
  service: 'Service',
  cleanliness: 'Cleanliness',
  prices: 'Prices and meal plans',
  menu_suggestion: 'Menu suggestion',
  other: 'Something else',
};
export const CUSTOMER_GROUPS = ['resident_student', 'non_resident_student', 'staff', 'visitor'] as const;
export const GROUP_LABEL: Record<(typeof CUSTOMER_GROUPS)[number], string> = {
  resident_student: 'Resident student',
  non_resident_student: 'Non-resident student',
  staff: 'University staff',
  visitor: 'Visitor or guest',
};
