import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { MeshReflectorMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { treeRuntime } from '../../stores/useTreeStore';
import { TREE_CONFIG } from '../../utils/proceduralMemories';

const AURA_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const AURA_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - vec2(0.5);
    // Elongated theatrical cathedral aura framing the spruce silhouette
    vec2 treeP = vec2(p.x * 1.45, (p.y + 0.04) * 1.05);
    float r = length(treeP);

    float emeraldAura = exp(-r * r * 7.2) * 0.42;
    // Warm golden crown glow behind the Tree Topper
    vec2 crownP = vec2(p.x * 1.6, (p.y - 0.28) * 1.45);
    float crownR = length(crownP);
    float goldAura = exp(-crownR * crownR * 12.0) * (0.28 + 0.12 * (1.0 - uStrength));

    // Gentle pulse
    float breathe = 0.92 + 0.08 * sin(uTime * 0.8);

    vec3 col =
      vec3(0.025, 0.21, 0.145) * emeraldAura * breathe +
      vec3(0.85, 0.62, 0.22) * goldAura * breathe;

    float edgeFade = smoothstep(0.5, 0.14, length(p));
    gl_FragColor = vec4(col, edgeFade);
  }
`;

/**
 * Architectural Gallery Stage:
 *  - High-resolution Reflective Obsidian-Emerald Marble Floor
 *  - Gilded Dual-Tiered Pedestal Plinth with 24K Brass Inlay Rings
 *  - Theatrical Chiaroscuro Emerald-Gold Backdrop Aura
 */
export function LuxuryStage() {
  const auraMatRef = useRef<THREE.ShaderMaterial>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const plinthGroupRef = useRef<THREE.Group>(null);

  const auraUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uStrength: { value: 1.0 },
    }),
    []
  );

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const strength = treeRuntime.interactionStrength;

    if (auraMatRef.current) {
      auraMatRef.current.uniforms.uTime.value = t;
      auraMatRef.current.uniforms.uStrength.value = strength;
    }

    if (outerRingRef.current) {
      outerRingRef.current.rotation.z = t * 0.08;
    }

    if (plinthGroupRef.current) {
      // Subtle visual softening of plinth glow as tree disperses into cosmos
      plinthGroupRef.current.position.y =
        TREE_CONFIG.baseY - 0.12 - (1.0 - strength) * 0.25;
    }
  });

  return (
    <group name="LuxuryStage">
      {/* Polished Dark Obsidian Marble Floor with Crisp Mirror Reflection */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, TREE_CONFIG.baseY - 0.18, 0]}
        receiveShadow
      >
        <circleGeometry args={[32, 96]} />
        <MeshReflectorMaterial
          blur={[180, 55]}
          resolution={1024}
          mixBlur={0.78}
          mixStrength={2.1}
          roughness={0.24}
          depthScale={0.75}
          minDepthThreshold={0.35}
          maxDepthThreshold={1.5}
          color="#020504"
          metalness={0.86}
          mirror={0.82}
          envMapIntensity={0.22}
        />
      </mesh>

      {/* Architectural Tiered Circular Pedestal Plinth */}
      <group ref={plinthGroupRef} position={[0, TREE_CONFIG.baseY - 0.12, 0]}>
        {/* Lower obsidian marble tier */}
        <mesh position={[0, -0.02, 0]} receiveShadow>
          <cylinderGeometry args={[4.15, 4.35, 0.14, 72]} />
          <meshPhysicalMaterial
            color="#05130e"
            roughness={0.22}
            metalness={0.55}
            clearcoat={0.9}
            clearcoatRoughness={0.14}
            envMapIntensity={1.6}
          />
        </mesh>

        {/* Upper emerald-onyx inner dais */}
        <mesh position={[0, 0.06, 0]} receiveShadow>
          <cylinderGeometry args={[2.95, 3.12, 0.08, 64]} />
          <meshPhysicalMaterial
            color="#041c14"
            roughness={0.26}
            metalness={0.48}
            clearcoat={0.85}
            envMapIntensity={1.5}
          />
        </mesh>

        {/* 24K Gold Architectural Trim Ring — Outer */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.055, 0]}>
          <torusGeometry args={[4.15, 0.024, 14, 128]} />
          <meshPhysicalMaterial
            color="#f5ce6b"
            emissive="#c98e27"
            emissiveIntensity={0.95}
            metalness={1.0}
            roughness={0.12}
            envMapIntensity={2.4}
          />
        </mesh>

        {/* 24K Gold Architectural Trim Ring — Inner */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.105, 0]}>
          <torusGeometry args={[2.96, 0.018, 12, 112]} />
          <meshPhysicalMaterial
            color="#ffe08a"
            emissive="#d99f32"
            emissiveIntensity={1.15}
            metalness={1.0}
            roughness={0.1}
            envMapIntensity={2.5}
          />
        </mesh>

        {/* Delicate Expanding Celestial Compass Floor Ring */}
        <mesh ref={outerRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]}>
          <ringGeometry args={[5.55, 5.585, 128]} />
          <meshBasicMaterial
            color="#e8c15a"
            transparent
            opacity={0.28}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Theatrical Nocturnal Emerald & Gold Chiaroscuro Backdrop Aura */}
      <mesh position={[0, 0.9, -15]} renderOrder={-2}>
        <planeGeometry args={[28, 22]} />
        <shaderMaterial
          ref={auraMatRef}
          vertexShader={AURA_VERTEX_SHADER}
          fragmentShader={AURA_FRAGMENT_SHADER}
          uniforms={auraUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
}
