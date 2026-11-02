/**
 * Static site wording. Everything here comes from the two supplied source documents
 * (flyer = SRC-F, "DAVID ELTON (MENU REDIGNING)" = SRC-D) or is neutral website copy.
 * Prices, menus, contacts, hours and payment details are NOT here: they come only from
 * content an Administrator has verified and published in the staff portal.
 *
 * Items marked pendingApproval await dining hall management (see the decision log).
 */
export const site = {
  name: 'Janan Luwum Dining Hall', // C-01
  // C-09 / O-1: organisational context shown in words only; no university marks until permission is given.
  university: 'Uganda Christian University', // SRC-F
  // UCU crest supplied by the Project Owner (A-24). UCU's permission to use it must be
  // confirmed before the production launch (O-1).
  crest: { src: '/brand/ucu-crest.webp', width: 91, height: 96 },
  provider: 'Pearlek Classic Hotels & Travel Courts Limited', // SRC-F
  providerTagline: 'The Cradle of Hospitality', // SRC-F
  locationText: 'University Main Dining Hall, Uganda Christian University main campus', // SRC-F
  servesGroups: ['Resident students', 'Non-resident students', 'University staff', 'Visitors and guests'], // SRC-D
  servesSentence: 'resident and non-resident students, university staff, visitors and guests', // SRC-D, as prose
  // SRC-D "Our Commitment" — reproduced as written, a selection with no health or nutrition claims.
  commitments: [
    'Provide quality meals and exceptional service',
    'Great customer care',
    'Great ambience',
    'Excellent time management',
    'Consistency in service delivery',
    'Flexible meal plan (affordability and food security)',
    'Supporting students and students’ activities and programmes',
    'Offering students training opportunities, especially those pursuing hospitality-related courses',
    'Price fairness: high-quality food at reasonable, competitive prices',
  ],
  // SRC-F "How to make payments": shown only next to verified, published bank accounts (A-23).
  paymentNote: 'Ensure to include bank charges in all payments.',
  // Branding hierarchy, privacy controller and retention period await management.
  pendingApproval: {
    brandingHierarchy: true, // O-1
    privacyNotice: true, // O-5, Q-17
  },
} as const;
