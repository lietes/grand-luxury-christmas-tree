import { Suspense, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import {
  Bloom,
  ChromaticAberration,
  EffectComposer,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { BlendFunction, ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';

import { Foliage } from './components/3D/Foliage';
import { Ornaments } from './components/3D/Ornaments';
import { PhotoOrnaments } from './components/3D/PhotoOrnaments';
import { CameraRig } from './components/3D/CameraRig';
import { LuxuryStage } from './components/3D/LuxuryStage';
import { SnowAndBokeh } from './components/3D/SnowAndBokeh';
import { treeRuntime, useTreeStore } from './stores/useTreeStore';

/**
 * Dynamic Cinema Post-Processing Pipeline:
 *  - High-intensity Mipmap Bloom for liquid gold, fairy lights, and the Imperial Tree Topper
 *  - Subtle burst-reactive Chromatic Aberration during Chaos explosion
 *  - Editorial Vignette + ACES Filmic Tone Mapping
 */
function CinematicPostProcessing() {
  const chromaticOffset = useMemo(() => new THREE.Vector2(0.00035, 0.00035), []);

  useFrame(() => {
    const burst = Math.min(1, treeRuntime.burstVelocity * 0.45);
    const val = 0.00028 + burst * 0.0014;
    chromaticOffset.set(val, val);
  });

  return (
    <EffectComposer multisampling={4} enableNormalPass={false}>
      <Bloom
        mipmapBlur
        luminanceThreshold={0.95}
        luminanceSmoothing={0.22}
        intensity={1.18}
        radius={0.68}
      />
      <ChromaticAberration
        blendFunction={BlendFunction.NORMAL}
        offset={chromaticOffset}
        radialModulation
        modulationOffset={0.48}
      />
      <Vignette eskil={false} offset={0.26} darkness={0.72} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}

/**
 * Procedural Haute-Joaillerie Studio Environment Map.
 * Uses pure procedural Lightformers (zero external HDRI fetch failures) so
 * metallic 24K gold baubles, ribbons, and the Tree Topper exhibit liquid-mirror speculars.
 */
function StudioEnvironment() {
  return (
    <Environment resolution={512} frames={1}>
      {/* Overhead warm champagne studio softbox */}
      <Lightformer
        form="ring"
        intensity={3.4}
        color="#ffe6a8"
        scale={10}
        position={[0, 10, 0]}
        rotation={[Math.PI / 2, 0, 0]}
      />
      {/* Key gold gallery reflector — Front-Right */}
      <Lightformer
        form="rect"
        intensity={4.2}
        color="#ffd478"
        scale={[6, 12, 1]}
        position={[9, 3, 7]}
        target={[0, 0, 0]}
      />
      {/* Soft ivory fill reflector — Front-Left */}
      <Lightformer
        form="rect"
        intensity={2.4}
        color="#fff4d6"
        scale={[5, 10, 1]}
        position={[-9, 2, 6]}
        target={[0, 0, 0]}
      />
      {/* Deep royal-emerald accent rim panel — Rear-Left */}
      <Lightformer
        form="rect"
        intensity={2.8}
        color="#189c68"
        scale={[10, 12, 1]}
        position={[-8, 4, -9]}
        target={[0, 0, 0]}
      />
      {/* Warm amber rim highlight — Rear-Right */}
      <Lightformer
        form="circle"
        intensity={3.6}
        color="#ffbb4d"
        scale={6}
        position={[8, 6, -8]}
        target={[0, 0, 0]}
      />
      {/* Floor gold bounce strip */}
      <Lightformer
        form="ring"
        intensity={1.6}
        color="#d9a441"
        scale={14}
        position={[0, -7, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      />
    </Environment>
  );
}

/**
 * Theatrical Three-Point Luxury Lighting Rig with gentle living candle shimmer.
 */
function LuxuryLighting() {
  const baseLightRef = useRef<THREE.PointLight>(null);

  useFrame((state) => {
    if (baseLightRef.current) {
      const t = state.clock.elapsedTime;
      baseLightRef.current.intensity = 4.2 + Math.sin(t * 2.2) * 0.55;
    }
  });

  return (
    <>
      <ambientLight intensity={0.22} color="#c5e3d6" />
      <hemisphereLight args={['#ffebc2', '#031d14', 0.55]} />

      {/* Hero champagne key spotlight sculpting tiered emerald boughs & gold speculars */}
      <spotLight
        position={[7.5, 10.5, 9.5]}
        angle={0.48}
        penumbra={0.85}
        intensity={145}
        color="#ffe2a3"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0002}
      />

      {/* Emerald rim directional light separating dark spruce silhouette from midnight void */}
      <directionalLight position={[-8, 6, -7]} intensity={0.95} color="#128255" />

      {/* Warm golden counter-rim from right rear */}
      <directionalLight position={[7, 4.5, -8]} intensity={1.1} color="#f5af42" />

      {/* Golden pedestal uplight kissing the underside of lower boughs & gift ribbons */}
      <pointLight
        ref={baseLightRef}
        position={[0, -3.5, 2.2]}
        color="#ffc966"
        intensity={3.4}
        distance={9}
        decay={2}
      />
    </>
  );
}

export function Scene() {
  const setSelectedPhotoId = useTreeStore((s) => s.setSelectedPhotoId);

  return (
    <div className="fixed inset-0 w-full h-full bg-[#020605]">
      <Canvas
        dpr={[1.5, 2]}
        shadows="percentage"
        camera={{ position: [0, 0.78, 15.7], fov: 42, near: 0.1, far: 110 }}
        gl={{
          antialias: true,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.02,
          stencil: false,
        }}
        onPointerMissed={() => setSelectedPhotoId(null)}
      >
        <color attach="background" args={['#020605']} />
        <fog attach="fog" args={['#020605', 16, 36]} />

        <Suspense fallback={null}>
          <StudioEnvironment />
          <LuxuryLighting />

          {/* Core 3D Experience Layers */}
          <LuxuryStage />
          <Foliage />
          <Ornaments />
          <PhotoOrnaments />
          <SnowAndBokeh />

          {/* Master State Machine & Strict Camera Lock Rig */}
          <CameraRig />

          {/* High-Intensity Cinema Post-Processing */}
          <CinematicPostProcessing />
        </Suspense>
      </Canvas>
    </div>
  );
}
export default Scene;
