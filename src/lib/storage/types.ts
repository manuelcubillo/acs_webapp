/**
 * Storage Layer — Types
 *
 * Single interface for photo object storage. Implemented by `AwsS3Storage`,
 * `R2Storage` and `MinIOStorage` (self-hosted / local). The factory in
 * `index.ts` picks one at runtime via `STORAGE_DRIVER`.
 *
 * Object keys are tenant-prefixed; `validation.ts` enforces that any read
 * or confirm refers to a key under the caller's tenant.
 */

export const PHOTO_KINDS = [
  "card-photo",
  "card-design-image",
  "member-avatar",
  "tenant-logo",
] as const;

export type PhotoKind = (typeof PHOTO_KINDS)[number];

/** Maps a kind to the path segment used inside the tenant prefix. */
export const KIND_PATH: Record<PhotoKind, string> = {
  "card-photo": "cards",
  "card-design-image": "card-designs",
  "member-avatar": "members",
  "tenant-logo": "branding",
};

/** Allowed input MIME types accepted by the upload pipeline. */
export const ALLOWED_INPUT_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
] as const;

export type AllowedInputMime = (typeof ALLOWED_INPUT_MIME)[number];

/** Output MIME types we ever store. Optimization always normalises to one of these. */
export const ALLOWED_OUTPUT_MIME = [
  "image/webp",
  "image/jpeg",
  "image/png",
] as const;

export type AllowedOutputMime = (typeof ALLOWED_OUTPUT_MIME)[number];

export interface UploadUrlRequest {
  /** Object key under which the upload will be persisted. */
  key: string;
  /** Content type the client will PUT. Must be in `ALLOWED_OUTPUT_MIME`. */
  contentType: AllowedOutputMime;
  /** Maximum bytes the upload may exceed (server uses to set conditions). */
  contentLength: number;
  /** Presigned URL TTL in seconds (default 60). */
  ttlSeconds?: number;
}

export interface UploadUrlResult {
  uploadUrl: string;
  key: string;
  expiresAt: string;
  /** Headers the client MUST include in the PUT request, exactly as named. */
  requiredHeaders: Record<string, string>;
}

export interface ReadUrlOptions {
  /** Presigned GET URL TTL in seconds (default 900 = 15 min). */
  ttlSeconds?: number;
  /**
   * When set, the signed URL forces a download with this filename via
   * `Content-Disposition: attachment`. Omit for inline viewing (`<img>`).
   */
  downloadFilename?: string;
  /**
   * `Cache-Control` the object store must return with the bytes. Without it
   * the response carries no cache directive at all and the browser falls back
   * to heuristic caching, which is undefined and provider-dependent.
   *
   * Only meaningful for a caller whose URL is stable enough to be re-requested
   * — a signed URL that changes on every mint is a fresh cache key each time,
   * so no directive can help it. See `signPhotoForRead`.
   */
  responseCacheControl?: string;
}

export interface HeadResult {
  contentLength: number;
  contentType: string;
  etag: string;
}

/** One object as the store lists it. */
export interface StoredObject {
  key: string;
  /** Size in bytes. */
  size: number;
  lastModified: Date;
}

export interface DeleteManyResult {
  /** Keys the store refused to delete. Empty when everything went through. */
  failedKeys: string[];
}

/**
 * Object storage operations used by the photo pipeline.
 * Every adapter (S3, R2, MinIO) satisfies this contract.
 */
export interface CardPhotoStorage {
  /** Generate a short-lived presigned PUT URL. */
  getUploadUrl(req: UploadUrlRequest): Promise<UploadUrlResult>;
  /** Generate a short-lived presigned GET URL for a stored key. */
  getReadUrl(key: string, opts?: ReadUrlOptions): Promise<string>;
  /** HEAD an object — used to verify size and content type after upload. */
  head(key: string): Promise<HeadResult>;
  /** Delete a single object. No-op if it does not exist. */
  delete(key: string): Promise<void>;
  /** List every object in the bucket. */
  list(): Promise<StoredObject[]>;
  /** Delete many objects. Reports per-key failures instead of throwing. */
  deleteMany(keys: string[]): Promise<DeleteManyResult>;
  /** Delete all objects under a prefix (used for tenant teardown). */
  deletePrefix(prefix: string): Promise<void>;
}
