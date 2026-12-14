import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const BLOB_ROOT = path.resolve(process.cwd(), '.data', 'evidence-blobs');
const SAFE_SEGMENT = /^[a-zA-Z0-9_-]{4,80}$/;

// Derive a 32-byte AES-256 key from process.env.EVIDENCE_ENCRYPTION_KEY (or in-memory fallback)
const RAW_KEY_SOURCE =
  process.env.EVIDENCE_ENCRYPTION_KEY && process.env.EVIDENCE_ENCRYPTION_KEY.length >= 16
    ? process.env.EVIDENCE_ENCRYPTION_KEY
    : process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
      ? process.env.SESSION_SECRET
      : crypto.randomBytes(32).toString('hex');

const ENCRYPTION_KEY = crypto.createHash('sha256').update(RAW_KEY_SOURCE).digest();

function resolveUserBlobPath(userId: string, blobId: string): string {
  if (!SAFE_SEGMENT.test(userId) || !SAFE_SEGMENT.test(blobId)) {
    throw new Error('Invalid storage identifier.');
  }
  const userDir = path.resolve(BLOB_ROOT, userId);
  if (!userDir.startsWith(BLOB_ROOT + path.sep)) {
    throw new Error('Storage path confinement violation.');
  }
  const filePath = path.resolve(userDir, `${blobId}.enc`);
  if (!filePath.startsWith(userDir + path.sep)) {
    throw new Error('Storage file confinement violation.');
  }
  return filePath;
}

export interface StoredBlobRef {
  blobId: string;
  mimeType: string;
  byteLength: number;
}

/**
 * Encrypts and atomically persists binary evidence media outside pact-db.json using AES-256-GCM.
 * Fails loudly on disk errors so callers never report false persistence success.
 */
export function writeEncryptedEvidenceBlob(
  userId: string,
  dataUrl: string,
  fallbackMime = 'application/octet-stream',
): StoredBlobRef {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  const mimeType = match ? match[1] : fallbackMime;
  const base64Body = match ? match[2] : dataUrl;
  const plaintext = Buffer.from(base64Body, 'base64');

  if (plaintext.length === 0) {
    throw new Error('Evidence media payload is empty.');
  }

  const blobId = `blob_${crypto.randomBytes(12).toString('hex')}`;
  const targetPath = resolveUserBlobPath(userId, blobId);
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, {recursive: true, mode: 0o700});

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // Binary format: [12-byte IV][16-byte GCM auth tag][ciphertext]
  const envelope = Buffer.concat([iv, authTag, encrypted]);
  const tmpPath = `${targetPath}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, envelope, {mode: 0o600});
  fs.renameSync(tmpPath, targetPath);

  return {
    blobId,
    mimeType,
    byteLength: plaintext.length,
  };
}

/**
 * Reads and decrypts an evidence blob strictly scoped to the owning userId.
 */
export function readEncryptedEvidenceBlob(
  userId: string,
  blobId: string,
): Buffer | null {
  const targetPath = resolveUserBlobPath(userId, blobId);
  if (!fs.existsSync(targetPath)) {
    return null;
  }

  const envelope = fs.readFileSync(targetPath);
  if (envelope.length < 28) {
    throw new Error('Stored evidence blob is corrupted.');
  }

  const iv = envelope.subarray(0, 12);
  const authTag = envelope.subarray(12, 28);
  const ciphertext = envelope.subarray(28);

  const decipher = crypto.createDecipheriv('aes-256-gcm', ENCRYPTION_KEY, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}

export function deleteEncryptedEvidenceBlob(userId: string, blobId: string): void {
  try {
    const targetPath = resolveUserBlobPath(userId, blobId);
    if (fs.existsSync(targetPath)) {
      fs.unlinkSync(targetPath);
    }
  } catch {
    // Ignore missing/invalid blob cleanup errors
  }
}

export function deleteAllUserBlobs(userId: string): void {
  if (!SAFE_SEGMENT.test(userId)) return;
  const userDir = path.resolve(BLOB_ROOT, userId);
  if (!userDir.startsWith(BLOB_ROOT + path.sep)) return;
  if (fs.existsSync(userDir)) {
    fs.rmSync(userDir, {recursive: true, force: true});
  }
}
