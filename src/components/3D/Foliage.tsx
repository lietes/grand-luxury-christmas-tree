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

const EMERALD_PARTICLE_COUNT = 58000;
const GILDED_SPARK_COUNT = 7500;

/**
 * NOTE ON COLOR SPACE:
 * Three.js ShaderMaterial writes LINEAR RGB before ACES Filmic ToneMapping + sRGB encoding.
 * Deep Emerald Green in linear space lives in low-luminance high-saturation green channels
 * (e.g., 0.002..0.14 G) so it renders as rich velvet jewel emerald — never washed-out mint!
 */
const EMERALD_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform float uPixelRatio;

  attribute vec3 aChaosPos;
  attribute vec4 aRandom; // x: phase, y: size, z: lagWeight, w: layer (0=core, 1=bough)
  attribute vec3 aMeta;   // x: uHeight [0..1], y: radialFrac [0..1], z: goldFactor [0..1]

  varying vec3 vColor;
  varying float vGold;
  varying float vSparkle;
  varying float vChaos;

  const float PI = 3.14159265359;

  void main() {
    // Staggered per-particle smooth morph (0 = Formed, 1 = Chaos)
    float rawChaos = 1.0 - uStrength;
    float lagOffset = (aRandom.z - 0.5) * 0.24;
    float localChaos = clamp((rawChaos - lagOffset * 0.6) / 0.85, 0.0, 1.0);
    float t = localChaos * localChaos * localChaos * (localChaos * (localChaos * 6.0 - 15.0) + 10.0);

    // Subtle living alpine breeze wave when Formed
    float angle = atan(position.z, position.x);
    float windPhase = uTime * 1.2 - aMeta.x * 4.8 + angle * 2.0 + aRandom.x * 6.2831;
    float swayAmp = (1.0 - t) * (0.015 + 0.055 * aMeta.y * aMeta.y) * (1.0 - aMeta.x * 0.45);
    vec3 formedPos = position;
    formedPos.x += cos(windPhase) * swayAmp;
    formedPos.z += sin(windPhase * 0.85) * swayAmp;
    formedPos.y += sin(uTime * 0.85 + aRandom.x * 6.2831) * 0.018 * (1.0 - t) * aMeta.y;

    // Sweeping celestial galaxy orbit when Chaos Unleashed
    vec3 chaosPos = aChaosPos;
    float orbitAngle = uTime * (0.05 + aRandom.z * 0.055) * t;
    float co = cos(orbitAngle);
    float so = sin(orbitAngle);
    chaosPos.xz = mat2(co, -so, so, co) * chaosPos.xz;
    chaosPos.y += sin(uTime * 0.65 + aRandom.x * 6.2831) * 0.32 * t;

    // Helical golden vortex swirl trajectory during transition
    vec3 pos = mix(formedPos, chaosPos, t);
    float swirl = sin(t * PI);
    float swirlAngle = swirl * (1.55 + aRandom.x * 1.45) * (0.45 + aMeta.y * 0.65);
    float cs = cos(swirlAngle);
    float ss = sin(swirlAngle);
    pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;
    pos.y += swirl * (aRandom.y - 0.4) * 1.1;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(2.2, -mvPosition.z);

    // TRUE LINEAR-SPACE DEEP VELVET EMERALD -> JEWEL EMERALD -> 24K LIQUID GOLD TIPS
    vec3 deepShadowEmerald = vec3(0.0012, 0.012, 0.0055);
    vec3 royalEmerald      = vec3(0.0035, 0.058, 0.024);
    vec3 jewelEmerald      = vec3(0.012,  0.145, 0.058);
    vec3 gildedGoldTip     = vec3(0.88,   0.54,  0.09);

    // Tier underside darkening creates crisp sculptural pine shelf shadows
    float tierWave = fract(aMeta.x * 11.0);
    float tierShade = 0.58 + 0.52 * smoothstep(0.0, 0.65, 1.0 - tierWave);

    // Inner core stays dark rich velvet; outer scalloped tips brighten to jewel emerald
    float outerFactor = smoothstep(0.32, 0.98, aMeta.y);
    vec3 baseGreen = mix(deepShadowEmerald, royalEmerald, outerFactor * 0.85 + aMeta.x * 0.18);
    baseGreen = mix(baseGreen, jewelEmerald, pow(outerFactor, 2.3) * (0.42 + 0.58 * aMeta.x));
    baseGreen *= tierShade;

    // Refined gold dusting strictly on outermost branch tips & pinnacle crown
    float shimmerWave = 0.5 + 0.5 * sin(uTime * 2.2 + aRandom.x * 31.4159 + aMeta.x * 8.0);
    float tipGold = clamp(aMeta.z * 0.88 + t * 0.16 * aRandom.x, 0.0, 0.92);
    vec3 finalCol = mix(baseGreen, gildedGoldTip, pow(tipGold, 1.35) * (0.72 + 0.28 * shimmerWave));

    // Gentle warm golden key highlight falling from the Tree Topper onto upper crown needles
    float crownLight = smoothstep(0.76, 1.0, aMeta.x) * pow(outerFactor, 1.4);
    finalCol += vec3(0.32, 0.19, 0.03) * crownLight * (1.0 - t * 0.6);

    vColor = finalCol;
    vGold = tipGold;
    vSparkle = pow(shimmerWave, 6.0) * tipGold;
    vChaos = t;

    // Fine, razor-crisp pine needle tufts in Formed mode; delicate glittering stardust in Chaos
    float formedSize = mix(10.5, 6.2, aRandom.w) * aRandom.y;
    float chaosSize = 4.2 * (0.65 + 0.55 * aRandom.y);
    float ptSize = mix(formedSize, chaosSize, t);
    gl_PointSize = clamp((ptSize * uPixelRatio) / dist * 10.5, 1.4, 15.0);
  }
