import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { treeRuntime } from '../../stores/useTreeStore';
import {
  TREE_CONFIG,
  createRng,
  getBoughDroop,
  getTieredTreeRadius,
  sampleChaosPosition,
} from '../../utils/proceduralMemories';

const EMERALD_PARTICLE_COUNT = 75000;
const GILDED_SPARK_COUNT = 17000;

/**
 * High-Performance Cinema Foliage System — 92,000 GPU Shader Particles:
 *  - 75,000 lush tiered-spiral deep emerald pine needle tufts
 *  - 17,000 additive 24K liquid-gold & champagne diamond shimmer sparks
 *  - Near-lens smooth depth attenuation keeps Polaroid gallery crisp in Chaos mode
 *    without sacrificing dense, breathtaking galaxy fullness.
 */
const EMERALD_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform float uPixelRatio;

  attribute vec3 aChaosPos;
  attribute vec4 aRandom; // x: phase, y: size, z: lagWeight, w: layer (0=core, 1=bough)
  attribute vec3 aMeta;   // x: uHeight [0..1], y: radialFrac [0..1], z: goldFactor [0..1]

  varying vec3 vColor;
  varying float vSparkle;
  varying float vAlphaScale;

  const float PI = 3.14159265359;

  void main() {
    // Staggered per-particle smooth morph (0 = Formed, 1 = Chaos)
    float rawChaos = 1.0 - uStrength;
    float lagOffset = (aRandom.z - 0.5) * 0.24;
    float localChaos = clamp((rawChaos - lagOffset * 0.6) / 0.85, 0.0, 1.0);
    float t = localChaos * localChaos * localChaos * (localChaos * (localChaos * 6.0 - 15.0) + 10.0);

    // Living alpine breeze wave when Formed
    float angle = atan(position.z, position.x);
    float windPhase = uTime * 1.25 - aMeta.x * 4.8 + angle * 2.0 + aRandom.x * 6.2831;
    float swayAmp = (1.0 - t) * (0.018 + 0.062 * aMeta.y * aMeta.y) * (1.0 - aMeta.x * 0.42);
    vec3 formedPos = position;
    formedPos.x += cos(windPhase) * swayAmp;
    formedPos.z += sin(windPhase * 0.85) * swayAmp;
    formedPos.y += sin(uTime * 0.9 + aRandom.x * 6.2831) * 0.02 * (1.0 - t) * aMeta.y;

    // Opulent swirling 3D celestial nebula orbit when Chaos Unleashed
    vec3 chaosPos = aChaosPos;
    float orbitAngle = uTime * (0.055 + aRandom.z * 0.06) * t;
    float co = cos(orbitAngle);
    float so = sin(orbitAngle);
    chaosPos.xz = mat2(co, -so, so, co) * chaosPos.xz;
    chaosPos.y += sin(uTime * 0.7 + aRandom.x * 6.2831) * 0.34 * t;

    // Helical golden vortex swirl trajectory during transition
    vec3 pos = mix(formedPos, chaosPos, t);
    float swirl = sin(t * PI);
    float swirlAngle = swirl * (1.6 + aRandom.x * 1.45) * (0.45 + aMeta.y * 0.65);
    float cs = cos(swirlAngle);
    float ss = sin(swirlAngle);
    pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;
    pos.y += swirl * (aRandom.y - 0.38) * 1.15;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(1.0, -mvPosition.z);

    // Calibrated Linear-Space Royal Deep Emerald -> Jewel Pine -> 24K Liquid Gold Tips
    vec3 deepVelvetEmerald = vec3(0.0032, 0.030, 0.014);
    vec3 royalEmerald      = vec3(0.010,  0.115, 0.050);
    vec3 jewelEmerald      = vec3(0.026,  0.225, 0.095);
    vec3 liquidGoldTip     = vec3(1.12,   0.70,  0.13);

    // Sculpted tier shelf shadowing makes the 11 pine whorls visibly pop
    float tierWave = fract(aMeta.x * 11.0);
    float tierShade = 0.62 + 0.48 * smoothstep(0.0, 0.68, 1.0 - tierWave);

    float outerFactor = smoothstep(0.26, 0.96, aMeta.y);
    vec3 baseGreen = mix(deepVelvetEmerald, royalEmerald, outerFactor * 0.85 + aMeta.x * 0.2);
    baseGreen = mix(baseGreen, jewelEmerald, pow(outerFactor, 2.0) * (0.45 + 0.55 * aMeta.x));
    baseGreen *= tierShade;

    // Shimmering gilded pine tips + golden crown radiance
    float shimmerWave = 0.5 + 0.5 * sin(uTime * 2.4 + aRandom.x * 31.4159 + aMeta.x * 8.5);
    float tipGold = clamp(aMeta.z * 0.92 + t * 0.22 * aRandom.x, 0.0, 0.96);
    vec3 finalCol = mix(baseGreen, liquidGoldTip, pow(tipGold, 1.3) * (0.72 + 0.28 * shimmerWave));

    // Warm golden crown illumination falling from the Tree Topper
    float crownLight = smoothstep(0.72, 1.0, aMeta.x) * pow(outerFactor, 1.3);
    finalCol += vec3(0.42, 0.26, 0.045) * crownLight * (1.0 - t * 0.55);

    vColor = finalCol;
    vSparkle = pow(shimmerWave, 5.0) * (0.25 + 0.75 * tipGold);

    // Near-lens attenuation: particles drifting within 4.5 units of camera gently shrink & soften
    // so they never form giant circles obscuring Polaroids in Chaos mode!
    float nearCameraFade = mix(1.0, smoothstep(2.0, 5.6, dist), t);
    vAlphaScale = nearCameraFade;

    // Lush, dense pine needles in Formed mode + sparkling starfield fullness in Chaos
    float formedSize = mix(15.2, 9.8, aRandom.w) * aRandom.y;
    float chaosSize = 7.6 * (0.65 + 0.6 * aRandom.y) * (0.45 + 0.55 * nearCameraFade);
    float ptSize = mix(formedSize, chaosSize, t);
    gl_PointSize = clamp((ptSize * uPixelRatio) / dist * 10.2, 1.8, 22.0);
  }
