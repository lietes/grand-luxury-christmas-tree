import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { treeRuntime } from '../../stores/useTreeStore';
import {
  TREE_CONFIG,
  createRng,
  getBoughDroop,
  getTieredTreeRadius,
  sampleChaosPosition,
} from '../../utils/proceduralMemories';

const GIFT_COUNT = 48;
const ORB_COUNT = 210;
const CRYSTAL_COUNT = 104;
const GARLAND_BEAD_COUNT = 520;
const FAIRY_LIGHT_COUNT = 680;

interface OrnamentParticle {
  formed: THREE.Vector3;
  chaos: THREE.Vector3;
  scale: THREE.Vector3;
  baseRot: THREE.Euler;
  spinSpeed: THREE.Vector3;
  phase: number;
  swirlFactor: number;
  color: THREE.Color;
}

/**
 * Builds a faceted 3D diamond-beveled 5-point star geometry (non-indexed for crisp
 * jewel-like planar reflections across all 20 gold bevels).
 */
function createBeveledStarGeometry(
  outerRadius: number,
  innerRadius: number,
  depth: number,
  points: number = 5
): THREE.BufferGeometry {
  const vertices: number[] = [];
  const frontApex: [number, number, number] = [0, 0, depth];
  const backApex: [number, number, number] = [0, 0, -depth];

  const ring: Array<[number, number, number]> = [];
  const totalVerts = points * 2;
  for (let i = 0; i < totalVerts; i++) {
    // Rotate +PI/2 so the top point aims straight up
    const angle = (i / totalVerts) * Math.PI * 2 + Math.PI / 2;
    const radius = i % 2 === 0 ? outerRadius : innerRadius;
    ring.push([Math.cos(angle) * radius, Math.sin(angle) * radius, 0]);
  }

  const pushTri = (
    a: [number, number, number],
    b: [number, number, number],
    c: [number, number, number]
  ) => {
    vertices.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  for (let i = 0; i < totalVerts; i++) {
    const curr = ring[i];
    const next = ring[(i + 1) % totalVerts];
    // Front bevel triangle
    pushTri(frontApex, curr, next);
    // Back bevel triangle (reversed winding)
    pushTri(backApex, next, curr);
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a single merged cross-ribbon + sculpted top bow geometry
 * to wrap cleanly around a unit gift box.
 */
function createGiftRibbonGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(1.035, 1.035, 0.16),
    new THREE.BoxGeometry(0.16, 1.035, 1.035),
    // Twin tilted bow loops sitting atop the box
    (() => {
      const g = new THREE.TorusGeometry(0.15, 0.042, 8, 16);
      g.rotateY(Math.PI / 4);
      g.rotateZ(-0.48);
      g.translate(-0.12, 0.60, 0);
      return g;
    })(),
    (() => {
      const g = new THREE.TorusGeometry(0.15, 0.042, 8, 16);
      g.rotateY(-Math.PI / 4);
      g.rotateZ(0.48);
      g.translate(0.12, 0.60, 0);
      return g;
    })(),
  ];

  // Merge non-indexed positions and normals cleanly with zero external helper deps
  const nonIndexed = parts.map((p) => p.toNonIndexed());
  let totalVerts = 0;
  nonIndexed.forEach((p) => {
    totalVerts += p.attributes.position.count;
  });

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const p of nonIndexed) {
    const pos = p.attributes.position.array as Float32Array;
    const norm = p.attributes.normal.array as Float32Array;
    posArr.set(pos, offset * 3);
    normArr.set(norm, offset * 3);
    offset += p.attributes.position.count;
    p.dispose();
  }
  parts.forEach((p) => p.dispose());

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  return merged;
}

const HALO_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    // Camera-aligned billboard around mesh origin
    vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    mvCenter.xy += position.xy;
    gl_Position = projectionMatrix * mvCenter;
  }