`;

const EMERALD_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vGold;
  varying float vSparkle;
  varying float vChaos;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;

    // Crisp tapered botanical pine-needle cluster silhouette (never chunky circles)
    float core = smoothstep(0.5, 0.06, r);
    float crossNeedle = max(
      exp(-abs(uv.x) * 16.0) * exp(-abs(uv.y) * 4.5),
      exp(-abs(uv.y) * 16.0) * exp(-abs(uv.x) * 4.5)
    );
    float shape = clamp(core * 0.78 + crossNeedle * 0.42, 0.0, 1.0);
    if (shape < 0.24) discard;

    // Velvet rim darkening gives each needle tuft micro-depth
    vec3 col = vColor * (0.52 + 0.65 * core);
    // Subtle diamond glint exclusively on golden outer tips
    col += vec3(0.95, 0.68, 0.18) * crossNeedle * vSparkle * 0.75;

    // Slightly airier opacity in Chaos galaxy so Polaroids & ornaments stay crisp
    float alpha = mix(shape, shape * 0.85, vChaos);
    gl_FragColor = vec4(col, alpha);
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
    formedPos.x += cos(breeze) * 0.065 * (1.0 - t);
    formedPos.z += sin(breeze) * 0.065 * (1.0 - t);
    formedPos.y += sin(uTime * 1.5 + aRandom.x * 12.0) * 0.035 * (1.0 - t);

    vec3 chaosPos = aChaosPos;
    float orbit = uTime * (0.08 + aRandom.z * 0.07) * t;
    float co = cos(orbit);
    float so = sin(orbit);
    chaosPos.xz = mat2(co, -so, so, co) * chaosPos.xz;
    chaosPos.y += sin(uTime * 0.85 + aRandom.x * 10.0) * 0.45 * t;

    vec3 pos = mix(formedPos, chaosPos, t);
    float swirl = sin(t * PI);
    float swirlAng = swirl * (2.1 + aRandom.x * 1.7);
    float cs = cos(swirlAng);
    float ss = sin(swirlAng);
    pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(2.2, -mvPosition.z);

    // Sparkling 24K liquid gold micro-glints (selective HDR bloom without whitewashing foliage)
    float twinkle = 0.3 + 0.7 * sin(uTime * (2.2 + aRandom.z * 2.8) + aRandom.x * 62.83);
    float flash = pow(max(0.0, twinkle), 4.5);

    vec3 liquidGold = vec3(1.25, 0.78, 0.16);
    vec3 warmChampagne = vec3(1.55, 1.22, 0.62);
    vec3 jewelEmerald = vec3(0.06, 0.58, 0.28);

    vec3 col = mix(liquidGold, warmChampagne, aRandom.w * 0.55);
    col = mix(col, jewelEmerald, step(0.88, aRandom.w) * 0.65);

    float burstEnergy = 1.0 + swirl * 0.55;
    vColor = col * (0.35 + 1.25 * flash) * aMeta.z * burstEnergy;
    vAlpha = (0.28 + 0.72 * flash) * mix(0.88, 0.78, t);

    float baseSize = mix(6.8, 5.4, t) * aRandom.y * (0.7 + 0.55 * flash);
    gl_PointSize = clamp((baseSize * uPixelRatio) / dist * 9.0, 1.4, 18.0);
  }
`;

const SPARK_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;

    // Razor-crisp jewel star diffraction glint
    float glow = exp(-r * r * 26.0);
    float spikeH = exp(-abs(uv.y) * 32.0) * exp(-abs(uv.x) * 5.2);
    float spikeV = exp(-abs(uv.x) * 32.0) * exp(-abs(uv.y) * 5.2);
    float star = clamp(glow * 0.9 + (spikeH + spikeV) * 0.65, 0.0, 1.5);

    float edgeFade = smoothstep(0.5, 0.1, r);
    gl_FragColor = vec4(vColor * star, vAlpha * edgeFade);
  }