`;

const EMERALD_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vSparkle;
  varying float vAlphaScale;

  void main() {
    if (vAlphaScale < 0.08) discard;

    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;

    // Lush pine-needle star-tuft profile (rich soft core + fine needle tips)
    float core = smoothstep(0.5, 0.08, r);
    float crossNeedle = max(
      exp(-abs(uv.x) * 14.0) * exp(-abs(uv.y) * 4.4),
      exp(-abs(uv.y) * 14.0) * exp(-abs(uv.x) * 4.4)
    );
    float shape = clamp(core * 0.84 + crossNeedle * 0.38, 0.0, 1.0);
    if (shape < 0.18) discard;

    vec3 col = vColor * (0.58 + 0.58 * core);
    col += vec3(1.1, 0.78, 0.22) * crossNeedle * vSparkle * 0.75;

    gl_FragColor = vec4(col, shape * vAlphaScale);
  }
`;

const SPARK_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform float uPixelRatio;

  attribute vec3 aChaosPos;
  attribute vec4 aRandom; // x: phase, y: size, z: lagWeight, w: hueMix
  attribute vec3 aMeta;   // x: uHeight, y: radialFrac, z: intensity

  varying vec3 vColor;
  varying float vAlpha;

  const float PI = 3.14159265359;

  void main() {
    float rawChaos = 1.0 - uStrength;
    float localChaos = clamp((rawChaos * 1.15 - (aRandom.z - 0.5) * 0.18), 0.0, 1.0);
    float t = localChaos * localChaos * (3.0 - 2.0 * localChaos);

    float angle = atan(position.z, position.x);
    float breeze = uTime * 1.3 - aMeta.x * 5.0 + angle * 2.0 + aRandom.x * 6.2831;
    vec3 formedPos = position;
    formedPos.x += cos(breeze) * 0.072 * (1.0 - t);
    formedPos.z += sin(breeze) * 0.072 * (1.0 - t);
    formedPos.y += sin(uTime * 1.55 + aRandom.x * 12.0) * 0.04 * (1.0 - t);

    vec3 chaosPos = aChaosPos;
    float orbit = uTime * (0.085 + aRandom.z * 0.075) * t;
    float co = cos(orbit);
    float so = sin(orbit);
    chaosPos.xz = mat2(co, -so, so, co) * chaosPos.xz;
    chaosPos.y += sin(uTime * 0.9 + aRandom.x * 10.0) * 0.45 * t;

    vec3 pos = mix(formedPos, chaosPos, t);
    float swirl = sin(t * PI);
    float swirlAng = swirl * (2.2 + aRandom.x * 1.8);
    float cs = cos(swirlAng);
    float ss = sin(swirlAng);
    pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(1.2, -mvPosition.z);

    float nearFade = mix(1.0, smoothstep(1.8, 5.0, dist), t);

    // Rich 24K gold & champagne diamond glints
    float twinkle = 0.35 + 0.65 * sin(uTime * (2.2 + aRandom.z * 2.8) + aRandom.x * 62.83);
    float flash = pow(max(0.0, twinkle), 3.6);

    vec3 liquidGold = vec3(1.42, 0.88, 0.18);
    vec3 warmChampagne = vec3(1.68, 1.32, 0.68);
    vec3 jewelEmerald = vec3(0.08, 0.68, 0.32);

    vec3 col = mix(liquidGold, warmChampagne, aRandom.w * 0.5);
    col = mix(col, jewelEmerald, step(0.84, aRandom.w) * 0.68);

    float burstEnergy = 1.0 + swirl * 0.65;
    vColor = col * (0.38 + 1.28 * flash) * aMeta.z * burstEnergy;
    vAlpha = (0.32 + 0.68 * flash) * mix(0.92, 0.85, t) * nearFade;

    float baseSize = mix(9.2, 8.2, t) * aRandom.y * (0.72 + 0.55 * flash);
    gl_PointSize = clamp((baseSize * uPixelRatio) / dist * 9.5, 1.8, 24.0);
  }