`;

const HALO_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv - vec2(0.5);
    float r = length(p);
    if (r > 0.5) discard;

    float ang = atan(p.y, p.x);
    // Volumetric soft sunburst + subtle anamorphic horizontal & vertical star rays
    float coreGlow = exp(-r * r * 24.0);
    float outerAura = exp(-r * 5.2) * 0.45;
    float rays = pow(abs(cos(ang * 5.0 + uTime * 0.35)), 10.0) * exp(-r * 6.5) * 0.45;
    float anamorphic = exp(-abs(p.y) * 28.0) * exp(-abs(p.x) * 3.8) * 0.55;
    float crossRay = exp(-abs(p.x) * 28.0) * exp(-abs(p.y) * 4.5) * 0.38;

    float lum = (coreGlow * 0.72 + outerAura * 0.55 + rays * 0.75 + anamorphic * 0.72 + crossRay * 0.45) * uIntensity;
    float edgeFade = smoothstep(0.5, 0.06, r);

    vec3 col = mix(vec3(0.96, 0.62, 0.14), vec3(1.0, 0.92, 0.72), coreGlow);
    gl_FragColor = vec4(col * lum, clamp(lum * edgeFade, 0.0, 1.0));
  }
`;

/**
 * Hero Architectural Tree Topper — remains permanently anchored at the spire apex
 * as the grand visual North Star across both Formed and Chaos states.
 */
function TreeTopper() {
  const starGroupRef = useRef<THREE.Group>(null);
  const ring1Ref = useRef<THREE.Mesh>(null);
  const ring2Ref = useRef<THREE.Mesh>(null);
  const haloMatRef = useRef<THREE.ShaderMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);

  const outerStarGeo = useMemo(() => createBeveledStarGeometry(0.76, 0.30, 0.24, 5), []);
  const innerStarGeo = useMemo(() => createBeveledStarGeometry(0.42, 0.14, 0.27, 5), []);
  const secondaryBurstGeo = useMemo(() => createBeveledStarGeometry(0.54, 0.14, 0.11, 5), []);

  const haloUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uIntensity: { value: 0.78 },
    }),
    []
  );

  useEffect(() => {
    return () => {
      outerStarGeo.dispose();
      innerStarGeo.dispose();
      secondaryBurstGeo.dispose();
    };
  }, [outerStarGeo, innerStarGeo, secondaryBurstGeo]);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const strength = treeRuntime.interactionStrength;
    const chaos = 1.0 - strength;

    if (starGroupRef.current) {
      // Noble stately rotation in Formed mode; elevated celestial spin in Chaos
      starGroupRef.current.rotation.y += delta * (0.48 + chaos * 1.15);
      // Gentle levitation pulse anchored right at the apex
      starGroupRef.current.position.y =
        TREE_CONFIG.topY + 0.42 + Math.sin(t * 2.0) * 0.04 + chaos * 0.16;
      const pulseScale = 1.0 + Math.sin(t * 2.6) * 0.025 + chaos * 0.12;
      starGroupRef.current.scale.setScalar(pulseScale);
    }

    if (ring1Ref.current) {
      ring1Ref.current.rotation.x = Math.PI * 0.32 + t * 0.55;
      ring1Ref.current.rotation.y = t * 0.42;
    }
    if (ring2Ref.current) {
      ring2Ref.current.rotation.x = -Math.PI * 0.28 - t * 0.48;
      ring2Ref.current.rotation.z = t * 0.62;
    }

    if (haloMatRef.current) {
      haloMatRef.current.uniforms.uTime.value = t;
      haloMatRef.current.uniforms.uIntensity.value =
        0.74 + Math.sin(t * 3.1) * 0.09 + chaos * 0.32;
    }

    if (lightRef.current) {
      lightRef.current.intensity = 6.2 + Math.sin(t * 2.8) * 1.0 + chaos * 3.5;
    }
  });

  return (
    <group
      ref={starGroupRef}
      name="ImperialTreeTopper"
      position={[0, TREE_CONFIG.topY + 0.42, 0]}
    >
      {/* Primary 24K Mirror-Gold Sculpted 5-Point Beveled Star */}
      <mesh geometry={outerStarGeo}>
        <meshPhysicalMaterial
          color="#ffd15c"
          emissive="#e08f16"
          emissiveIntensity={1.15}
          metalness={1.0}
          roughness={0.08}
          clearcoat={1.0}
          clearcoatRoughness={0.05}
          envMapIntensity={2.6}
          toneMapped={false}
        />
      </mesh>

      {/* Rotated Filigree Counter-Star adds haute-joaillerie 10-ray intricacy */}
      <mesh geometry={secondaryBurstGeo} rotation={[0, 0, Math.PI / 5]}>
        <meshPhysicalMaterial
          color="#ffe296"
          emissive="#d99726"
          emissiveIntensity={0.95}
          metalness={1.0}
          roughness={0.12}
          envMapIntensity={2.2}
          toneMapped={false}
        />
      </mesh>

      {/* Radiant Warm-Gold Diamond Heart (HDR emissive anchor for crisp Bloom) */}
      <mesh geometry={innerStarGeo}>
        <meshBasicMaterial color={[2.15, 1.62, 0.72]} toneMapped={false} />
      </mesh>

      {/* Delicate Orbiting 24K Gold Armillary Halo Rings */}
      <mesh ref={ring1Ref}>
        <torusGeometry args={[0.92, 0.015, 12, 72]} />
        <meshPhysicalMaterial
          color="#ffe08a"
          emissive="#d99421"
          emissiveIntensity={1.05}
          metalness={1.0}
          roughness={0.08}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={ring2Ref}>
        <torusGeometry args={[1.08, 0.011, 12, 72]} />
        <meshPhysicalMaterial
          color="#fff1c4"
          emissive="#cfa03e"
          emissiveIntensity={0.85}
          metalness={1.0}
          roughness={0.1}
          toneMapped={false}
        />
      </mesh>

      {/* Volumetric Starburst Corona Billboard */}
      <mesh renderOrder={10}>
        <planeGeometry args={[2.9, 2.9]} />
        <shaderMaterial
          ref={haloMatRef}
          vertexShader={HALO_VERTEX_SHADER}
          fragmentShader={HALO_FRAGMENT_SHADER}
          uniforms={haloUniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>

      {/* Real dynamic crown light casting warm specular highlights down the upper boughs */}
      <pointLight
        ref={lightRef}
        color="#ffd98a"
        intensity={8}
        distance={11}
        decay={1.8}
      />
    </group>
  );
}

