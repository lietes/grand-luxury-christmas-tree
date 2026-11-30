import * as THREE from 'three';
import { create } from 'zustand';
import { createCuratedDefaultMemories } from '../utils/proceduralMemories';

export type HandStatus = 'idle' | 'loading' | 'active' | 'denied' | 'error';
export type HandGesture = 'none' | 'open' | 'closed';

export interface PhotoMemory {
  id: string;
  name: string;
  caption: string;
  url: string;
  texture: THREE.Texture;
  isDefault: boolean;
  aspectRatio: number;
}

/**
 * Zero-allocation high-frequency runtime telemetry shared across R3F useFrame loops.
 * Avoids triggering React re-renders 120 times per second while remaining synchronized
 * with the Zustand store.
 */
export const treeRuntime = {
  /** Current smoothly damped interactionStrength (STRICT INITIAL VALUE: 1.0) */
  interactionStrength: 1.0,
  /** Target interactionStrength (1.0 = Tree Formed, 0.0 = Chaos Unleashed) */
  targetStrength: 1.0,
  /** Normalized [-1, 1] pointer from hand palm or mouse */
  pointerX: 0,
  pointerY: 0,
  /** Whether hand tracking is currently providing live coordinates */
  handControllingPointer: false,
  /** Smooth instantaneous transition velocity for burst bloom & chromatic shimmer */
  burstVelocity: 0,
};

interface TreeStoreState {
  /**
   * 1.0 = Tree Formed (Orderly Grand Spruce)
   * 0.0 = Chaos Unleashed (Exploded Celestial Galaxy)
   * MUST initialize to 1.0 on page load.
   */
  interactionStrength: number;
  targetInteractionStrength: number;

  /** Gesture & Vision State */
  gestureEnabled: boolean;
  handStatus: HandStatus;
  handGesture: HandGesture;
  handDetected: boolean;
  handOpenness: number;
  handError: string | null;

  /** Photo Memories */
  photos: PhotoMemory[];
  hasUserUploaded: boolean;
  selectedPhotoId: string | null;
  galleryOpen: boolean;

  /** Actions */
  setTargetInteractionStrength: (value: number) => void;
  syncInteractionStrength: (value: number) => void;
  toggleFormation: () => void;

  setGestureEnabled: (enabled: boolean) => void;
  setHandTelemetry: (patch: {
    handStatus?: HandStatus;
    handGesture?: HandGesture;
    handDetected?: boolean;
    handOpenness?: number;
    handError?: string | null;
  }) => void;

  initDefaultMemories: () => void;
  addPhotos: (files: FileList | File[]) => Promise<number>;
  removePhoto: (id: string) => void;
  clearUserPhotos: () => void;
  setSelectedPhotoId: (id: string | null) => void;
  setGalleryOpen: (open: boolean) => void;
}

function loadImageTexture(file: File): Promise<PhotoMemory> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      // Normalize high-res uploads to an optimal GPU square/aspect-preserving canvas (max 1024px)
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0, w, h);

      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 16;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = true;
      texture.needsUpdate = true;

      const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 26) || 'Holiday Memory';

      resolve({
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        name: file.name,
        caption: cleanName,
        url: objectUrl,
        texture,
        isDefault: false,
        aspectRatio: img.naturalWidth / Math.max(1, img.naturalHeight),
      });
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

export const useTreeStore = create<TreeStoreState>((set, get) => ({
  // STRICT REQUIREMENT: Initial state MUST be 1.0 (Perfectly Formed Tree)
  interactionStrength: 1.0,
  targetInteractionStrength: 1.0,

  gestureEnabled: false,
  handStatus: 'idle',
  handGesture: 'none',
  handDetected: false,
  handOpenness: 0,
  handError: null,

  photos: [],
  hasUserUploaded: false,
  selectedPhotoId: null,
  galleryOpen: false,

  setTargetInteractionStrength: (value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    treeRuntime.targetStrength = clamped;
    if (Math.abs(get().targetInteractionStrength - clamped) > 0.001) {
      set({ targetInteractionStrength: clamped });
    }
  },

  syncInteractionStrength: (value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    if (Math.abs(get().interactionStrength - clamped) > 0.012) {
      set({ interactionStrength: clamped });
    }
  },

  toggleFormation: () => {
    const next = treeRuntime.targetStrength >= 0.5 ? 0.0 : 1.0;
    treeRuntime.targetStrength = next;
    set({ targetInteractionStrength: next });
  },

  setGestureEnabled: (enabled: boolean) => {
    if (!enabled) {
      treeRuntime.handControllingPointer = false;
      set({
        gestureEnabled: false,
        handStatus: 'idle',
        handGesture: 'none',
        handDetected: false,
        handError: null,
      });
    } else {
      set({ gestureEnabled: true, handError: null });
    }
  },

  setHandTelemetry: (patch) => {
    set((state) => ({ ...state, ...patch }));
  },

  initDefaultMemories: () => {
    if (get().photos.length > 0) return;
    const defaults = createCuratedDefaultMemories();
    set({ photos: defaults, hasUserUploaded: false });
  },

  addPhotos: async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return 0;

    const loaded = await Promise.allSettled(files.map(loadImageTexture));
    const validPhotos: PhotoMemory[] = [];
    for (const result of loaded) {
      if (result.status === 'fulfilled') {
        validPhotos.push(result.value);
      }
    }
    if (validPhotos.length === 0) return 0;

    set((state) => {
      // On first real upload, gently replace curated placeholder art so user's memories shine
      let existing = state.photos;
      if (!state.hasUserUploaded) {
        existing.forEach((p) => p.texture.dispose());
        existing = [];
      }
      const combined = [...existing, ...validPhotos].slice(0, 36);
      return {
        photos: combined,
        hasUserUploaded: true,
        galleryOpen: true,
      };
    });

    return validPhotos.length;
  },

  removePhoto: (id: string) => {
    set((state) => {
      const target = state.photos.find((p) => p.id === id);
      if (target) {
        target.texture.dispose();
        if (!target.isDefault && target.url.startsWith('blob:')) {
          URL.revokeObjectURL(target.url);
        }
      }
      const remaining = state.photos.filter((p) => p.id !== id);
      return {
        photos: remaining,
        selectedPhotoId: state.selectedPhotoId === id ? null : state.selectedPhotoId,
        hasUserUploaded: remaining.some((p) => !p.isDefault),
      };
    });
  },

  clearUserPhotos: () => {
    set((state) => {
      state.photos.forEach((p) => {
        p.texture.dispose();
        if (!p.isDefault && p.url.startsWith('blob:')) {
          URL.revokeObjectURL(p.url);
        }
      });
      const defaults = createCuratedDefaultMemories();
      return {
        photos: defaults,
        hasUserUploaded: false,
        selectedPhotoId: null,
      };
    });
  },

  setSelectedPhotoId: (id) => set({ selectedPhotoId: id }),
  setGalleryOpen: (open) => set({ galleryOpen: open }),
}));