`;

export function Foliage() {
  const { gl } = useThree();
  const emeraldMatRef = useRef<THREE.ShaderMaterial>(null);
  const sparkMatRef = useRef<THREE.ShaderMaterial>(null);
  const trunkRef = useRef<THREE.Mesh>(null);

  // Build Tiered-Spiral volumetric deep-emerald needle cloud (58,000 particles)
  const emeraldGeometry = useMemo(() => {
    const rng = createRng(20261225);
    const positions = new Float32Array(EMERALD_PARTICLE_COUNT * 3);
    const chaosPositions = new Float32Array(EMERALD_PARTICLE_COUNT * 3);
    const randoms = new Float32Array(EMERALD_PARTICLE_COUNT * 4);
    const metas = new Float32Array(EMERALD_PARTICLE_COUNT * 3);

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const coreCount = 20000;

    for (let i = 0; i < EMERALD_PARTICLE_COUNT; i++) {
      const isOuterBough = i >= coreCount;

      const uRaw = rng();
      const u = 1.0 - Math.pow(1.0 - uRaw, 0.62);

      // Tiered Spiral distribution across 11 sculpted botanical whorls
      const tierIdx = Math.floor(u * TREE_CONFIG.tiers);
      const theta = (i * goldenAngle + tierIdx * 0.85 + (rng() - 0.5) * 0.42) % (Math.PI * 2);

      const outerR = getTieredTreeRadius(u, theta);
      const radialFrac = isOuterBough
        ? 0.50 + Math.pow(rng(), 0.45) * 0.52
        : 0.12 + Math.pow(rng(), 0.68) * 0.56;

      const r = outerR * radialFrac;
      const droop = getBoughDroop(radialFrac, u);
      const jitterY = (rng() - 0.5) * 0.2 * (1.0 - u * 0.45);
      const y = TREE_CONFIG.baseY + u * TREE_CONFIG.height + droop + jitterY;

      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;

      const i3 = i * 3;
      const i4 = i * 4;

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      // Wide cosmic galaxy shell in Chaos mode — keeps inner gallery clear for Polaroids!
      const [cx, cy, cz] = sampleChaosPosition(rng, 8.2, 18.5, 0.8);
      chaosPositions[i3] = cx;
      chaosPositions[i3 + 1] = cy;
      chaosPositions[i3 + 2] = cz;

      randoms[i4] = rng();
      randoms[i4 + 1] = isOuterBough ? 0.65 + rng() * 0.68 : 0.92 + rng() * 0.72;
      randoms[i4 + 2] = rng();
      randoms[i4 + 3] = isOuterBough ? 1.0 : 0.0;

      // Subtle gilded outer bough frosting & warm golden upper spire tips
      const edgeGold = Math.pow(Math.max(0, (radialFrac - 0.82) / 0.2), 2.1);
      const crownGold = Math.pow(Math.max(0, (u - 0.76) / 0.24), 1.9);
      const goldFactor = Math.min(1, edgeGold * 0.48 + crownGold * 0.62 + (rng() > 0.975 ? 0.45 : 0));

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

  // Build 7,500 additive 24K liquid-gold micro-glint sparks along sculpted branch edges
  const sparkGeometry = useMemo(() => {
    const rng = createRng(99887766);
    const positions = new Float32Array(GILDED_SPARK_COUNT * 3);
    const chaosPositions = new Float32Array(GILDED_SPARK_COUNT * 3);
    const randoms = new Float32Array(GILDED_SPARK_COUNT * 4);
    const metas = new Float32Array(GILDED_SPARK_COUNT * 3);

    for (let i = 0; i < GILDED_SPARK_COUNT; i++) {
      const u = Math.pow(rng(), 0.76);
      const tierPos = u * TREE_CONFIG.tiers;
      const tierBias = Math.floor(tierPos) + Math.pow(rng(), 1.8) * 0.32;
      const uTiered = Math.min(0.99, tierBias / TREE_CONFIG.tiers);

      const theta = rng() * Math.PI * 2;
      const outerR = getTieredTreeRadius(uTiered, theta);
      const radialFrac = 0.88 + rng() * 0.16;
      const r = outerR * radialFrac;
      const droop = getBoughDroop(Math.min(1, radialFrac), uTiered);

      const x = Math.cos(theta) * r;
      const y = TREE_CONFIG.baseY + uTiered * TREE_CONFIG.height + droop + (rng() - 0.5) * 0.12;
      const z = Math.sin(theta) * r;

      const i3 = i * 3;
      const i4 = i * 4;
      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      const [cx, cy, cz] = sampleChaosPosition(rng, 7.2, 19.2, 0.9);
      chaosPositions[i3] = cx;
      chaosPositions[i3 + 1] = cy;
      chaosPositions[i3 + 2] = cz;

      randoms[i4] = rng();
      randoms[i4 + 1] = 0.5 + rng() * 0.9;
      randoms[i4 + 2] = rng();
      randoms[i4 + 3] = rng();

      metas[i3] = uTiered;
      metas[i3 + 1] = Math.min(1, radialFrac);
      metas[i3 + 2] = 0.55 + uTiered * 0.45;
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
          color="#02140c"
          roughness={0.94}
          metalness={0.04}
          transparent
          opacity={0.88}
        />
      </mesh>

      {/* Primary Volumetric Deep-Emerald Tiered Spiral Needles (58,000 particles) */}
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

      {/* Additive 24K Liquid Gold & Diamond Shimmer Tips (7,500 particles) */}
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