/**
 * Helper to compute swirled morphed position for any ornament particle given its
 * independent inertial strength value `s` (1 = Formed, 0 = Chaos).
 */
function writeMorphedPosition(
  out: THREE.Vector3,
  p: OrnamentParticle,
  s: number,
  time: number,
  driftAmp: number
) {
  const rawChaos = 1.0 - s;
  // Smooth cubic ease
  const t = rawChaos * rawChaos * (3.0 - 2.0 * rawChaos);

  // Orbit chaos position gracefully around Y
  const orbitAng = time * (0.06 + (p.phase % 0.05)) * t;
  const co = Math.cos(orbitAng);
  const so = Math.sin(orbitAng);
  const cx = p.chaos.x * co - p.chaos.z * so;
  const cz = p.chaos.x * so + p.chaos.z * co;
  const cy = p.chaos.y + Math.sin(time * 0.8 + p.phase) * driftAmp * t;

  out.set(
    THREE.MathUtils.lerp(p.formed.x, cx, t),
    THREE.MathUtils.lerp(p.formed.y, cy, t),
    THREE.MathUtils.lerp(p.formed.z, cz, t)
  );

  // Helical swirl wave during morph
  const swirl = Math.sin(t * Math.PI);
  if (swirl > 0.0005) {
    const swAng = swirl * p.swirlFactor;
    const cs = Math.cos(swAng);
    const ss = Math.sin(swAng);
    const nx = out.x * cs - out.z * ss;
    const nz = out.x * ss + out.z * cs;
    out.x = nx;
    out.z = nz;
    out.y += swirl * 0.45 * Math.sin(p.phase);
  }
}

