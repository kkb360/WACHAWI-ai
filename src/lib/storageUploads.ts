import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
  type UploadTask,
} from 'firebase/storage';
import type {
  UploadFileCategory,
  UploadVisibility,
  UserUploadDoc,
} from '../types/calendar';
import {
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from './googleAuth';
import { generateValidDocId } from './firestoreContent';

export const UPLOAD_LIMITS = {
  MAX_FILE_BYTES: 100 * 1024 * 1024, // 100 MB (matches firestore.rules)
  MAX_BATCH_FILES: 12,
  FILE_NAME_MAX: 180,
  MIME_MAX: 120,
  OWNER_NAME_MAX: 100,
} as const;

const ALLOWED_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'avif', 'bmp',
  'mp4', 'webm', 'mov', 'm4v', 'mkv',
  'mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac',
  'pdf', 'txt', 'md', 'csv', 'json', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'zip',
]);

const BLOCKED_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'ps1', 'vbs', 'js', 'mjs', 'cjs', 'html', 'htm', 'php', 'py', 'rb', 'jar', 'msi', 'dll',
]);

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function sanitizeFileName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() || 'file';
  const cleaned = base
    .replace(/[^\w.\- ]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .slice(0, UPLOAD_LIMITS.FILE_NAME_MAX);
  return cleaned || 'uploaded_file';
}

export function detectUploadCategory(mimeType: string, fileName: string): UploadFileCategory {
  const mime = mimeType.toLowerCase();
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v', 'mkv'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac'].includes(ext)) {
    return 'audio';
  }
  if (mime.startsWith('image/') || ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp'].includes(ext)) {
    return 'image';
  }
  return 'document';
}

