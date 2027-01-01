/**
 * Storage Layer — Shared S3-compatible base
 *
 * AWS S3, R2 and MinIO all speak the S3 API. The only differences are
 * endpoint, region, and addressing style (path-style for MinIO, virtual-host
 * for S3 and R2). This module owns the SDK setup so the adapters are thin
 * shims.
 */

import {
  S3Client,
  HeadObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  CardPhotoStorage,
  DeleteManyResult,
  HeadResult,
  ReadUrlOptions,
  StoredObject,
  UploadUrlRequest,
  UploadUrlResult,
} from "./types";

export interface S3StorageConfig {
  /**
   * Custom endpoint, required by every S3-compatible provider that is not AWS
   * (R2, MinIO). Leave undefined for AWS S3 so the SDK derives the regional
   * endpoint from `region` — the same value it signs with. A hand-written
   * endpoint that disagrees with the region answers `301 PermanentRedirect`.
   */
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /**
   * path-style addressing is required for MinIO; AWS S3 and R2 use
   * virtual-host style.
   */
  forcePathStyle: boolean;
}

const DEFAULT_UPLOAD_TTL = 60;
const DEFAULT_READ_TTL = 900;

/** Most keys one `DeleteObjects` request accepts (S3 API limit). */
const DELETE_BATCH_SIZE = 1000;

export class S3CompatibleStorage implements CardPhotoStorage {
  protected readonly client: S3Client;
  protected readonly bucket: string;

  constructor(config: S3StorageConfig) {
    this.bucket = config.bucket;
    this.client = new S3Client({
      // Omitted, not undefined: passing the key at all makes the SDK skip its
      // regional endpoint resolver.
      ...(config.endpoint ? { endpoint: config.endpoint } : {}),
      region: config.region,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      forcePathStyle: config.forcePathStyle,
    });
  }

  async getUploadUrl(req: UploadUrlRequest): Promise<UploadUrlResult> {
    const ttl = req.ttlSeconds ?? DEFAULT_UPLOAD_TTL;
    const cmd = new PutObjectCommand({
      Bucket: this.bucket,
      Key: req.key,
      ContentType: req.contentType,
      ContentLength: req.contentLength,
    });
    const uploadUrl = await getSignedUrl(this.client, cmd, { expiresIn: ttl });
    return {
      uploadUrl,
      key: req.key,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      requiredHeaders: {
        "Content-Type": req.contentType,
      },
    };
  }

  async getReadUrl(key: string, opts?: ReadUrlOptions): Promise<string> {
    const ttl = opts?.ttlSeconds ?? DEFAULT_READ_TTL;
    const cmd = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      // A signed `response-content-disposition` turns the URL into a download
      // with a chosen filename. The value is part of the signature, so it
      // cannot be tampered with after the URL is minted.
      ...(opts?.downloadFilename
        ? {
            ResponseContentDisposition: `attachment; filename="${opts.downloadFilename}"`,
          }
        : {}),
      // Signed too, for the same reason: the caller cannot widen the cache
      // directive after the fact by editing the query string.
      ...(opts?.responseCacheControl
        ? { ResponseCacheControl: opts.responseCacheControl }
        : {}),
    });
    return getSignedUrl(this.client, cmd, { expiresIn: ttl });
  }

  async head(key: string): Promise<HeadResult> {
    const out = await this.client.send(
      new HeadObjectCommand({ Bucket: this.bucket, Key: key }),
    );
    return {
      contentLength: out.ContentLength ?? 0,
      contentType: out.ContentType ?? "application/octet-stream",
      etag: out.ETag ?? "",
    };
  }

  async delete(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.bucket, Key: key }),
    );
  }

  async list(): Promise<StoredObject[]> {
    const objects: StoredObject[] = [];
    let continuationToken: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          ContinuationToken: continuationToken,
        }),
      );
      for (const { Key, Size, LastModified } of page.Contents ?? []) {
        if (!Key) continue;
        objects.push({
          key: Key,
          size: Size ?? 0,
          // A missing date becomes an invalid one, never an old one: callers
          // compare ages before deleting.
          lastModified: LastModified ?? new Date(NaN),
        });
      }
      continuationToken = page.IsTruncated
        ? page.NextContinuationToken
        : undefined;
    } while (continuationToken);
    return objects;
  }

  async deleteMany(keys: string[]): Promise<DeleteManyResult> {
    const failedKeys: string[] = [];
    for (let i = 0; i < keys.length; i += DELETE_BATCH_SIZE) {
      const batch = keys.slice(i, i + DELETE_BATCH_SIZE);
      // `DeleteObjects` answers 200 even when single keys fail; those come back
      // in `Errors`. `Quiet` leaves the successful ones out of the response.
      const out = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
        }),
      );
      for (const error of out.Errors ?? []) {
        if (error.Key) failedKeys.push(error.Key);
      }
    }
    return { failedKeys };
  }

  async deletePrefix(prefix: string): Promise<void> {
    let continuationToken: string | undefined;
    do {
      const list = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );
      const keys = (list.Contents ?? [])
        .map((o) => o.Key)
        .filter((k): k is string => typeof k === "string");
      if (keys.length > 0) {
        await this.client.send(
          new DeleteObjectsCommand({
            Bucket: this.bucket,
            Delete: { Objects: keys.map((Key) => ({ Key })) },
          }),
        );
      }
      continuationToken = list.IsTruncated ? list.NextContinuationToken : undefined;
    } while (continuationToken);
  }
}