`;

const SPARK_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;

    // Crisp Cartier diamond star diffraction flare
    float glow = exp(-r * r * 24.0);
    float spikeH = exp(-abs(uv.y) * 30.0) * exp(-abs(uv.x) * 4.8);
    float spikeV = exp(-abs(uv.x) * 30.0) * exp(-abs(uv.y) * 4.8);
    float star = clamp(glow * 0.92 + (spikeH + spikeV) * 0.68, 0.0, 1.6);

    float edgeFade = smoothstep(0.5, 0.08, r);
    gl_FragColor = vec4(vColor * star, vAlpha * edgeFade);
  }
`;

export function Foliage() {
  const { gl } = useThree();
  const emeraldMatRef = useRef<THREE.ShaderMaterial>(null);
  const sparkMatRef = useRef<THREE.ShaderMaterial>(null);
  const trunkRef = useRef<THREE.Mesh>(null);

  // Build Tiered-Spiral volumetric deep-emerald needle cloud (75,000 particles)
  const emeraldGeometry = useMemo(() => {
    const rng = createRng(20261225);
    const positions = new Float32Array(EMERALD_PARTICLE_COUNT * 3);
    const chaosPositions = new Float32Array(EMERALD_PARTICLE_COUNT * 3);
    const randoms = new Float32Array(EMERALD_PARTICLE_COUNT * 4);
    const metas = new Float32Array(EMERALD_PARTICLE_COUNT * 3);

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const coreCount = 26000;

    for (let i = 0; i < EMERALD_PARTICLE_COUNT; i++) {
      const isOuterBough = i >= coreCount;

      const uRaw = rng();
      const u = 1.0 - Math.pow(1.0 - uRaw, 0.62);

      // Tiered Spiral distribution across 11 sculpted botanical whorls
      const tierIdx = Math.floor(u * TREE_CONFIG.tiers);
      const theta = (i * goldenAngle + tierIdx * 0.85 + (rng() - 0.5) * 0.42) % (Math.PI * 2);

      const outerR = getTieredTreeRadius(u, theta);
      const radialFrac = isOuterBough
        ? 0.48 + Math.pow(rng(), 0.44) * 0.54
        : 0.10 + Math.pow(rng(), 0.68) * 0.58;

      const r = outerR * radialFrac;
      const droop = getBoughDroop(radialFrac, u);
      const jitterY = (rng() - 0.5) * 0.22 * (1.0 - u * 0.45);
      const y = TREE_CONFIG.baseY + u * TREE_CONFIG.height + droop + jitterY;

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      const i3 = i * 3;
      const i4 = i * 4;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      // Dense, opulent 3D galaxy shell filling the viewport in Chaos mode
      const [cx, cy, cz] = sampleChaosPosition(rng, 5.2, 14.5, 0.65);
      chaosPositions[i3] = cx;
      chaosPositions[i3 + 1] = cy;
      chaosPositions[i3 + 2] = cz;

      randoms[i4] = rng();
      randoms[i4 + 1] = isOuterBough ? 0.68 + rng() * 0.72 : 0.94 + rng() * 0.78;
      randoms[i4 + 2] = rng();
      randoms[i4 + 3] = isOuterBough ? 1.0 : 0.0;

      // Rich gilded outer bough frosting & sunlit golden spire tips
      const edgeGold = Math.pow(Math.max(0, (radialFrac - 0.78) / 0.24), 2.0);
      const crownGold = Math.pow(Math.max(0, (u - 0.72) / 0.28), 1.8);
      const goldFactor = Math.min(1, edgeGold * 0.55 + crownGold * 0.68 + (rng() > 0.96 ? 0.5 : 0));

      metas[i3] = u;
      metas[i3 + 1] = Math.min(1, radialFrac);
      metas[i3 + 2] = goldFactor;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aChaosPos', new THREE.BufferAttribute(chaosPositions, 3));
    geom.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 4));
    geom.setAttribute('aMeta', new THREE.BufferAttribute(metas, 3));
    return geom;
  }, []);

  // Build 17,000 additive 24K liquid-gold micro-glint sparks
  const sparkGeometry = useMemo(() => {
    const rng = createRng(99887766);
    const positions = new Float32Array(GILDED_SPARK_COUNT * 3);
    const chaosPositions = new Float32Array(GILDED_SPARK_COUNT * 3);
    const randoms = new Float32Array(GILDED_SPARK_COUNT * 4);
    const metas = new Float32Array(GILDED_SPARK_COUNT * 3);

    for (let i = 0; i < GILDED_SPARK_COUNT; i++) {
      const u = Math.pow(rng(), 0.74);
      const tierPos = u * TREE_CONFIG.tiers;
      const tierBias = Math.floor(tierPos) + Math.pow(rng(), 1.7) * 0.38;
      const uTiered = Math.min(0.992, tierBias / TREE_CONFIG.tiers);

      const theta = rng() * Math.PI * 2;
      const outerR = getTieredTreeRadius(uTiered, theta);
      const radialFrac = 0.84 + rng() * 0.2;
      const r = outerR * radialFrac;
      const droop = getBoughDroop(Math.min(1, radialFrac), uTiered);

      const x = Math.cos(theta) * r;
      const y = TREE_CONFIG.baseY + uTiered * TREE_CONFIG.height + droop + (rng() - 0.5) * 0.14;
      const z = Math.sin(theta) * r;

      const i3 = i * 3;
      const i4 = i * 4;
      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      const [cx, cy, cz] = sampleChaosPosition(rng, 4.6, 15.2, 0.75);
      chaosPositions[i3] = cx;
      chaosPositions[i3 + 1] = cy;
      chaosPositions[i3 + 2] = cz;

      randoms[i4] = rng();
      randoms[i4 + 1] = 0.55 + rng() * 0.95;
      randoms[i4 + 2] = rng();
      randoms[i4 + 3] = rng();

      metas[i3] = uTiered;
      metas[i3 + 1] = Math.min(1, radialFrac);
      metas[i3 + 2] = 0.58 + uTiered * 0.48;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aChaosPos', new THREE.BufferAttribute(chaosPositions, 3));
    geom.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 4));
    geom.setAttribute('aMeta', new THREE.BufferAttribute(metas, 3));
    return geom;
  }, []);

  const emeraldUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uStrength: { value: 1.0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
    }),
    [gl]
  );

  const sparkUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uStrength: { value: 1.0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
    }),
    [gl]
  );

  useEffect(() => {
    return () => {
      emeraldGeometry.dispose();
      sparkGeometry.dispose();
    };
  }, [emeraldGeometry, sparkGeometry]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const strength = treeRuntime.interactionStrength;
    const dpr = Math.min(state.gl.getPixelRatio(), 2);

    if (emeraldMatRef.current) {
      emeraldMatRef.current.uniforms.uTime.value = t;
      emeraldMatRef.current.uniforms.uStrength.value = strength;
      emeraldMatRef.current.uniforms.uPixelRatio.value = dpr;
    }

    if (sparkMatRef.current) {
      sparkMatRef.current.uniforms.uTime.value = t;
      sparkMatRef.current.uniforms.uStrength.value = strength;
      sparkMatRef.current.uniforms.uPixelRatio.value = dpr;
    }

    if (trunkRef.current) {
      const s = Math.max(0.001, Math.pow(strength, 1.8));
      trunkRef.current.scale.set(s, s, s);
      trunkRef.current.visible = strength > 0.05;
    }
  });

  return (
    <group name="FoliageLayer">
      {/* Deep emerald-obsidian botanical interior core adds lush silhouette richness */}
      <mesh
        ref={trunkRef}
        position={[0, TREE_CONFIG.baseY + TREE_CONFIG.height * 0.44, 0]}
        renderOrder={0}
      >
        <coneGeometry args={[1.95, TREE_CONFIG.height * 0.88, 28, 1]} />
        <meshStandardMaterial
          color="#02170e"
          roughness={0.94}
          metalness={0.04}
          transparent
          opacity={0.86}
        />
      </mesh>

      {/* Primary Volumetric Deep-Emerald Tiered Spiral Needles (75,000 particles) */}
      <points geometry={emeraldGeometry} frustumCulled={false} renderOrder={1}>
        <shaderMaterial
          ref={emeraldMatRef}
          vertexShader={EMERALD_VERTEX_SHADER}
          fragmentShader={EMERALD_FRAGMENT_SHADER}
          uniforms={emeraldUniforms}
          transparent={false}
          depthWrite={true}
          depthTest={true}
        />
      </points>

      {/* Additive 24K Liquid Gold & Diamond Shimmer Tips (17,000 particles) */}
      <points geometry={sparkGeometry} frustumCulled={false} renderOrder={2}>
        <shaderMaterial
          ref={sparkMatRef}
          vertexShader={SPARK_VERTEX_SHADER}
          fragmentShader={SPARK_FRAGMENT_SHADER}
          uniforms={sparkUniforms}
          transparent={true}
          depthWrite={false}
          depthTest={true}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </group>
  );
}