export function validateUploadFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return `File type .${ext} is not allowed for security reasons.`;
  }
  if (file.size <= 0) {
    return 'File is empty.';
  }
  if (file.size > UPLOAD_LIMITS.MAX_FILE_BYTES) {
    return `File exceeds the 100 MB limit (${formatFileSize(file.size)}).`;
  }
  const hasAllowedMime =
    file.type.startsWith('image/') ||
    file.type.startsWith('video/') ||
    file.type.startsWith('audio/') ||
    file.type === 'application/pdf' ||
    file.type.startsWith('text/') ||
    file.type === 'application/json' ||
    file.type === 'application/zip' ||
    file.type.includes('officedocument') ||
    file.type.includes('msword') ||
    file.type.includes('ms-excel') ||
    file.type.includes('ms-powerpoint');

  if (!hasAllowedMime && !ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsupported file format (.${ext || 'unknown'}). Upload images, videos, audio, PDFs, or office documents.`;
  }
  return null;
}

function formatUploadTimestamp(ts: unknown): string {
  if (ts instanceof Timestamp) {
    return ts.toDate().toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  return 'Just now';
}

function mapDocToUserUpload(id: string, data: Record<string, unknown>): UserUploadDoc {
  return {
    id,
    ownerUid: String(data.ownerUid ?? ''),
    ownerName: String(data.ownerName ?? 'Creator'),
    fileName: String(data.fileName ?? ''),
    mimeType: String(data.mimeType ?? 'application/octet-stream'),
    sizeBytes: Number(data.sizeBytes ?? 0),
    storagePath: String(data.storagePath ?? ''),
    downloadUrl: String(data.downloadUrl ?? ''),
    category: (data.category as UploadFileCategory) || 'document',
    visibility: (data.visibility as UploadVisibility) || 'public',
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    createdAtLabel: formatUploadTimestamp(data.createdAt),
  };
}

export interface ActiveFileUpload {
  task: UploadTask;
  promise: Promise<UserUploadDoc>;
}

function formatStorageError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'storage/unauthorized':
      return 'Firebase Storage denied this upload. Enable Storage and allow authenticated writes under uploads/{uid}/** in Firebase Console → Storage → Rules.';
    case 'storage/bucket-not-found':
    case 'storage/project-not-found':
      return 'Firebase Storage is not initialized yet. Open Firebase Console → Storage and click Get Started to activate your bucket.';
    case 'storage/canceled':
      return 'Upload cancelled.';
    case 'storage/quota-exceeded':
      return 'Firebase Storage quota exceeded for this project.';
    case 'storage/retry-limit-exceeded':
      return 'Network timeout while uploading. Check your connection and retry.';
    default:
      return err instanceof Error ? err.message : 'Upload failed.';
  }
}

export function startSingleFileUpload(params: {
  file: File;
  ownerUid: string;
  ownerName: string;
  visibility: UploadVisibility;
  onProgress: (percent: number) => void;
}): ActiveFileUpload {
  const uploadId = generateValidDocId('up');
  const safeName = sanitizeFileName(params.file.name);
  const storagePath = `uploads/${params.ownerUid}/${uploadId}_${safeName}`;
  const resolvedMime = (params.file.type || 'application/octet-stream').slice(
    0,
    UPLOAD_LIMITS.MIME_MAX
  );
  const category = detectUploadCategory(resolvedMime, safeName);
  const storageRef = ref(storage, storagePath);

  const task = uploadBytesResumable(storageRef, params.file, {
    contentType: resolvedMime,
  });

  const promise = new Promise<UserUploadDoc>((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        const pct =
          snapshot.totalBytes > 0
            ? Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)
            : 0;
        params.onProgress(pct);
      },
      (error) => {
        reject(new Error(formatStorageError(error)));
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(task.snapshot.ref);
          const ownerName = (params.ownerName.trim() || 'WACHAWI Member').slice(
            0,
            UPLOAD_LIMITS.OWNER_NAME_MAX
          );
          const docPath = `userUploads/${uploadId}`;
          try {
            await setDoc(doc(db, 'userUploads', uploadId), {
              ownerUid: params.ownerUid,
              ownerName,
              fileName: safeName,
              mimeType: resolvedMime,
              sizeBytes: Math.round(params.file.size),
              storagePath: storagePath.slice(0, 500),
              downloadUrl: downloadUrl.slice(0, 1500),
              category,
              visibility: params.visibility,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (fsErr) {
            handleFirestoreError(fsErr, OperationType.CREATE, docPath);
          }

          resolve({
            id: uploadId,
            ownerUid: params.ownerUid,
            ownerName,
            fileName: safeName,
            mimeType: resolvedMime,
            sizeBytes: Math.round(params.file.size),
            storagePath,
            downloadUrl,
            category,
            visibility: params.visibility,
            createdAtLabel: 'Just now',
          });
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
    );
  });

  return { task, promise };
}

export function subscribePublicUploads(
  onData: (items: UserUploadDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'userUploads';
  const q = query(
    collection(db, path),
    where('visibility', '==', 'public'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToUserUpload(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const aMs = a.createdAt instanceof Timestamp ? a.createdAt.toMillis() : 0;
          const bMs = b.createdAt instanceof Timestamp ? b.createdAt.toMillis() : 0;
          return bMs - aMs;
        });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeMyUploads(
  ownerUid: string,
  onData: (items: UserUploadDoc[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = 'userUploads';
  const q = query(
    collection(db, path),
    where('ownerUid', '==', ownerUid),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => mapDocToUserUpload(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const aMs = a.createdAt instanceof Timestamp ? a.createdAt.toMillis() : 0;
          const bMs = b.createdAt instanceof Timestamp ? b.createdAt.toMillis() : 0;
          return bMs - aMs;
        });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export async function toggleUploadVisibility(
  uploadId: string,
  visibility: UploadVisibility
): Promise<void> {
  const path = `userUploads/${uploadId}`;
  try {
    await updateDoc(doc(db, 'userUploads', uploadId), {
      visibility,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUserUpload(upload: UserUploadDoc): Promise<void> {
  const path = `userUploads/${upload.id}`;
  try {
    await deleteDoc(doc(db, 'userUploads', upload.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
  try {
    if (upload.storagePath) {
      await deleteObject(ref(storage, upload.storagePath));
    }
  } catch {
    // Storage file may already be deleted or inaccessible; metadata removal already succeeded
  }
}
