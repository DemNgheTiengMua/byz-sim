import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileJson, FileSpreadsheet, Upload, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import AnimatedFileUpload from '@/components/smoothui/animated-file-upload';
import SmoothButton from '@/components/smoothui/smooth-button';
import { DATA_EXTENSIONS } from '@/core/constants';
import {
  extractFilesFromDataTransfer,
  hasDirectoryInDataTransfer,
} from '@/core/datasource';
import { cn } from '@/lib/utils';

interface FolderDropUploadProps {
  disabled?: boolean;
  onFilesIngest: (files: File[]) => Promise<void>;
  compact?: boolean;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isSupportedDataFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  const dot = lower.lastIndexOf('.');
  return dot >= 0 && DATA_EXTENSIONS.has(lower.slice(dot));
}

export function FolderDropUpload({
  disabled = false,
  onFilesIngest,
  compact = false,
}: FolderDropUploadProps) {
  const shouldReduceMotion = Boolean(useReducedMotion());
  const [isTraversing, setIsTraversing] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[] | null>(null);
  const isBusy = disabled || isTraversing;

  useEffect(() => {
    if (!pendingFiles) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPendingFiles(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingFiles]);

  const queueForConfirmation = (files: File[]) => {
    if (files.length === 0) return;
    setPendingFiles(files);
  };

  const handleConfirmPending = async () => {
    if (!pendingFiles || pendingFiles.length === 0) return;
    const batch = pendingFiles;
    setPendingFiles(null);
    await onFilesIngest(batch);
  };

  const handleDropCapture = async (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    const hasDir = hasDirectoryInDataTransfer(e.dataTransfer);
    if (!hasDir) return;

    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;

    setIsTraversing(true);
    try {
      const extracted = await extractFilesFromDataTransfer(e.dataTransfer);
      if (extracted.length > 0) {
        queueForConfirmation(extracted);
      }
    } finally {
      setIsTraversing(false);
    }
  };

  const confirmDialog =
    typeof document !== 'undefined'
      ? createPortal(
          <AnimatePresence>
            {pendingFiles && (
              <motion.div
                animate={{ opacity: 1 }}
                aria-labelledby="batch-upload-dialog-title"
                aria-modal="true"
                className="fixed inset-0 z-[100] flex items-center justify-center bg-background/75 p-4 backdrop-blur-sm"
                exit={{ opacity: 0 }}
                initial={{ opacity: 0 }}
                onClick={() => setPendingFiles(null)}
                role="dialog"
                transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.16 }}
              >
                <motion.div
                  animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                  className="w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl"
                  exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
                  initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
                  onClick={(e) => e.stopPropagation()}
                  transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18 }}
                >
                  <div className="flex items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
                    <div className="space-y-1">
                      <h3
                        className="font-display text-base font-bold text-foreground"
                        id="batch-upload-dialog-title"
                      >
                        Load {pendingFiles.length} file{pendingFiles.length === 1 ? '' : 's'} into
                        workspace?
                      </h3>
                      <p className="text-pretty text-xs text-muted-foreground">
                        Files stay local in browser memory and are never uploaded to any server.
                      </p>
                    </div>
                    <button
                      aria-label="Cancel file load"
                      className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={() => setPendingFiles(null)}
                      type="button"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <ul className="max-h-60 divide-y divide-border/60 overflow-y-auto px-5 py-2">
                    {pendingFiles.slice(0, 20).map((file, idx) => {
                      const supported = isSupportedDataFile(file.name);
                      const isCsv = file.name.toLowerCase().endsWith('.csv');
                      return (
                        <li
                          key={`${file.name}-${file.size}-${idx}`}
                          className="flex items-center justify-between gap-3 py-2 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {isCsv ? (
                              <FileSpreadsheet className="h-3.5 w-3.5 shrink-0 text-brand" />
                            ) : (
                              <FileJson className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            )}
                            <span
                              className={cn(
                                'truncate font-mono',
                                supported ? 'text-foreground' : 'text-muted-foreground line-through'
                              )}
                              title={file.name}
                            >
                              {file.name}
                            </span>
                          </div>
                          <span className="shrink-0 font-mono text-muted-foreground tabular-nums">
                            {formatFileSize(file.size)}
                          </span>
                        </li>
                      );
                    })}
                    {pendingFiles.length > 20 && (
                      <li className="py-2 font-mono text-xs text-muted-foreground tabular-nums">
                        +{pendingFiles.length - 20} more files in selection
                      </li>
                    )}
                  </ul>

                  <div className="flex items-center justify-end gap-2 border-t border-border/80 bg-background/40 px-5 py-3.5">
                    <SmoothButton
                      className="min-h-9 px-3.5 text-xs"
                      onClick={() => setPendingFiles(null)}
                      size="sm"
                      type="button"
                      variant="outline"
                    >
                      Cancel
                    </SmoothButton>
                    <SmoothButton
                      className="min-h-9 px-4 text-xs"
                      disabled={isBusy}
                      onClick={() => void handleConfirmPending()}
                      prefix={<Upload className="h-3.5 w-3.5" />}
                      size="sm"
                      type="button"
                      variant="candy"
                    >
                      Load {pendingFiles.length} File{pendingFiles.length === 1 ? '' : 's'}
                    </SmoothButton>
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )
      : null;

  return (
    <>
      <div onDropCapture={handleDropCapture}>
        <AnimatedFileUpload
          accept=".csv,.json,.geojson"
          compact={compact}
          disabled={isBusy}
          dragTitle="Release to preview & auto-fill steps"
          multiple
          onFilesSelected={(files) => {
            if (files.length > 0) {
              void onFilesIngest(files);
            }
          }}
          showFileList={false}
          stateless
          subtitle={
            isTraversing
              ? 'Scanning dropped folder...'
              : disabled
                ? 'Verifying files & matching steps...'
                : 'Auto-detects .csv, .json, and .geojson files into matching steps'
          }
          title="Drop a folder or click to select files"
        />
      </div>
      {confirmDialog}
    </>
  );
}
