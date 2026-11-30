import { useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { treeRuntime, useTreeStore, type PhotoMemory } from '../../stores/useTreeStore';
import {
  TREE_CONFIG,
  getBoughDroop,
  getTieredTreeRadius,
} from '../../utils/proceduralMemories';

interface PolaroidCardProps {
  photo: PhotoMemory;
  index: number;
  total: number;
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
}

function PolaroidCard({
  photo,
  index,
  total,
  isSelected,
  onToggleSelect,
}: PolaroidCardProps) {
  const groupRef = useRef<THREE.Group>(null);
  const [hovered, setHovered] = useState(false);

  // Reusable scratch math objects
  const targetPos = useMemo(() => new THREE.Vector3(), []);
  const formedQuat = useMemo(() => new THREE.Quaternion(), []);
  const chaosQuat = useMemo(() => new THREE.Quaternion(), []);
  const tiltQuat = useMemo(() => new THREE.Quaternion(), []);
  const tempEuler = useMemo(() => new THREE.Euler(), []);
  const inertiaRef = useRef(1.0);
  const currentScaleRef = useRef(1.0);

  // Deterministic placement in Formed (spiraled heirloom tree frames) and Chaos (gallery constellation)
  const layout = useMemo(() => {
    const safeTotal = Math.max(1, total);
    const frac = (index + 0.5) / safeTotal;

    // Formed position: Spiral gracefully across mid-to-lower boughs facing outward
    const u = 0.20 + frac * 0.58;
    const goldenStep = Math.PI * (3 - Math.sqrt(5));
    const theta = index * goldenStep * 2.1 + 0.45;
    const outerR = getTieredTreeRadius(u, theta);
    const r = outerR * 1.13 + 0.14;
    const y = TREE_CONFIG.baseY + u * TREE_CONFIG.height + getBoughDroop(1.0, u);
    const formed = new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);

    // Chaos position: Curated semi-circular / spherical museum gallery right around viewer's sightline
    // Distributes photos nicely in front and around so every photo is legible and never overlaps
    const ringCount = Math.min(safeTotal, 10);
    const layer = Math.floor(index / ringCount);
    const idxInLayer = index % ringCount;
    const itemsThisLayer = Math.min(ringCount, safeTotal - layer * ringCount);
    const spreadFrac = itemsThisLayer > 1 ? idxInLayer / (itemsThisLayer - 1) - 0.5 : 0;

    // Wide graceful museum gallery arc nestled inside the cleared center of the Chaos nebula
    const chaosAngle = spreadFrac * Math.PI * 1.18 + layer * 0.42;
    const chaosRadius = 4.4 + layer * 1.85 + (index % 2) * 0.55;
    const chaosY =
      0.65 +
      ((index % 3) - 1) * 1.5 +
      (layer - 0.35) * 0.6;

    const chaos = new THREE.Vector3(
      Math.sin(chaosAngle) * chaosRadius,
      chaosY,
      Math.cos(chaosAngle) * chaosRadius * 0.88 + 0.8
    );

    return {
      formed,
      chaos,
      theta,
      phase: index * 1.37 + 0.5,
    };
  }, [index, total]);

  const { camera } = useThree();

  useFrame((state, delta) => {
    const group = groupRef.current;
    if (!group) return;

    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    // Independent graceful inertia (slightly slower than orbs for floating photo-paper weight)
    inertiaRef.current = THREE.MathUtils.damp(
      inertiaRef.current,
      treeRuntime.interactionStrength,
      2.35,
      dt
    );
    const s = inertiaRef.current;
    const rawChaos = 1.0 - s;
    const morph = rawChaos * rawChaos * (3.0 - 2.0 * rawChaos);

    // Subtle floating bob in Chaos mode
    const bobY = Math.sin(t * 0.95 + layout.phase) * 0.22 * morph;
    const swayFormed = Math.sin(t * 1.2 + layout.phase) * 0.045 * s;

    // If user clicked a photo in Chaos mode, glide it gently forward toward hero gallery spotlight
    if (isSelected && morph > 0.45) {
      const forward = new THREE.Vector3(0, 0, -4.6).applyQuaternion(camera.quaternion);
      targetPos.copy(camera.position).add(forward);
      targetPos.y += Math.sin(t * 1.2) * 0.06;
    } else {
      targetPos.set(
        THREE.MathUtils.lerp(layout.formed.x, layout.chaos.x, morph) + swayFormed,
        THREE.MathUtils.lerp(layout.formed.y, layout.chaos.y + bobY, morph),
        THREE.MathUtils.lerp(layout.formed.z, layout.chaos.z, morph)
      );

      // Gentle mid-morph helical flourish
      const swirl = Math.sin(morph * Math.PI);
      if (swirl > 0.001) {
        const ang = swirl * 1.15;
        const cs = Math.cos(ang);
        const ss = Math.sin(ang);
        const nx = targetPos.x * cs - targetPos.z * ss;
        const nz = targetPos.x * ss + targetPos.z * cs;
        targetPos.x = nx;
        targetPos.z = nz;
      }
    }

    group.position.lerp(targetPos, Math.min(1, dt * 6.5));

    // Formed orientation: outward radial face with gentle heirloom pendulum tilt
    tempEuler.set(
      0.16 * s,
      Math.atan2(layout.formed.x, layout.formed.z) + Math.sin(t * 0.9 + layout.phase) * 0.08,
      Math.sin(t * 1.1 + layout.phase) * 0.06
    );
    formedQuat.setFromEuler(tempEuler);

    // Chaos orientation: Billboard directly toward camera with delicate floating elegance
    // ensures every uploaded memory is completely clear and legible!
    chaosQuat.copy(camera.quaternion);
    if (!isSelected) {
      tempEuler.set(
        Math.sin(t * 0.7 + layout.phase) * 0.055,
        Math.sin(t * 0.55 + layout.phase * 1.3) * 0.14,
        Math.cos(t * 0.65 + layout.phase) * 0.045
      );
      tiltQuat.setFromEuler(tempEuler);
      chaosQuat.multiply(tiltQuat);
    }

    // Blend smoothly from tree-hanging angle to camera-facing Billboard
    const targetQuat = formedQuat.clone().slerp(chaosQuat, morph);
    group.quaternion.slerp(targetQuat, Math.min(1, dt * 7.5));

    // Graceful scale-up in Chaos gallery + hover/selection accent
    const desiredScale =
      THREE.MathUtils.lerp(0.76, 1.38, morph) *
      (isSelected && morph > 0.45 ? 1.32 : hovered ? 1.12 : 1.0);
    currentScaleRef.current = THREE.MathUtils.damp(
      currentScaleRef.current,
      desiredScale,
      6.0,
      dt
    );
    group.scale.setScalar(currentScaleRef.current);
  });

  // Preserve image crop nicely inside the classic square Polaroid window
  const photoPlaneScale = useMemo<[number, number, number]>(() => {
    const ar = photo.aspectRatio || 1;
    if (ar > 1.15) {
      return [0.74, Math.max(0.54, 0.74 / Math.min(ar, 1.45)), 1];
    }
    if (ar < 0.85) {
      return [Math.max(0.54, 0.74 * Math.max(ar, 0.68)), 0.74, 1];
    }
    return [0.74, 0.74, 1];
  }, [photo.aspectRatio]);

  return (
    <group
      ref={groupRef}
      position={[layout.formed.x, layout.formed.y, layout.formed.z]}
      onClick={(e) => {
        e.stopPropagation();
        if (treeRuntime.interactionStrength < 0.55) {
          onToggleSelect(photo.id);
        }
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        setHovered(true);
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        setHovered(false);
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Classic Archival Warm-White Polaroid Card Stock */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.88, 1.08, 0.026]} />
        <meshStandardMaterial
          color="#f7f1e3"
          roughness={0.42}
          metalness={0.04}
          emissive="#fff6e0"
          emissiveIntensity={hovered || isSelected ? 0.16 : 0.07}
        />
      </mesh>

      {/* Subtle 24K Gold Foil Outer Trim Frame */}
      <mesh position={[0, 0, -0.002]}>
        <boxGeometry args={[0.915, 1.115, 0.018]} />
        <meshPhysicalMaterial
          color="#f2c962"
          emissive="#c9942a"
          emissiveIntensity={hovered || isSelected ? 0.85 : 0.35}
          metalness={1.0}
          roughness={0.14}
          clearcoat={1.0}
          envMapIntensity={2.2}
        />
      </mesh>

      {/* Recessed Dark Inner Mat Border behind Photo */}
      <mesh position={[0, 0.075, 0.0145]}>
        <planeGeometry args={[0.76, 0.76]} />
        <meshBasicMaterial color="#0b120f" />
      </mesh>

      {/* Glossy Photographic Memory Surface (Balanced luminance so Bloom never washes out photos) */}
      <mesh position={[0, 0.075, 0.016]} scale={photoPlaneScale}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial
          map={photo.texture}
          emissiveMap={photo.texture}
          emissive="#ffffff"
          emissiveIntensity={0.46}
          roughness={0.18}
          metalness={0.02}
        />
      </mesh>

      {/* Engraved Gold Signature Accent Hairline on Polaroid Chin */}
      <mesh position={[0, -0.405, 0.015]}>
        <planeGeometry args={[0.32, 0.008]} />
        <meshBasicMaterial color="#d4af37" />
      </mesh>

      {/* Miniature 24K Gold Hanger Eyelet Ring at Top */}
      <mesh position={[0, 0.585, 0]}>
        <torusGeometry args={[0.055, 0.014, 10, 24]} />
        <meshPhysicalMaterial
          color="#ffe085"
          emissive="#b67f1e"
          emissiveIntensity={0.45}
          metalness={1.0}
          roughness={0.12}
        />
      </mesh>
    </group>
  );
}

export function PhotoOrnaments() {
  const photos = useTreeStore((s) => s.photos);
  const selectedPhotoId = useTreeStore((s) => s.selectedPhotoId);
  const setSelectedPhotoId = useTreeStore((s) => s.setSelectedPhotoId);

  const handleToggleSelect = (id: string) => {
    setSelectedPhotoId(selectedPhotoId === id ? null : id);
  };

  return (
    <group name="PhotoMemoriesLayer">
      {photos.map((photo, index) => (
        <PolaroidCard
          key={photo.id}
          photo={photo}
          index={index}
          total={photos.length}
          isSelected={selectedPhotoId === photo.id}
          onToggleSelect={handleToggleSelect}
        />
      ))}
    </group>
  );
}
