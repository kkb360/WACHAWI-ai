import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { UploadTask } from 'firebase/storage';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileAudio,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Lock,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  UploadFileCategory,
  UploadVisibility,
  UserUploadDoc,
} from '../types/calendar';
import { FIREBASE_STORAGE_URL } from '../lib/googleAuth';
import {
  detectUploadCategory,
  formatFileSize,
  startSingleFileUpload,
  UPLOAD_LIMITS,
  validateUploadFile,
} from '../lib/storageUploads';

type QueueItemStatus = 'queued' | 'uploading' | 'done' | 'error' | 'cancelled';

interface QueueItem {
  localId: string;
  file: File;
  category: UploadFileCategory;
  progress: number;
  status: QueueItemStatus;
  error?: string;
  uploadedDoc?: UserUploadDoc;
}

interface MultiFileUploaderProps {
  user: User;
  onUploaded?: (doc: UserUploadDoc) => void;
  theme?: 'neon' | 'ubuntu';
  defaultVisibility?: UploadVisibility;
  allowVisibilityToggle?: boolean;
  compact?: boolean;
  disabled?: boolean;
}

function CategoryIcon({
  category,
  className,
}: {
  category: UploadFileCategory;
  className?: string;
}) {
  switch (category) {
    case 'video':
      return <Film className={className} />;
    case 'audio':
      return <FileAudio className={className} />;
    case 'image':
      return <ImageIcon className={className} />;
    default:
      return <FileText className={className} />;
  }
}

