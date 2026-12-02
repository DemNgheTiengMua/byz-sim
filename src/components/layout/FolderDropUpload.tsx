import { useRef, useState } from 'react';
import { FolderUp, Loader2 } from 'lucide-react';
import AnimatedFileUpload from '@/components/smoothui/animated-file-upload';
import { Button } from '@/components/ui/button';
import {
  extractFilesFromDataTransfer,
  hasDirectoryInDataTransfer,
} from '@/core/datasource';

interface FolderDropUploadProps {
  disabled?: boolean;
  onFilesIngest: (files: File[]) => Promise<void>;
}

export function FolderDropUpload({ disabled = false, onFilesIngest }: FolderDropUploadProps) {
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [isTraversing, setIsTraversing] = useState(false);
  const isBusy = disabled || isTraversing;

  const handleDropCapture = async (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDirectoryInDataTransfer(e.dataTransfer)) return;

    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;

    setIsTraversing(true);
    try {
      const extracted = await extractFilesFromDataTransfer(e.dataTransfer);
      if (extracted.length > 0) {
        await onFilesIngest(extracted);
      }
    } finally {
      setIsTraversing(false);
    }
  };

  const handleFolderInput = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files ? Array.from(e.target.files) : [];
    if (selected.length > 0) {
      await onFilesIngest(selected);
    }
    if (folderInputRef.current) {
      folderInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2.5" onDropCapture={handleDropCapture}>
      <AnimatedFileUpload
        accept=".csv,.json,.geojson"
        disabled={disabled || isTraversing}
        multiple
        onFilesSelected={(files) => {
          if (files.length > 0) {
            void onFilesIngest(files);
          }
        }}
        showFileList={false}
        stateless
      />

      <input
        aria-hidden="true"
        className="sr-only"
        multiple
        onChange={handleFolderInput}
        ref={folderInputRef}
        tabIndex={-1}
        type="file"
        {...({ webkitdirectory: '' } as Record<string, string>)}
      />

      <Button
        className="min-h-11 w-full whitespace-normal border-border/90 px-4 py-2.5 text-center text-sm font-medium leading-snug transition-colors hover:border-brand/60 hover:bg-brand/10 hover:text-foreground"
        disabled={isBusy}
        onClick={() => folderInputRef.current?.click()}
        size="default"
        type="button"
        variant="outline"
      >
        {isBusy ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand motion-reduce:animate-none" />
        ) : (
          <FolderUp className="h-4 w-4 shrink-0 text-brand" />
        )}
        <span>
          {isTraversing
            ? 'Scanning directory tree...'
            : disabled
              ? 'Verifying SHA-256 & parsing schema...'
              : 'Browse Folder (B_ket_qua_do / H_du_lieu)'}
        </span>
      </Button>
    </div>
  );
}