export function Ornaments() {
  // InstancedMesh refs for each inertia tier
  const giftBoxRef = useRef<THREE.InstancedMesh>(null);
  const giftRibbonRef = useRef<THREE.InstancedMesh>(null);
  const orbRef = useRef<THREE.InstancedMesh>(null);
  const orbCapRef = useRef<THREE.InstancedMesh>(null);
  const crystalRef = useRef<THREE.InstancedMesh>(null);
  const garlandRef = useRef<THREE.InstancedMesh>(null);
  const fairyRef = useRef<THREE.InstancedMesh>(null);

  // Independent inertial state per class (STRICT physical lag hierarchy)
  // Heavy Gifts (slowest) < Orbs & Crystals (standard) < Garland (medium-fast) < Fairy Lights (fastest)
  const inertiaRef = useRef({
    gifts: 1.0,
    orbs: 1.0,
    garland: 1.0,
    lights: 1.0,
  });

  // Reusable math scratch objects (zero per-frame GC pressure)
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  // Custom geometries
  const giftRibbonGeo = useMemo(() => createGiftRibbonGeometry(), []);
  const orbGeo = useMemo(() => new THREE.SphereGeometry(1, 32, 32), []);
  const orbCapGeo = useMemo(() => new THREE.CylinderGeometry(0.18, 0.25, 0.24, 14), []);
  const crystalGeo = useMemo(() => new THREE.OctahedronGeometry(1, 0), []);
  const garlandGeo = useMemo(() => new THREE.SphereGeometry(1, 14, 14), []);
  const fairyGeo = useMemo(() => new THREE.IcosahedronGeometry(1, 1), []);
  const giftBoxGeo = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);

  useEffect(() => {
    return () => {
      giftRibbonGeo.dispose();
      orbGeo.dispose();
      orbCapGeo.dispose();
      crystalGeo.dispose();
      garlandGeo.dispose();
      fairyGeo.dispose();
      giftBoxGeo.dispose();
    };
  }, [giftRibbonGeo, orbGeo, orbCapGeo, crystalGeo, garlandGeo, fairyGeo, giftBoxGeo]);

  // 1. Heavy Luxury Gift Boxes (clustered royally around tree skirt & lower boughs)
  const gifts = useMemo<OrnamentParticle[]>(() => {
    const rng = createRng(4011);
    const palette = [
      new THREE.Color('#073d29'), // Velvet Emerald
      new THREE.Color('#6f0d20'), // Imperial Ruby
      new THREE.Color('#131917'), // Obsidian Lacquer
      new THREE.Color('#b6892f'), // Burnished Gold
      new THREE.Color('#dfd0af'), // Ivory Silk
      new THREE.Color('#094c34'), // Pine Satin
    ];

    const list: OrnamentParticle[] = [];
    for (let i = 0; i < GIFT_COUNT; i++) {
      // Two regal concentric rings around the plinth + select tucked under-skirt gifts
      const isBaseRing = i < 32;
      let fx: number;
      let fy: number;
      let fz: number;
      const sx = isBaseRing ? 0.36 + rng() * 0.34 : 0.26 + rng() * 0.2;
      const sy = isBaseRing ? 0.28 + rng() * 0.32 : 0.24 + rng() * 0.18;
      const sz = isBaseRing ? 0.36 + rng() * 0.34 : 0.26 + rng() * 0.2;

      if (isBaseRing) {
        const ring = i < 18 ? 0 : 1;
        const idxInRing = ring === 0 ? i : i - 18;
        const ringCount = ring === 0 ? 18 : 14;
        const angle = (idxInRing / ringCount) * Math.PI * 2 + ring * 0.24 + (rng() - 0.5) * 0.18;
        const radius = ring === 0 ? 2.15 + rng() * 0.85 : 3.05 + rng() * 0.82;
        fx = Math.cos(angle) * radius;
        fz = Math.sin(angle) * radius;
        // Rest cleanly on the marble plinth surface (y = -4.2)
        fy = TREE_CONFIG.baseY - 0.05 + sy * 0.5;
      } else {
        // Petite couture gift ornaments suspended on lower spruce tiers
        const u = 0.08 + rng() * 0.28;
        const angle = rng() * Math.PI * 2;
        const r = getTieredTreeRadius(u, angle) * 0.94;
        fx = Math.cos(angle) * r;
        fz = Math.sin(angle) * r;
        fy = TREE_CONFIG.baseY + u * TREE_CONFIG.height + getBoughDroop(0.94, u);
      }

      const [cx, cy, cz] = sampleChaosPosition(rng, 5.2, 10.6, 0.2);

      list.push({
        formed: new THREE.Vector3(fx, fy, fz),
        chaos: new THREE.Vector3(cx, cy, cz),
        scale: new THREE.Vector3(sx, sy, sz),
        baseRot: new THREE.Euler(0, rng() * Math.PI * 2, 0),
        spinSpeed: new THREE.Vector3(
          (rng() - 0.5) * 0.38,
          (rng() - 0.5) * 0.45,
          (rng() - 0.5) * 0.32
        ),
        phase: rng() * Math.PI * 2,
        swirlFactor: 1.0 + rng() * 0.9,
        color: palette[Math.floor(rng() * palette.length)].clone(),
      });
    }
    return list;
  }, []);

  // 2. Signature Mirror-Polished Luxury Orbs (Gold, Champagne Pearl, Imperial Ruby, Emerald)
  const orbs = useMemo<OrnamentParticle[]>(() => {
    const rng = createRng(7721);
    const goldA = new THREE.Color('#ffd972');
    const goldB = new THREE.Color('#e8b848');
    const champagne = new THREE.Color('#fff0c8');
    const ruby = new THREE.Color('#b5102b');
    const emerald = new THREE.Color('#0c704a');

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const list: OrnamentParticle[] = [];

    for (let i = 0; i < ORB_COUNT; i++) {
      // Spiral evenly from bottom skirt to near-crown
      const u = 0.06 + (1.0 - Math.pow(1.0 - i / ORB_COUNT, 0.72)) * 0.87;
      const theta = i * goldenAngle + (rng() - 0.5) * 0.28;
      const radialFrac = 0.86 + rng() * 0.17;
      const r = getTieredTreeRadius(u, theta) * radialFrac;
      const y = TREE_CONFIG.baseY + u * TREE_CONFIG.height + getBoughDroop(radialFrac, u);

      const radius = (0.115 + rng() * 0.115) * (1.08 - u * 0.36);

      const roll = rng();
      let color = goldA;
      if (roll < 0.38) color = goldA;
      else if (roll < 0.58) color = goldB;
      else if (roll < 0.76) color = champagne;
      else if (roll < 0.92) color = ruby;
      else color = emerald;

      const [cx, cy, cz] = sampleChaosPosition(rng, 5.8, 12.2, 0.6);

      list.push({
        formed: new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r),
        chaos: new THREE.Vector3(cx, cy, cz),
        scale: new THREE.Vector3(radius, radius, radius),
        baseRot: new THREE.Euler(0, theta, 0),
        spinSpeed: new THREE.Vector3(
          (rng() - 0.5) * 0.7,
          (rng() - 0.5) * 0.9,
          (rng() - 0.5) * 0.5
        ),
        phase: rng() * Math.PI * 2,
        swirlFactor: 1.4 + rng() * 1.4,
        color: color.clone(),
      });
    }
    return list;
  }, []);

  // 3. Diamond-Cut Crystal Octahedral Finials (prismatic luxury highlights)
  const crystals = useMemo<OrnamentParticle[]>(() => {
    const rng = createRng(8842);
    const list: OrnamentParticle[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < CRYSTAL_COUNT; i++) {
      const u = 0.10 + (1.0 - Math.pow(1.0 - i / CRYSTAL_COUNT, 0.78)) * 0.84;
      const theta = i * goldenAngle + 1.5;
      const radialFrac = 0.94 + rng() * 0.11;
      const r = getTieredTreeRadius(u, theta) * radialFrac;
      const y = TREE_CONFIG.baseY + u * TREE_CONFIG.height + getBoughDroop(1.0, u) - 0.04;

      const s = (0.095 + rng() * 0.065) * (1.05 - u * 0.3);
      const [cx, cy, cz] = sampleChaosPosition(rng, 6.2, 12.8, 0.7);

      list.push({
        formed: new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r),
        chaos: new THREE.Vector3(cx, cy, cz),
        scale: new THREE.Vector3(s * 0.72, s * 1.48, s * 0.72),
        baseRot: new THREE.Euler(0, rng() * Math.PI, 0),
        spinSpeed: new THREE.Vector3(0.4, 1.3 + rng() * 0.8, 0.3),
        phase: rng() * Math.PI * 2,
        swirlFactor: 1.7 + rng() * 1.3,
        color: new THREE.Color(rng() > 0.35 ? '#fff2cc' : '#ffd873'),
      });
    }
    return list;
  }, []);

  // 4. Sweeping Twin-Helix Liquid-Gold Pearl Garland
  const garlandBeads = useMemo<OrnamentParticle[]>(() => {
    const list: OrnamentParticle[] = [];
    const half = GARLAND_BEAD_COUNT / 2;

    for (let i = 0; i < GARLAND_BEAD_COUNT; i++) {
      const strand = i < half ? 0 : 1;
      const frac = (i % half) / (half - 1);
      const u = 0.04 + frac * 0.91;
      // 6.5 graceful wraps around the spruce with delicate festoon scallop sag
      const theta = frac * Math.PI * 2 * 6.5 + strand * Math.PI;
      const festoonSag = Math.sin(frac * Math.PI * 2 * 26) * 0.11 * (1.0 - u * 0.55);
      const r = getTieredTreeRadius(u, theta) * 1.035;
      const y =
        TREE_CONFIG.baseY +
        u * TREE_CONFIG.height +
        getBoughDroop(1.0, u) +
        festoonSag;

      // Unspools into a sweeping cosmic double-helix ribbon in Chaos mode
      const chaosAngle = frac * Math.PI * 2 * 3.2 + strand * Math.PI;
      const chaosRad = 5.4 + Math.sin(frac * Math.PI) * 5.2;
      const cx = Math.cos(chaosAngle) * chaosRad;
      const cy = (frac - 0.5) * 9.5 + Math.cos(chaosAngle * 2.0) * 1.2 + 0.5;
      const cz = Math.sin(chaosAngle) * chaosRad;

      const size = (0.044 + (i % 5 === 0 ? 0.022 : 0)) * (1.05 - u * 0.25);

      list.push({
        formed: new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r),
        chaos: new THREE.Vector3(cx, cy, cz),
        scale: new THREE.Vector3(size, size, size),
        baseRot: new THREE.Euler(0, 0, 0),
        spinSpeed: new THREE.Vector3(0, 0, 0),
        phase: frac * Math.PI * 16 + strand * Math.PI,
        swirlFactor: 1.9,
        color: new THREE.Color(i % 4 === 0 ? '#fff4d4' : '#f7ca59'),
      });
    }
    return list;
  }, []);

  // 5. Atmospheric High-Luminance HDR Fairy Lights (FASTEST physical inertia)
  const fairyLights = useMemo<OrnamentParticle[]>(() => {
    const rng = createRng(3319);
    const list: OrnamentParticle[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < FAIRY_LIGHT_COUNT; i++) {
      const u = 0.03 + (1.0 - Math.pow(1.0 - rng(), 0.72)) * 0.94;
      const theta = i * goldenAngle + (rng() - 0.5) * 0.6;
      const radialFrac = 0.72 + rng() * 0.34;
      const r = getTieredTreeRadius(u, theta) * radialFrac;
      const y =
        TREE_CONFIG.baseY +
        u * TREE_CONFIG.height +
        getBoughDroop(Math.min(1, radialFrac), u) +
        (rng() - 0.5) * 0.16;

      const [cx, cy, cz] = sampleChaosPosition(rng, 4.8, 13.8, 0.8);
      const size = 0.032 + rng() * 0.034;

      // HDR RGB values > 1.0 selectively drive warm golden Bloom without whitewashing!
      const roll = rng();
      const hdrCol =
        roll < 0.65
          ? new THREE.Color().setRGB(2.4, 1.48, 0.36) // Warm candlelight 24K gold
          : roll < 0.88
            ? new THREE.Color().setRGB(2.35, 1.85, 0.95) // Champagne pearl glow
            : new THREE.Color().setRGB(2.2, 0.98, 0.22); // Deep liquid amber

      list.push({
        formed: new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r),
        chaos: new THREE.Vector3(cx, cy, cz),
        scale: new THREE.Vector3(size, size, size),
        baseRot: new THREE.Euler(0, 0, 0),
        spinSpeed: new THREE.Vector3(0, 0, 0),
        phase: rng() * Math.PI * 2,
        swirlFactor: 2.3 + rng() * 1.7,
        color: hdrCol,
      });
    }
    return list;
  }, []);

  // Initialize static per-instance base colors once
  useEffect(() => {
    if (giftBoxRef.current) {
      gifts.forEach((g, i) => giftBoxRef.current!.setColorAt(i, g.color));
      if (giftBoxRef.current.instanceColor) giftBoxRef.current.instanceColor.needsUpdate = true;
    }
    if (orbRef.current) {
      orbs.forEach((o, i) => orbRef.current!.setColorAt(i, o.color));
      if (orbRef.current.instanceColor) orbRef.current.instanceColor.needsUpdate = true;
    }
    if (crystalRef.current) {
      crystals.forEach((c, i) => crystalRef.current!.setColorAt(i, c.color));
      if (crystalRef.current.instanceColor) crystalRef.current.instanceColor.needsUpdate = true;
    }
    if (garlandRef.current) {
      garlandBeads.forEach((b, i) => garlandRef.current!.setColorAt(i, b.color));
      if (garlandRef.current.instanceColor) garlandRef.current.instanceColor.needsUpdate = true;
    }
    if (fairyRef.current) {
      fairyLights.forEach((f, i) => fairyRef.current!.setColorAt(i, f.color));
      if (fairyRef.current.instanceColor) fairyRef.current.instanceColor.needsUpdate = true;
    }
  }, [gifts, orbs, crystals, garlandBeads, fairyLights]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const masterStrength = treeRuntime.interactionStrength;

    // Differential Physical Inertia (Lag):
    // Gifts (heaviest/slowest) < Orbs (standard) < Garland (medium-fast) < Fairy Lights (fastest)
    const inert = inertiaRef.current;
    inert.gifts = THREE.MathUtils.damp(inert.gifts, masterStrength, 1.45, dt);
    inert.orbs = THREE.MathUtils.damp(inert.orbs, masterStrength, 3.15, dt);
    inert.garland = THREE.MathUtils.damp(inert.garland, masterStrength, 4.3, dt);
    inert.lights = THREE.MathUtils.damp(inert.lights, masterStrength, 6.8, dt);

    // 1. Update Heavy Luxury Gifts (Box + Synced 24K Gold Ribbon)
    if (giftBoxRef.current && giftRibbonRef.current) {
      const s = inert.gifts;
      const chaos = 1.0 - s;
      for (let i = 0; i < gifts.length; i++) {
        const g = gifts[i];
        writeMorphedPosition(tempPos, g, s, t, 0.35);
        dummy.position.copy(tempPos);
        dummy.rotation.set(
          g.baseRot.x + g.spinSpeed.x * t * chaos,
          g.baseRot.y + g.spinSpeed.y * t * chaos,
          g.baseRot.z + g.spinSpeed.z * t * chaos
        );
        dummy.scale.copy(g.scale);
        dummy.updateMatrix();
        giftBoxRef.current.setMatrixAt(i, dummy.matrix);
        giftRibbonRef.current.setMatrixAt(i, dummy.matrix);
      }
      giftBoxRef.current.instanceMatrix.needsUpdate = true;
      giftRibbonRef.current.instanceMatrix.needsUpdate = true;
    }

    // 2. Update Signature Luxury Baubles + Synced Gold Crown Caps
    if (orbRef.current && orbCapRef.current) {
      const s = inert.orbs;
      const chaos = 1.0 - s;
      for (let i = 0; i < orbs.length; i++) {
        const o = orbs[i];
        writeMorphedPosition(tempPos, o, s, t, 0.45);
        // Subtle gentle pendulum sway in breeze when formed
        const sway = Math.sin(t * 1.45 + o.phase) * 0.03 * s;
        dummy.position.set(tempPos.x + sway, tempPos.y, tempPos.z);
        dummy.rotation.set(
          o.spinSpeed.x * t * chaos,
          o.baseRot.y + o.spinSpeed.y * t * chaos,
          sway * 1.5
        );
        dummy.scale.copy(o.scale);
        dummy.updateMatrix();
        orbRef.current.setMatrixAt(i, dummy.matrix);

        // Crown cap sits right on top pole of the sphere
        dummy.position.set(tempPos.x + sway, tempPos.y + o.scale.y * 1.02, tempPos.z);
        dummy.scale.setScalar(o.scale.x * 0.92);
        dummy.updateMatrix();
        orbCapRef.current.setMatrixAt(i, dummy.matrix);
      }
      orbRef.current.instanceMatrix.needsUpdate = true;
      orbCapRef.current.instanceMatrix.needsUpdate = true;
    }

    // 3. Update Faceted Diamond Crystal Drops
    if (crystalRef.current) {
      const s = inert.orbs;
      for (let i = 0; i < crystals.length; i++) {
        const c = crystals[i];
        writeMorphedPosition(tempPos, c, s, t, 0.5);
        dummy.position.copy(tempPos);
        dummy.rotation.set(
          c.spinSpeed.x * t * (1.0 - s),
          c.baseRot.y + t * (0.65 + (1.0 - s) * 1.1),
          c.spinSpeed.z * t * (1.0 - s)
        );
        dummy.scale.copy(c.scale);
        dummy.updateMatrix();
        crystalRef.current.setMatrixAt(i, dummy.matrix);
      }
      crystalRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Update Twin-Helix Liquid-Gold Pearl Garland
    if (garlandRef.current) {
      const s = inert.garland;
      for (let i = 0; i < garlandBeads.length; i++) {
        const b = garlandBeads[i];
        writeMorphedPosition(tempPos, b, s, t, 0.35);
        dummy.position.copy(tempPos);
        dummy.rotation.set(0, 0, 0);
        const shimmer = 1.0 + 0.16 * Math.sin(t * 2.8 - b.phase);
        dummy.scale.setScalar(b.scale.x * shimmer);
        dummy.updateMatrix();
        garlandRef.current.setMatrixAt(i, dummy.matrix);
      }
      garlandRef.current.instanceMatrix.needsUpdate = true;
    }

    // 5. Update Atmospheric Fairy Lights (Fastest Inertia + Living HDR Twinkle)
    if (fairyRef.current) {
      const s = inert.lights;
      for (let i = 0; i < fairyLights.length; i++) {
        const f = fairyLights[i];
        writeMorphedPosition(tempPos, f, s, t, 0.62);
        const pulse = 0.55 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(t * 3.1 + f.phase * 4.0), 2.0);
        dummy.position.copy(tempPos);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(f.scale.x * (0.72 + 0.55 * pulse));
        dummy.updateMatrix();
        fairyRef.current.setMatrixAt(i, dummy.matrix);

        // Modulate HDR twinkle intensity for living firefly glow
        tempColor.copy(f.color).multiplyScalar(0.52 + 0.68 * pulse);
        fairyRef.current.setColorAt(i, tempColor);
      }
      fairyRef.current.instanceMatrix.needsUpdate = true;
      if (fairyRef.current.instanceColor) fairyRef.current.instanceColor.needsUpdate = true;
    }
  });

  return (
    <group name="OrnamentsLayer">
      {/* Independent High-Precision 24K Gold Tree Topper */}
      <TreeTopper />

      {/* Heavy Ornaments: Velvet & Lacquered Gift Boxes (Slowest Lag) */}
      <instancedMesh
        ref={giftBoxRef}
        args={[giftBoxGeo, undefined, GIFT_COUNT]}
        frustumCulled={false}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          color="#ffffff"
          roughness={0.28}
          metalness={0.32}
          clearcoat={0.85}
          clearcoatRoughness={0.18}
          envMapIntensity={1.6}
        />
      </instancedMesh>

      {/* Synced 24K Metallic Satin Cross-Ribbons & Bows */}
      <instancedMesh
        ref={giftRibbonRef}
        args={[giftRibbonGeo, undefined, GIFT_COUNT]}
        frustumCulled={false}
      >
        <meshPhysicalMaterial
          color="#f7cf6a"
          emissive="#8a5a12"
          emissiveIntensity={0.28}
          metalness={1.0}
          roughness={0.14}
          clearcoat={1.0}
          envMapIntensity={2.3}
        />
      </instancedMesh>

      {/* Signature Couture Baubles (Standard Lag) */}
      <instancedMesh
        ref={orbRef}
        args={[orbGeo, undefined, ORB_COUNT]}
        frustumCulled={false}
      >
        <meshPhysicalMaterial
          color="#ffffff"
          metalness={0.96}
          roughness={0.08}
          clearcoat={1.0}
          clearcoatRoughness={0.04}
          envMapIntensity={2.5}
        />
      </instancedMesh>

      {/* Miniature Brushed Gold Bauble Crown Caps */}
      <instancedMesh
        ref={orbCapRef}
        args={[orbCapGeo, undefined, ORB_COUNT]}
        frustumCulled={false}
      >
        <meshPhysicalMaterial
          color="#ffde82"
          metalness={1.0}
          roughness={0.18}
          envMapIntensity={2.0}
        />
      </instancedMesh>

      {/* Diamond-Cut Crystal Octahedral Drops */}
      <instancedMesh
        ref={crystalRef}
        args={[crystalGeo, undefined, CRYSTAL_COUNT]}
        frustumCulled={false}
      >
        <meshPhysicalMaterial
          color="#fff6dd"
          emissive="#ffcf6b"
          emissiveIntensity={1.15}
          metalness={0.9}
          roughness={0.04}
          clearcoat={1.0}
          envMapIntensity={3.0}
          toneMapped={false}
        />
      </instancedMesh>

      {/* Twin-Helix Liquid-Gold Pearl Garland */}
      <instancedMesh
        ref={garlandRef}
        args={[garlandGeo, undefined, GARLAND_BEAD_COUNT]}
        frustumCulled={false}
      >
        <meshPhysicalMaterial
          color="#ffffff"
          emissive="#b88222"
          emissiveIntensity={0.45}
          metalness={1.0}
          roughness={0.1}
          clearcoat={1.0}
          envMapIntensity={2.4}
        />
      </instancedMesh>

      {/* Atmospheric HDR Fairy Lights (Fastest Lag — Drives Bloom) */}
      <instancedMesh
        ref={fairyRef}
        args={[fairyGeo, undefined, FAIRY_LIGHT_COUNT]}
        frustumCulled={false}
      >
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
