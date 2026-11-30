import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Images, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { useTreeStore } from '../../stores/useTreeStore';

/**
 * Floating bottom-right "Upload Memories" batch photo uploader & Polaroid gallery manager.
 * Supports multi-file selection (<input type="file" multiple />) and drag-and-drop anywhere.
 */
export function Uploader() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const photos = useTreeStore((s) => s.photos);
  const hasUserUploaded = useTreeStore((s) => s.hasUserUploaded);
  const galleryOpen = useTreeStore((s) => s.galleryOpen);
  const setGalleryOpen = useTreeStore((s) => s.setGalleryOpen);
  const addPhotos = useTreeStore((s) => s.addPhotos);
  const removePhoto = useTreeStore((s) => s.removePhoto);
  const clearUserPhotos = useTreeStore((s) => s.clearUserPhotos);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  };

  const handleFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadingCount(fileList.length);
    try {
      const added = await addPhotos(fileList);
      if (added > 0) {
        showToast(
          added === 1
            ? '1 memory framed in 24K gold on the tree'
            : `${added} memories hung across the emerald boughs`
        );
      }
    } finally {
      setUploadingCount(0);
    }
  };

  // Global drag-and-drop photo support across the full viewport
  useEffect(() => {
    let dragCounter = 0;

    const onDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragCounter += 1;
      setIsDragging(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
    };

    const onDragLeave = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      dragCounter = Math.max(0, dragCounter - 1);
      if (dragCounter === 0) setIsDragging(false);
    };

    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      dragCounter = 0;
      setIsDragging(false);
      if (e.dataTransfer?.files?.length) {
        void handleFiles(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  return (
    <>
      {/* Full-viewport gilded drag-and-drop overlay */}
      {isDragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020806]/80 backdrop-blur-md pointer-events-none">
          <div className="luxury-glass rounded-2xl px-12 py-10 text-center shadow-goldGlowStrong border-[#f5d57a]/60">
            <Sparkles className="w-10 h-10 mx-auto mb-4 text-[#f5d57a]" />
            <p className="font-display text-2xl tracking-[0.18em] gold-shimmer-text uppercase">
              Drop Your Memories
            </p>
            <p className="mt-2 font-serif italic text-base text-[#e6d5ad]/80">
              Each photograph will be framed in archival ivory &amp; 24K gold
            </p>
          </div>
        </div>
      )}

      {/* Subtle upload confirmation toast */}
      {toast && (
        <div className="fixed bottom-24 right-6 z-40 luxury-glass rounded-full px-5 py-2.5 shadow-goldGlow flex items-center gap-2.5 animate-fade-in">
          <Sparkles className="w-3.5 h-3.5 text-[#f7d87c]" />
          <span className="text-xs tracking-wide text-[#f7e7c2]">{toast}</span>
        </div>
      )}

      {/* Bottom-right floating Upload Memories dock & collapsible gallery drawer */}
      <div className="fixed bottom-6 right-6 z-30 flex flex-col items-end gap-3 pointer-events-auto">
        {galleryOpen && (
          <div className="luxury-glass rounded-2xl p-4 w-[312px] sm:w-[356px] shadow-goldGlow">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#e8c15a]/20">
              <div>
                <h3 className="font-display text-xs tracking-[0.2em] uppercase text-[#f7de9c]">
                  {hasUserUploaded ? 'Your Polaroid Archive' : 'Curated Keepsakes'}
                </h3>
                <p className="text-[11px] text-[#cbb990]/75 mt-0.5">
                  {photos.length} framed · Unleash Chaos to view up close
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {hasUserUploaded && (
                  <button
                    type="button"
                    onClick={clearUserPhotos}
                    title="Restore default curated art"
                    className="p-1.5 rounded-lg text-[#d8be7c]/75 hover:text-[#fff2c6] hover:bg-[#e8c15a]/15 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setGalleryOpen(false)}
                  title="Close drawer"
                  className="p-1.5 rounded-lg text-[#d8be7c]/75 hover:text-[#fff2c6] hover:bg-[#e8c15a]/15 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {photos.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#cbb990]/70">
                No memories hung yet. Upload photos to adorn the tree.
              </div>
            ) : (
              <div className="flex gap-2.5 overflow-x-auto pb-2 luxury-scroll">
                {photos.map((photo) => (
                  <div
                    key={photo.id}
                    className="group relative flex-shrink-0 w-[86px] bg-[#f7f1e3] p-1 pb-3 rounded-sm shadow-md ring-1 ring-[#e8c15a]/50"
                  >
                    <div className="w-full h-[74px] overflow-hidden bg-[#0a130f]">
                      <img
                        src={photo.url}
                        alt={photo.caption}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="mt-1 text-[8px] text-center text-[#3a301e] truncate font-medium">
                      {photo.caption}
                    </p>
                    <button
                      type="button"
                      onClick={() => removePhoto(photo.id)}
                      title="Remove photo"
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#1a070b] border border-[#e8c15a]/60 text-[#f5d57a] opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity hover:bg-[#8a1228]"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Hidden multi-file input */}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            void handleFiles(e.target.files);
            e.target.value = '';
          }}
        />

        <div className="flex items-center gap-2.5">
          {/* Toggle Gallery Tray Pill */}
          <button
            type="button"
            onClick={() => setGalleryOpen(!galleryOpen)}
            className="luxury-glass luxury-glass-hover rounded-full px-3.5 py-3 text-[#f2da99] flex items-center gap-2 transition-all duration-300"
            title="Inspect framed Polaroid memories"
          >
            <Images className="w-4 h-4 text-[#e8c15a]" />
            <span className="text-xs font-medium tracking-wider">{photos.length}</span>
          </button>

          {/* Primary Floating "Upload Memories" Haute-Luxury CTA */}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            disabled={uploadingCount > 0}
            className="group relative overflow-hidden rounded-full px-6 py-3 flex items-center gap-2.5 bg-gradient-to-r from-[#b8892b] via-[#e9c460] to-[#c99935] text-[#0b130f] font-semibold shadow-goldGlow hover:shadow-goldGlowStrong transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-70"
          >
            <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/35 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
            <ImagePlus className="w-4 h-4 relative z-10" />
            <span className="relative z-10 font-display text-xs tracking-[0.16em] uppercase">
              {uploadingCount > 0 ? 'Framing...' : 'Upload Memories'}
            </span>
          </button>
        </div>
      </div>
    </>
  );
}
export default Uploader;
