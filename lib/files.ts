import "server-only";
import { createHash } from "node:crypto";
import { HttpError } from "@/lib/api/errors";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

export type AllowedMime = "image/png" | "image/jpeg" | "application/pdf";

/** Detects the file type from its first bytes (magic bytes), never trusting the extension or the browser's Content-Type. */
export function sniffMime(bytes: Uint8Array): AllowedMime | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return "image/png";
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return "image/jpeg";
  }
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) {
    return "application/pdf"; // "%PDF-"
  }
  return null;
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Strips unusual characters from a file name before it goes into a storage path. */
export function safeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[^\w.\-]+/g, "_").replace(/_+/g, "_").slice(-120);
  return cleaned || "file";
}

/** Reads a File from FormData and checks its size and type (task 5.2, reused in 6.1). */
export async function readUpload(file: FormDataEntryValue | null, allowed: AllowedMime[]) {
  if (!(file instanceof File) || file.size === 0) {
    throw new HttpError(400, "Choose a file first.");
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new HttpError(413, "The file is larger than 20 MB.");
  }
  return checkBytes(new Uint8Array(await file.arrayBuffer()), file.name, allowed);
}

export type CheckedFile = { bytes: Uint8Array; mime: AllowedMime; name: string; size: number; sha256: string };

/** Size, real type (magic bytes) and sha256 of bytes already read, whether from a form or from storage. */
export function checkBytes(bytes: Uint8Array, name: string, allowed: AllowedMime[]): CheckedFile {
  if (bytes.length === 0) throw new HttpError(400, "Choose a file first.");
  if (bytes.length > MAX_FILE_BYTES) throw new HttpError(413, "The file is larger than 20 MB.");
  const mime = sniffMime(bytes);
  if (!mime || !allowed.includes(mime)) {
    const names = allowed.map((m) => m.split("/")[1].toUpperCase()).join(", ");
    throw new HttpError(415, `Only ${names} files are accepted.`);
  }
  return { bytes, mime, name, size: bytes.length, sha256: sha256Hex(bytes) };
}
