/** Photo upload types handled by /api/admin/upload (decision A-35). */
export const UPLOAD_KINDS = ['gallery', 'meal', 'productAdd', 'productUpdate'] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];
