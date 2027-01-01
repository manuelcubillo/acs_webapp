/**
 * `list` and `deleteMany` against a stubbed S3 client: paging, batching and
 * per-key failures are where a silent mistake would delete too little or report
 * a deletion that never happened.
 */

import {
  DeleteObjectsCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { describe, expect, it, vi } from "vitest";
import { MinIOStorage } from "../minio";

/** A storage whose client answers with `send` instead of reaching a server. */
function storageWith(send: (command: unknown) => unknown): MinIOStorage {
  const storage = new MinIOStorage({
    endpoint: "http://localhost:9000",
    region: "us-east-1",
    bucket: "b",
    accessKeyId: "k",
    secretAccessKey: "s",
  });
  const { client } = storage as unknown as { client: S3Client };
  client.send = vi.fn(async (command: unknown) => send(command)) as never;
  return storage;
}

describe("list", () => {
  it("follows every page", async () => {
    const date = new Date("2027-01-01");
    const pages = [
      {
        Contents: [{ Key: "a", Size: 1, LastModified: date }],
        IsTruncated: true,
        NextContinuationToken: "next",
      },
      { Contents: [{ Key: "b", Size: 2 }], IsTruncated: false },
    ];
    const objects = await storageWith(() => pages.shift()).list();
    expect(objects.map((o) => o.key)).toEqual(["a", "b"]);
    expect(objects[0]).toEqual({ key: "a", size: 1, lastModified: date });
    expect(objects[1].lastModified.getTime()).toBeNaN();
  });
});

describe("deleteMany", () => {
  it("splits into batches of 1000 and returns the keys that failed", async () => {
    const sizes: number[] = [];
    const storage = storageWith((command) => {
      const objects = (command as DeleteObjectsCommand).input.Delete?.Objects ?? [];
      sizes.push(objects.length);
      return sizes.length === 2 ? { Errors: [{ Key: objects[0].Key }] } : {};
    });
    const keys = Array.from({ length: 1500 }, (_, i) => `k${i}`);
    expect(await storage.deleteMany(keys)).toEqual({ failedKeys: ["k1000"] });
    expect(sizes).toEqual([1000, 500]);
  });

  it("sends nothing for an empty list", async () => {
    const storage = storageWith(() => {
      throw new Error("must not be called");
    });
    expect(await storage.deleteMany([])).toEqual({ failedKeys: [] });
  });
});
