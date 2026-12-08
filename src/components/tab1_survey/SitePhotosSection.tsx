import { Camera, ImagePlus, Loader2, Trash2, Upload, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import {
  PHOTO_CATEGORIES,
  type DepartmentEntity,
  type PhotoCategory,
  type SitePhotoEntity,
} from '../../domain/models';
import {
  captureNativeCameraPhoto,
  readAndCompressImageFile,
  triggerHaptic,
} from '../../services/androidHardware';

interface SitePhotosSectionProps {
  photos: SitePhotoEntity[];
  departments: DepartmentEntity[];
  onAddPhoto: (payload: {
    localFilePath: string;
    caption: string;
    category: PhotoCategory;
    departmentId?: string | null;
    departmentName?: string;
  }) => void;
  onDeletePhoto: (photoId: string) => void;
}

export function SitePhotosSection({
  photos,
  departments,
  onAddPhoto,
  onDeletePhoto,
}: SitePhotosSectionProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<PhotoCategory>('MDF/IDF Rack');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('');
  const [caption, setCaption] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [previewPhoto, setPreviewPhoto] = useState<SitePhotoEntity | null>(null);

  const resolveDepartmentTag = (): { departmentId: string | null; departmentName: string } => {
    if (!selectedDepartmentId) {
      return { departmentId: null, departmentName: 'Site-Wide / Main MDF' };
    }
    const found = departments.find((d) => d.id === selectedDepartmentId);
    return found
      ? { departmentId: found.id, departmentName: found.name }
      : { departmentId: null, departmentName: 'Site-Wide / Main MDF' };
  };

  const handleTakeCameraPhoto = async () => {
    setUploadError(null);
    setIsProcessing(true);
    try {
      const nativeResult = await captureNativeCameraPhoto();
      if (nativeResult) {
        const deptTag = resolveDepartmentTag();
        onAddPhoto({
          localFilePath: nativeResult.dataUrl,
          caption: caption.trim() || `${selectedCategory} (${deptTag.departmentName})`,
          category: selectedCategory,
          departmentId: deptTag.departmentId,
          departmentName: deptTag.departmentName,
        });
        void triggerHaptic('medium');
        setCaption('');
        setIsProcessing(false);
        return;
      }
      setIsProcessing(false);
      cameraInputRef.current?.click();
    } catch (err) {
      setIsProcessing(false);
      const msg = err instanceof Error ? err.message : 'Unable to capture photo from camera.';
      if (!msg.toLowerCase().includes('cancel')) {
        setUploadError(msg);
      }
    }
  };

  const handleFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Please choose a valid image file (PNG, JPG, or WebP).');
      return;
    }

    setUploadError(null);
    setIsProcessing(true);
    try {
      const dataUrl = await readAndCompressImageFile(file);
      const deptTag = resolveDepartmentTag();
      onAddPhoto({
        localFilePath: dataUrl,
        caption: caption.trim() || file.name.replace(/\.[^.]+$/, ''),
        category: selectedCategory,
        departmentId: deptTag.departmentId,
        departmentName: deptTag.departmentName,
      });
      void triggerHaptic('medium');
      setCaption('');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to save site photo.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <section
      data-testid="site-photos-section"
      aria-labelledby="site-photos-heading"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111C31] p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="site-photos-heading"
            className="text-base font-semibold text-slate-900 dark:text-slate-50"
          >
            Site Survey Photo Evidence
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Capture or upload rack, cabling, ISP demarcation, and floorplan photos compressed locally in SQLite.
          </p>
        </div>
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
          {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
        </span>
      </div>

      {/* Category Selector */}
      <div className="mt-4 space-y-2.5">
        <div
          role="group"
          aria-label="Photo evidence category"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900 p-1"
        >
          {PHOTO_CATEGORIES.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                aria-pressed={active}
                className={`min-h-[38px] rounded-lg px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap truncate ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-sky-700 dark:text-sky-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {/* Department Tag + Caption */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5">
            <label htmlFor="site-photo-department" className="sr-only">
              Tag department or zone
            </label>
            <select
              id="site-photo-department"
              value={selectedDepartmentId}
              onChange={(e) => setSelectedDepartmentId(e.target.value)}
              className="min-h-[42px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            >
              <option value="">Site-Wide / Main MDF</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name} ({dept.buildingOrFloor || 'Building'})
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-7">
            <label htmlFor="site-photo-caption" className="sr-only">
              Photo caption
            </label>
            <input
              id="site-photo-caption"
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Caption (e.g., Admin MDF 22U rack patch panel)"
              className="min-h-[42px] w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Hidden Inputs + Action Buttons */}
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleFileSelected}
          aria-label="Take photo with camera"
          className="hidden"
        />
        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileSelected}
          aria-label="Upload image from device"
          className="hidden"
        />

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleTakeCameraPhoto}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg bg-sky-600 dark:bg-sky-500 px-4 py-2 text-xs font-semibold text-white dark:text-slate-950 hover:bg-sky-500 dark:hover:bg-sky-400 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {isProcessing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Camera className="h-4 w-4" aria-hidden="true" />
            )}
            Take Photo (Camera)
          </button>

          <button
            type="button"
            disabled={isProcessing}
            onClick={() => uploadInputRef.current?.click()}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-sky-500/60 hover:text-sky-700 dark:hover:text-sky-300 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            Upload Image
          </button>
        </div>
      </div>

      {uploadError && (
        <p className="mt-2.5 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
          {uploadError}
        </p>
      )}

      {/* Photo Evidence Gallery */}
      {photos.length === 0 ? (
        <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-800 px-4 py-5 text-xs text-slate-500 dark:text-slate-400">
          <ImagePlus className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          <span>
            No field evidence photos captured yet. Tag a category and department, then capture or upload a photo.
          </span>
        </div>
      ) : (
        <div
          data-testid="site-photo-gallery"
          className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3"
        >
          {photos.map((photo) => (
            <div
              key={photo.id}
              className="group overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70"
            >
              <button
                type="button"
                onClick={() => setPreviewPhoto(photo)}
                aria-label={`View photo ${photo.caption || photo.category}`}
                className="block aspect-[4/3] w-full overflow-hidden bg-slate-900"
              >
                <img
                  src={photo.localFilePath}
                  alt={photo.caption || `${photo.category} site photo`}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                />
              </button>
              <div className="flex items-start justify-between gap-2 px-2.5 py-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                    {photo.caption || 'Untitled Photo'}
                  </p>
                  <p className="truncate text-[11px] font-medium text-sky-700 dark:text-sky-400">
                    {photo.category}
                  </p>
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {photo.departmentName || 'Site-Wide / Main MDF'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onDeletePhoto(photo.id)}
                  aria-label={`Delete photo ${photo.caption || photo.category}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-500/10 hover:text-red-500 transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox Preview */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4"
          onClick={(event) => {
            if (event.target === event.currentTarget) setPreviewPhoto(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={previewPhoto.caption || 'Site photo preview'}
            className="relative max-w-2xl w-full overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-3 text-slate-100">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {previewPhoto.caption || 'Site Photo'}
                </p>
                <p className="truncate text-xs text-slate-400">
                  {previewPhoto.category} · {previewPhoto.departmentName || 'Site-Wide / Main MDF'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                aria-label="Close photo preview"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <img
              src={previewPhoto.localFilePath}
              alt={previewPhoto.caption || previewPhoto.category}
              referrerPolicy="no-referrer"
              className="max-h-[75vh] w-full object-contain bg-slate-950"
            />
          </div>
        </div>
      )}
    </section>
  );
}
