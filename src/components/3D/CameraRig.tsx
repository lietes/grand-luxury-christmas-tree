import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { treeRuntime, useTreeStore } from '../../stores/useTreeStore';

// Imperial Hero Front Framing (STRICT LOCK TARGET when interactionStrength >= 0.5)
// Majestically fills the viewport while framing both the gilded plinth and Tree Topper halo!
const HERO_RADIUS = 15.1;
const HERO_Y = 0.78;
const HERO_LOOK_Y = 0.48;

/**
 * CameraRig + Master State Machine Synchronizer.
 *
 * STRICT CAMERA LOCK RULE:
 *  - When interactionStrength >= 0.5 (Tree Formed):
 *      Force camera smoothly back to Imperial Front Lock [0, HERO_Y, HERO_RADIUS].
 *      COMPLETELY IGNORE hand palm / mouse XY coordinates to preserve grandeur.
 *  - When interactionStrength < 0.5 (Chaos Unleashed):
 *      Map palm center (or mouse pointer fallback) XY coordinates into smooth
 *      spherical camera parallax orbit so the user can explore floating fragments
 *      and Polaroid memories.
 */
export function CameraRig() {
  const { camera } = useThree();
  const syncInteractionStrength = useTreeStore((s) => s.syncInteractionStrength);
  const setSelectedPhotoId = useTreeStore((s) => s.setSelectedPhotoId);

  const smoothAzimuthRef = useRef(0);
  const smoothElevationRef = useRef(HERO_Y);
  const smoothRadiusRef = useRef(HERO_RADIUS);
  const lookTargetRef = useRef(new THREE.Vector3(0, HERO_LOOK_Y, 0));
  const lastSyncRef = useRef(0);

  // Mouse pointer fallback for XY parallax when webcam hand tracking is not actively driving pointer
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (treeRuntime.handControllingPointer) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      const ny = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
      treeRuntime.pointerX = nx;
      treeRuntime.pointerY = ny;
    };

    const handlePointerLeave = () => {
      if (treeRuntime.handControllingPointer) return;
      treeRuntime.pointerX = 0;
      treeRuntime.pointerY = 0;
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, []);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    // 1. Advance master interactionStrength smoothly toward targetStrength
    const prevStrength = treeRuntime.interactionStrength;
    const nextStrength = THREE.MathUtils.damp(
      prevStrength,
      treeRuntime.targetStrength,
      2.35,
      dt
    );
    treeRuntime.interactionStrength = nextStrength;
    treeRuntime.burstVelocity = THREE.MathUtils.damp(
      treeRuntime.burstVelocity,
      Math.abs(nextStrength - prevStrength) / Math.max(0.001, dt),
      5.0,
      dt
    );

    // Release any focused Polaroid when reforming back into Tree state
    if (prevStrength < 0.5 && nextStrength >= 0.5) {
      setSelectedPhotoId(null);
    }

    // Sync to Zustand store at ~15Hz for crisp HUD progress bar & lock badge without frame overhead
    if (t - lastSyncRef.current > 0.065) {
      lastSyncRef.current = t;
      syncInteractionStrength(nextStrength);
    }

    // 2. STRICT CAMERA LOCK LOGIC
    const isLocked = nextStrength >= 0.5;

    let desiredAzimuth = 0;
    let desiredElevation = HERO_Y;
    let desiredRadius = HERO_RADIUS;
    let desiredLookY = HERO_LOOK_Y;

    if (!isLocked) {
      // UNLOCKED (Chaos Unleashed, interactionStrength < 0.5):
      // Smooth fade-in from 0.5 -> 0.15 prevents any abrupt jump across the 0.5 boundary
      const unlockBlend = THREE.MathUtils.smoothstep(0.5 - nextStrength, 0.0, 0.35);

      // Map Palm / Mouse XY [-1, 1] into sweeping cinematic parallax orbit
      desiredAzimuth = treeRuntime.pointerX * 1.38 * unlockBlend;
      desiredElevation = HERO_Y + treeRuntime.pointerY * 3.15 * unlockBlend;
      desiredRadius = THREE.MathUtils.lerp(HERO_RADIUS, 14.4, unlockBlend);
      desiredLookY = THREE.MathUtils.lerp(HERO_LOOK_Y, 0.55, unlockBlend);
    } else {
      // LOCKED (Tree Formed, interactionStrength >= 0.5):
      // Force strictly to imperial front center; ignore ALL hand & mouse XY movement.
      // Only a microscopic cinema-camera breathing drift (imperceptible, preserves symmetry).
      desiredAzimuth = 0;
      desiredElevation = HERO_Y + Math.sin(t * 0.45) * 0.04;
      desiredRadius = HERO_RADIUS;
      desiredLookY = HERO_LOOK_Y;
    }

    // Stronger restorative lock pull when >= 0.5, silk-smooth orbit tracking when < 0.5
    const dampLambda = isLocked ? 4.4 : 3.2;
    smoothAzimuthRef.current = THREE.MathUtils.damp(
      smoothAzimuthRef.current,
      desiredAzimuth,
      dampLambda,
      dt
    );
    smoothElevationRef.current = THREE.MathUtils.damp(
      smoothElevationRef.current,
      desiredElevation,
      dampLambda,
      dt
    );
    smoothRadiusRef.current = THREE.MathUtils.damp(
      smoothRadiusRef.current,
      desiredRadius,
      dampLambda,
      dt
    );

    const az = smoothAzimuthRef.current;
    const rad = smoothRadiusRef.current;

    camera.position.set(
      Math.sin(az) * rad,
      smoothElevationRef.current,
      Math.cos(az) * rad
    );

    lookTargetRef.current.y = THREE.MathUtils.damp(
      lookTargetRef.current.y,
      desiredLookY,
      4.0,
      dt
    );
    camera.lookAt(lookTargetRef.current);
  });

  return null;
}
