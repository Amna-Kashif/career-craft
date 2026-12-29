import "server-only";
import fs from "node:fs/promises";
import path from "node:path";
import { v2 as cloudinary } from "cloudinary";
import { cloudinaryConfigured, env } from "@/lib/env";

/**
 * Private document storage for CV files.
 * - Cloudinary: uploaded as `authenticated` raw assets; reachable only through short-lived signed URLs.
 * - Local disk: development fallback, outside the public directory.
 * Files are always served through an authorised route handler, never by a public URL.
 */
export type StoredFile = { driver: "cloudinary" | "local"; key: string };

if (cloudinaryConfigured()) {
  cloudinary.config({ cloud_name: env.storage.cloudName, api_key: env.storage.apiKey, api_secret: env.storage.apiSecret, secure: true });
}

const safe = (s: string) => s.replace(/[^a-zA-Z0-9._-]/g, "_");

export async function storeFile(userId: string, fileId: string, fileName: string, data: Buffer): Promise<StoredFile> {
  if (cloudinaryConfigured()) {
    const publicId = `careercraft/cv/${safe(userId)}/${safe(fileId)}${path.extname(fileName).toLowerCase()}`;
    await new Promise<void>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream({ resource_type: "raw", type: "authenticated", public_id: publicId, overwrite: true }, (err) => (err ? reject(err) : resolve()))
        .end(data);
    });
    return { driver: "cloudinary", key: publicId };
  }
  if (process.env.VERCEL) {
    throw new Error("File storage is not configured. Set the CLOUDINARY_* environment variables.");
  }
  const key = path.join(safe(userId), `${safe(fileId)}${path.extname(fileName).toLowerCase()}`);
  const full = path.resolve(/*turbopackIgnore: true*/ env.storage.localDir, key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, data);
  return { driver: "local", key };
}

export async function readFile(file: StoredFile): Promise<Buffer> {
  if (file.driver === "cloudinary") {
    const url = cloudinary.utils.private_download_url(file.key, "", {
      resource_type: "raw",
      type: "authenticated",
      expires_at: Math.floor(Date.now() / 1000) + 60,
    });
    const res = await fetch(url);
    if (!res.ok) throw new Error("The stored file could not be retrieved.");
    return Buffer.from(await res.arrayBuffer());
  }
  const root = path.resolve(/*turbopackIgnore: true*/ env.storage.localDir);
  const full = path.resolve(/*turbopackIgnore: true*/ root, file.key);
  if (!full.startsWith(root)) throw new Error("Invalid storage key.");
  return fs.readFile(full);
}

export async function deleteFile(file: StoredFile): Promise<void> {
  try {
    if (file.driver === "cloudinary") {
      await cloudinary.uploader.destroy(file.key, { resource_type: "raw", type: "authenticated", invalidate: true });
      return;
    }
    const root = path.resolve(/*turbopackIgnore: true*/ env.storage.localDir);
    const full = path.resolve(/*turbopackIgnore: true*/ root, file.key);
    if (full.startsWith(root)) await fs.rm(full, { force: true });
  } catch (e) {
    console.error("[storage] delete failed", e);
  }
}