export const MultiFileUploader: React.FC<MultiFileUploaderProps> = ({
  user,
  onUploaded,
  theme = 'neon',
  defaultVisibility = 'public',
  allowVisibilityToggle = true,
  compact = false,
  disabled = false,
}) => {
  const isUbuntu = theme === 'ubuntu';
  const inputRef = useRef<HTMLInputElement | null>(null);
  const activeTasksRef = useRef<Map<string, UploadTask>>(new Map());
  const mountedRef = useRef(true);

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [visibility, setVisibility] =
    useState<UploadVisibility>(defaultVisibility);
  const [isDragging, setIsDragging] = useState(false);
  const [batchWarning, setBatchWarning] = useState<string | null>(null);
  const [showStorageHint, setShowStorageHint] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    const tasks = activeTasksRef.current;
    return () => {
      mountedRef.current = false;
      tasks.forEach((task) => {
        try {
          task.cancel();
        } catch {
          // Ignore cancel errors on unmount
        }
      });
      tasks.clear();
    };
  }, []);

  const beginUploadForItem = useCallback(
    (item: QueueItem, targetVisibility: UploadVisibility) => {
      const ownerName =
        user.displayName?.trim() ||
        user.email?.split('@')[0] ||
        'WACHAWI Member';

      setQueue((prev) =>
        prev.map((q) =>
          q.localId === item.localId
            ? { ...q, status: 'uploading', progress: 0, error: undefined }
            : q
        )
      );

      const { task, promise } = startSingleFileUpload({
        file: item.file,
        ownerUid: user.uid,
        ownerName,
        visibility: targetVisibility,
        onProgress: (pct) => {
          if (!mountedRef.current) return;
          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId ? { ...q, progress: pct } : q
            )
          );
        },
      });

      activeTasksRef.current.set(item.localId, task);

      promise
        .then((uploadedDoc) => {
          activeTasksRef.current.delete(item.localId);
          if (!mountedRef.current) return;
          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId
                ? { ...q, status: 'done', progress: 100, uploadedDoc }
                : q
            )
          );
          onUploaded?.(uploadedDoc);
        })
        .catch((err) => {
          activeTasksRef.current.delete(item.localId);
          if (!mountedRef.current) return;
          const msg = err instanceof Error ? err.message : 'Upload failed.';
          if (
            msg.toLowerCase().includes('firebase storage') ||
            msg.toLowerCase().includes('not initialized') ||
            msg.toLowerCase().includes('denied')
          ) {
            setShowStorageHint(true);
          }
          const isCancelled = msg.toLowerCase().includes('cancelled');
          setQueue((prev) =>
            prev.map((q) =>
              q.localId === item.localId
                ? {
                    ...q,
                    status: isCancelled ? 'cancelled' : 'error',
                    error: isCancelled ? undefined : msg,
                  }
                : q
            )
          );
        });
    },
    [onUploaded, user.displayName, user.email, user.uid]
  );

  const enqueueFiles = useCallback(
    (fileList: FileList | File[]) => {
      if (disabled) return;
      setBatchWarning(null);
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      const selected = incoming.slice(0, UPLOAD_LIMITS.MAX_BATCH_FILES);
      if (incoming.length > UPLOAD_LIMITS.MAX_BATCH_FILES) {
        setBatchWarning(
          `Only the first ${UPLOAD_LIMITS.MAX_BATCH_FILES} files were added from this batch.`
        );
      }

      const newItems: QueueItem[] = selected.map((file, idx) => {
        const validationError = validateUploadFile(file);
        return {
          localId: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
          file,
          category: detectUploadCategory(file.type, file.name),
          progress: 0,
          status: validationError ? 'error' : 'queued',
          error: validationError ?? undefined,
        };
      });

      setQueue((prev) => [...newItems, ...prev].slice(0, 36));
    },
    [disabled]
  );

  const handleUploadAllQueued = () => {
    if (disabled) return;
    const queuedItems = queue.filter((q) => q.status === 'queued');
    queuedItems.forEach((item) => beginUploadForItem(item, visibility));
  };

  const handleCancelOrRemove = (localId: string) => {
    const active = activeTasksRef.current.get(localId);
    if (active) {
      try {
        active.cancel();
      } catch {
        // Ignore cancel errors
      }
      activeTasksRef.current.delete(localId);
    }
    setQueue((prev) => prev.filter((q) => q.localId !== localId));
  };

  const handleClearCompleted = () => {
    setQueue((prev) =>
      prev.filter((q) => q.status === 'queued' || q.status === 'uploading')
    );
  };

  const queuedCount = queue.filter((q) => q.status === 'queued').length;
  const uploadingCount = queue.filter((q) => q.status === 'uploading').length;
  const finishedCount = queue.filter(
    (q) => q.status === 'done' || q.status === 'cancelled' || q.status === 'error'
  ).length;

  const accentText = isUbuntu ? 'text-[#E95420]' : 'text-[#38F2FF]';
  const dropzoneIdle = isUbuntu
    ? 'bg-[#2B2B2B] border-white/15 hover:border-[#E95420]/70'
    : 'bg-[#12121E]/80 border-white/15 hover:border-[#38F2FF]/60';
  const dropzoneActive = isUbuntu
    ? 'bg-[#3D2016] border-[#E95420]'
    : 'bg-[#38F2FF]/10 border-[#38F2FF]';
  const primaryBtn = isUbuntu
    ? 'bg-[#E95420] hover:bg-[#f06433] text-white'
    : 'bg-gradient-to-r from-[#FF3B9A] to-[#2CE6FF] hover:brightness-110 text-white';
  const barFill = isUbuntu
    ? 'bg-[#E95420]'
    : 'bg-gradient-to-r from-[#38F2FF] to-[#FF4DA6]';

  return (
    <div className="space-y-3">
      {/* Dropzone */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-label="Upload multiple files"
        onClick={() => {
          if (!disabled) inputRef.current?.click();
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (!disabled && e.dataTransfer.files) {
            enqueueFiles(e.dataTransfer.files);
          }
        }}
        className={`rounded-lg border-2 border-dashed transition-colors cursor-pointer ${
          compact ? 'px-4 py-5' : 'px-6 py-8'
        } ${isDragging ? dropzoneActive : dropzoneIdle} ${
          disabled ? 'opacity-50 cursor-not-allowed' : ''
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          disabled={disabled}
          className="hidden"
          accept="image/*,video/*,audio/*,.pdf,.txt,.md,.csv,.json,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip"
          onChange={(e) => {
            if (e.target.files) {
              enqueueFiles(e.target.files);
              e.target.value = '';
            }
          }}
        />
        <div className="flex flex-col items-center text-center gap-2">
          <UploadCloud className={`w-7 h-7 ${accentText}`} />
          <div className="text-sm font-semibold text-white">
            Drag &amp; drop multiple files here, or click to browse
          </div>
          <p className="text-xs text-zinc-400">
            Videos, audio, images, PDFs &amp; docs · up to{' '}
            {UPLOAD_LIMITS.MAX_BATCH_FILES} files per batch · max 100 MB each
          </p>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {allowVisibilityToggle ? (
          <div className="inline-flex items-center gap-1.5 text-xs">
            <span className="text-zinc-400 mr-1">Visibility:</span>
            <button
              type="button"
              onClick={() => setVisibility('public')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer ${
                visibility === 'public'
                  ? isUbuntu
                    ? 'bg-[#E95420]/20 border-[#E95420] text-white'
                    : 'bg-[#38F2FF]/15 border-[#38F2FF]/60 text-[#38F2FF]'
                  : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Public</span>
            </button>
            <button
              type="button"
              onClick={() => setVisibility('private')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border transition-colors cursor-pointer ${
                visibility === 'private'
                  ? isUbuntu
                    ? 'bg-[#E95420]/20 border-[#E95420] text-white'
                    : 'bg-[#FF4DA6]/15 border-[#FF4DA6]/60 text-[#FF4DA6]'
                  : 'bg-transparent border-white/10 text-zinc-400 hover:text-white'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Private</span>
            </button>
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-2">
          {finishedCount > 0 && (
            <button
              type="button"
              onClick={handleClearCompleted}
              className="px-2.5 py-1.5 text-xs text-zinc-400 hover:text-white border border-white/10 rounded-md cursor-pointer"
            >
              Clear finished
            </button>
          )}
          <button
            type="button"
            disabled={disabled || queuedCount === 0}
            onClick={handleUploadAllQueued}
            className={`inline-flex items-center gap-2 px-4 py-1.5 text-xs font-bold rounded-md transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${primaryBtn}`}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>
              {uploadingCount > 0 && queuedCount === 0
                ? `Uploading ${uploadingCount}...`
                : queuedCount > 0
                  ? `Upload ${queuedCount} ${queuedCount === 1 ? 'File' : 'Files'}`
                  : 'Queue Empty'}
            </span>
          </button>
        </div>
      </div>

      {/* Batch Warning */}
      {batchWarning && (
        <div
          role="status"
          className="px-3 py-2 text-xs rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-200 flex items-center gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{batchWarning}</span>
        </div>
      )}

      {/* Firebase Storage Setup Hint */}
      {showStorageHint && (
        <div
          role="alert"
          className="px-3.5 py-3 text-xs rounded-md bg-red-950/50 border border-red-500/40 text-red-100 space-y-1.5"
        >
          <p className="font-semibold">
            Firebase Storage needs to be enabled before files can upload.
          </p>
          <p className="text-red-200/90 leading-relaxed">
            Open Firebase Console → Storage, click Get Started, and ensure
            rules allow authenticated writes to{' '}
            <code className="font-mono">uploads/{'{uid}'}/**</code>.
          </p>
          <a
            href={FIREBASE_STORAGE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold underline text-white hover:text-[#38F2FF]"
          >
            <span>Open Firebase Storage Console</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      )}

      {/* Queue List */}
      {queue.length > 0 && (
        <ul className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden bg-[#12121E]/70">
          {queue.map((item) => (
            <li
              key={item.localId}
              className={`px-3.5 py-2.5 flex items-center gap-3 ${
                isUbuntu ? 'bg-[#1E1E1E]' : ''
              }`}
            >
              <CategoryIcon
                category={item.category}
                className={`w-4 h-4 shrink-0 ${
                  item.status === 'done'
                    ? 'text-[#C8FF00]'
                    : item.status === 'error'
                      ? 'text-red-400'
                      : accentText
                }`}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-white truncate">
                    {item.file.name}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-zinc-400 shrink-0">
                    {item.status === 'uploading'
                      ? `${item.progress}%`
                      : item.status === 'done'
                        ? 'Uploaded'
                        : item.status === 'cancelled'
                          ? 'Cancelled'
                          : formatFileSize(item.file.size)}
                  </span>
                </div>

                {(item.status === 'uploading' || item.status === 'done') && (
                  <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        item.status === 'done' ? 'bg-[#C8FF00]' : barFill
                      }`}
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}

                {item.status === 'error' && item.error && (
                  <p className="text-[11px] text-red-300 leading-snug">
                    {item.error}
                  </p>
                )}
              </div>

              {item.status === 'done' ? (
                <CheckCircle2 className="w-4 h-4 text-[#C8FF00] shrink-0" />
              ) : null}

              <button
                type="button"
                onClick={() => handleCancelOrRemove(item.localId)}
                aria-label={
                  item.status === 'uploading' ? 'Cancel upload' : 'Remove file'
                }
                title={item.status === 'uploading' ? 'Cancel upload' : 'Remove'}
                className="p-1 text-zinc-400 hover:text-white rounded cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
