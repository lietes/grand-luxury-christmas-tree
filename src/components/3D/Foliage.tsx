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

/**
 * ULTRA-LUXURY 3-LAYER PARTICLE & CRYSTAL ENGINE (103,000 GPU Elements):
 *  1. 15,000 True 3D Faceted Emerald & 24K Gold Crystal Shards (InstancedBufferGeometry, 100% GPU)
 *     -> Razor-sharp 3D geometry with live planar facet speculars — looks like haute-joaillerie even zoomed 500%!
 *  2. 70,000 Silky Antialiased Rotated Pine-Needle Wisps (NormalBlending, soft Gaussian edges)
 *     -> ZERO hard circular cutouts or polka-dots; painterly botanical needle depth!
 *  3. 18,000 Pinpoint 24K Diamond Starlight Motes (AdditiveBlending, fine optical diffraction)
 *     -> Crisp celestial sparkle dust that never balloons into blurry blobs!
 */
const CRYSTAL_SHARD_COUNT = 15000;
const WISP_NEEDLE_COUNT = 70000;
const STARDUST_SPARK_COUNT = 18000;

/* -------------------------------------------------------------------------- */
/*  LAYER 1: 15,000 TRUE 3D FACETED EMERALD & 24K GOLD CRYSTAL SHARDS (GPU)   */
/* -------------------------------------------------------------------------- */
const CRYSTAL_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;

  attribute vec3 aFormedPos;
  attribute vec3 aChaosPos;
  attribute vec4 aRandom; // x: phase, y: scale, z: lagWeight, w: isGold (0..1)
  attribute vec3 aMeta;   // x: uHeight, y: radialFrac, z: branchAngle

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vIsGold;
  varying float vHeight;
  varying float vPhase;
  varying float vChaos;

  const float PI = 3.14159265359;

  mat3 rotY(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, 0.0, s, 0.0, 1.0, 0.0, -s, 0.0, c);
  }
  mat3 rotX(float a) {
    float c = cos(a), s = sin(a);
    return mat3(1.0, 0.0, 0.0, 0.0, c, -s, 0.0, s, c);
  }
  mat3 rotZ(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c, -s, 0.0, s, c, 0.0, 0.0, 0.0, 1.0);
  }

  void main() {
    float rawChaos = 1.0 - uStrength;
    float lagOffset = (aRandom.z - 0.5) * 0.24;
    float localChaos = clamp((rawChaos - lagOffset * 0.62) / 0.85, 0.0, 1.0);
    float t = localChaos * localChaos * localChaos * (localChaos * (localChaos * 6.0 - 15.0) + 10.0);

    // Botanical breeze sway in Formed mode
    float windPhase = uTime * 1.25 - aMeta.x * 4.6 + aMeta.z * 2.0 + aRandom.x * 6.2831;
    float sway = (1.0 - t) * (0.016 + 0.055 * aMeta.y * aMeta.y) * (1.0 - aMeta.x * 0.4);
    vec3 formedCenter = aFormedPos;
    formedCenter.x += cos(windPhase) * sway;
    formedCenter.z += sin(windPhase * 0.85) * sway;

    // Sweeping celestial galaxy orbit in Chaos mode
    vec3 chaosCenter = aChaosPos;
    float orbitAng = uTime * (0.05 + aRandom.z * 0.055) * t;
    float co = cos(orbitAng), so = sin(orbitAng);
    chaosCenter.xz = mat2(co, -so, so, co) * chaosCenter.xz;
    chaosCenter.y += sin(uTime * 0.72 + aRandom.x * 6.2831) * 0.32 * t;

    // Helical golden vortex swirl mid-transition
    vec3 center = mix(formedCenter, chaosCenter, t);
    float swirl = sin(t * PI);
    float swirlAng = swirl * (1.55 + aRandom.x * 1.35) * (0.45 + aMeta.y * 0.65);
    float cs = cos(swirlAng), ss = sin(swirlAng);
    center.xz = mat2(cs, -ss, ss, cs) * center.xz;
    center.y += swirl * (aRandom.y - 0.4) * 1.05;

    // 3D Crystal orientation:
    // Formed -> fans gracefully outward along pine boughs like faceted crystalline spruce needles
    // Chaos  -> tumbles gracefully in 3D space catching crisp diamond specular glints
    float yaw = -aMeta.z + 1.5708 + (aRandom.x - 0.5) * 0.85 + t * (uTime * (0.65 + aRandom.z * 0.9));
    float pitch = mix(0.85 + (aRandom.y - 0.5) * 0.55 + sin(windPhase) * 0.08, uTime * (0.45 + aRandom.x * 0.8), t);
    float roll = mix((aRandom.z - 0.5) * 0.6, uTime * (0.35 + aRandom.y * 0.7), t);
    mat3 orient = rotY(yaw) * rotX(pitch) * rotZ(roll);

    // Elongated diamond-prism shard proportions (slender & jewel-like even up close)
    float s = aRandom.y * mix(1.0, 0.82, t);
    vec3 localVert = vec3(position.x * 0.032, position.y * 0.115, position.z * 0.032) * s;
    vec3 rotatedVert = orient * localVert;
    vec3 rotatedNorm = normalize(orient * normal);

    vec4 worldPos = modelMatrix * vec4(center + rotatedVert, 1.0);
    gl_Position = projectionMatrix * viewMatrix * worldPos;

    vWorldPos = worldPos.xyz;
    vNormal = normalize(mat3(modelMatrix) * rotatedNorm);
    vIsGold = aRandom.w;
    vHeight = aMeta.x;
    vPhase = aRandom.x;
    vChaos = t;
  }
`;

const CRYSTAL_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying float vIsGold;
  varying float vHeight;
  varying float vPhase;
  varying float vChaos;

  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);

    // Three-point luxury jewelry studio lighting
    vec3 L1 = normalize(vec3(0.55, 0.78, 0.65));   // Warm champagne key
    vec3 L2 = normalize(vec3(-0.72, 0.42, -0.55)); // Deep emerald rim
    vec3 L3 = normalize(vec3(0.05, 0.98, 0.18));   // Crown starlight top

    float d1 = max(dot(N, L1), 0.0);
    float d2 = max(dot(N, L2), 0.0);
    float d3 = max(dot(N, L3), 0.0);

    vec3 H1 = normalize(L1 + V);
    vec3 H2 = normalize(L2 + V);
    vec3 H3 = normalize(L3 + V);

    // Dual-lobe crystalline specular (broad sheen + razor diamond flash)
    float specBroad = pow(max(dot(N, H1), 0.0), 28.0) * 0.85
                    + pow(max(dot(N, H3), 0.0), 36.0) * 0.65;
    float specSharp = pow(max(dot(N, H1), 0.0), 140.0) * 2.4
                    + pow(max(dot(N, H3), 0.0), 120.0) * 1.8
                    + pow(max(dot(N, H2), 0.0), 80.0) * 0.9;

    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

    // Rich cut-emerald gemstone vs. 24K liquid-gold crystal facet palette (linear space)
    vec3 emeraldBase = mix(vec3(0.004, 0.055, 0.024), vec3(0.018, 0.19, 0.082), d1 * 0.75 + vHeight * 0.25);
    vec3 emeraldCol = emeraldBase * (0.45 + 0.85 * d1 + 0.45 * d2 + 0.35 * d3)
                    + vec3(0.05, 0.42, 0.22) * fresnel * 0.85
                    + vec3(0.95, 0.78, 0.35) * specBroad * 0.45
                    + vec3(1.55, 1.32, 0.72) * specSharp * 0.55;

    vec3 goldBase = vec3(0.68, 0.42, 0.075);
    vec3 goldCol = goldBase * (0.35 + 1.15 * d1 + 0.65 * d3 + 0.25 * d2)
                 + vec3(1.15, 0.76, 0.18) * fresnel * 0.95
                 + vec3(1.65, 1.25, 0.48) * specBroad * 0.85
                 + vec3(2.4, 2.0, 1.15) * specSharp * 0.85;

    float glintPulse = 0.82 + 0.18 * sin(uTime * 2.5 + vPhase * 31.4);
    vec3 col = mix(emeraldCol, goldCol, vIsGold) * glintPulse;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  LAYER 2: 70,000 SILKY ANTIALIASED ROTATED PINE-NEEDLE WISPS (NO CUTOUT!)  */
/* -------------------------------------------------------------------------- */
const WISP_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform float uPixelRatio;

  attribute vec3 aChaosPos;
  attribute vec4 aRandom; // x: phase, y: size, z: lagWeight, w: rotationAngle
  attribute vec3 aMeta;   // x: uHeight [0..1], y: radialFrac [0..1], z: goldFactor [0..1]

  varying vec3 vColor;
  varying float vAngle;
  varying float vAlpha;
  varying float vChaos;

  const float PI = 3.14159265359;

  void main() {
    float rawChaos = 1.0 - uStrength;
    float lagOffset = (aRandom.z - 0.5) * 0.24;
    float localChaos = clamp((rawChaos - lagOffset * 0.6) / 0.85, 0.0, 1.0);
    float t = localChaos * localChaos * localChaos * (localChaos * (localChaos * 6.0 - 15.0) + 10.0);

    float angle = atan(position.z, position.x);
    float windPhase = uTime * 1.2 - aMeta.x * 4.8 + angle * 2.0 + aRandom.x * 6.2831;
    float swayAmp = (1.0 - t) * (0.015 + 0.056 * aMeta.y * aMeta.y) * (1.0 - aMeta.x * 0.42);
    vec3 formedPos = position;
    formedPos.x += cos(windPhase) * swayAmp;
    formedPos.z += sin(windPhase * 0.85) * swayAmp;
    formedPos.y += sin(uTime * 0.88 + aRandom.x * 6.2831) * 0.018 * (1.0 - t) * aMeta.y;

    vec3 chaosPos = aChaosPos;
    float orbitAngle = uTime * (0.052 + aRandom.z * 0.055) * t;
    float co = cos(orbitAngle), so = sin(orbitAngle);
    chaosPos.xz = mat2(co, -so, so, co) * chaosPos.xz;
    chaosPos.y += sin(uTime * 0.68 + aRandom.x * 6.2831) * 0.34 * t;

    vec3 pos = mix(formedPos, chaosPos, t);
    float swirl = sin(t * PI);
    float swirlAngle = swirl * (1.6 + aRandom.x * 1.45) * (0.45 + aMeta.y * 0.65);
    float cs = cos(swirlAngle), ss = sin(swirlAngle);
    pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;
    pos.y += swirl * (aRandom.y - 0.4) * 1.1;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float dist = max(1.2, -mvPosition.z);

    // Rich linear-space deep emerald pine -> jewel spruce -> delicate gilded tips
    vec3 deepForest   = vec3(0.0022, 0.024, 0.011);
    vec3 royalEmerald = vec3(0.0085, 0.105, 0.046);
    vec3 sunlitSpruce = vec3(0.022,  0.205, 0.088);
    vec3 warmGold     = vec3(1.05,   0.64,  0.11);

    float tierWave = fract(aMeta.x * 11.0);
    float tierShade = 0.56 + 0.54 * smoothstep(0.0, 0.7, 1.0 - tierWave);

    float outerFactor = smoothstep(0.24, 0.96, aMeta.y);
    vec3 baseGreen = mix(deepForest, royalEmerald, outerFactor * 0.85 + aMeta.x * 0.18);
    baseGreen = mix(baseGreen, sunlitSpruce, pow(outerFactor, 2.0) * (0.42 + 0.58 * aMeta.x));
    baseGreen *= tierShade;

    float shimmer = 0.5 + 0.5 * sin(uTime * 2.1 + aRandom.x * 31.4159 + aMeta.x * 8.0);
    float tipGold = clamp(aMeta.z * 0.88 + t * 0.18 * aRandom.x, 0.0, 0.95);
    vec3 finalCol = mix(baseGreen, warmGold, pow(tipGold, 1.35) * (0.68 + 0.32 * shimmer));

    float crownLight = smoothstep(0.74, 1.0, aMeta.x) * pow(outerFactor, 1.3);
    finalCol += vec3(0.36, 0.22, 0.035) * crownLight * (1.0 - t * 0.55);

    vColor = finalCol;
    vAngle = aRandom.w * 6.2831 + uTime * 0.15 * t;
    vChaos = t;

    // Feathery near-lens softening keeps close-ups delicate & Polaroids crystal-clear
    float nearFade = mix(1.0, smoothstep(1.8, 5.2, dist), t);
    vAlpha = mix(0.78, 0.62, t) * nearFade;

    // Fine botanical needle strokes — strictly capped so zoomed views stay razor-refined!
    float formedSize = (11.5 * aRandom.y);
    float chaosSize = (5.8 * (0.7 + 0.55 * aRandom.y));
    float ptSize = mix(formedSize, chaosSize, t);
    gl_PointSize = clamp((ptSize * uPixelRatio) / dist * 10.0, 1.6, 14.5);
  }
`;

const WISP_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAngle;
  varying float vAlpha;
  varying float vChaos;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;

    // Rotate each sprite uniquely into an organic pine-needle sprig / diamond stardust wisp
    float c = cos(vAngle);
    float s = sin(vAngle);
    vec2 p = mat2(c, -s, s, c) * uv;

    // Primary fine tapered pine needle + delicate crossed secondary sprig (100% smooth feathering!)
    float needleA = exp(-p.x * p.x * 22.0 - p.y * p.y * 150.0);
    vec2 p2 = mat2(0.788, -0.615, 0.615, 0.788) * p;
    float needleB = exp(-p2.x * p2.x * 26.0 - p2.y * p2.y * 155.0);
    float softCore = exp(-r * r * 18.0);

    // Formed mode emphasizes feathery botanical pine sprigs; Chaos morphs into refined diamond stardust
    float botanicalSprig = clamp(needleA * 0.85 + needleB * 0.65 + softCore * 0.42, 0.0, 1.0);
    float stardustMote = clamp(softCore * 0.92 + needleA * 0.35, 0.0, 1.0);
    float mask = mix(botanicalSprig, stardustMote, vChaos);

    // Smooth optical feather all the way to 0.0 — NEVER a hard opaque circle edge!
    float edgeFeather = smoothstep(0.5, 0.14, r);
    float alpha = mask * edgeFeather * vAlpha;
    if (alpha < 0.01) discard;

    vec3 col = vColor * (0.78 + 0.42 * softCore);
    gl_FragColor = vec4(col, alpha);
  }
`;

/* -------------------------------------------------------------------------- */
/*  LAYER 3: 18,000 PINPOINT 24K DIAMOND STARLIGHT SPARKS (ADDITIVE)          */
/* -------------------------------------------------------------------------- */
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
    formedPos.x += cos(breeze) * 0.068 * (1.0 - t);
    formedPos.z += sin(breeze) * 0.068 * (1.0 - t);
    formedPos.y += sin(uTime * 1.5 + aRandom.x * 12.0) * 0.038 * (1.0 - t);

    vec3 chaosPos = aChaosPos;
    float orbit = uTime * (0.08 + aRandom.z * 0.075) * t;
    float co = cos(orbit), so = sin(orbit);
    chaosPos.xz = mat2(co, -so, so, co) * chaosPos.xz;
    chaosPos.y += sin(uTime * 0.85 + aRandom.x * 10.0) * 0.42 * t;

    vec3 pos = mix(formedPos, chaosPos, t);
    float swirl = sin(t * PI);
    float swirlAng = swirl * (2.2 + aRandom.x * 1.8);
    float cs = cos(swirlAng), ss = sin(swirlAng);
    pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float dist = max(1.2, -mvPosition.z);

    float nearFade = mix(1.0, smoothstep(1.6, 4.6, dist), t);

    float twinkle = 0.3 + 0.7 * sin(uTime * (2.4 + aRandom.z * 3.0) + aRandom.x * 62.83);
    float flash = pow(max(0.0, twinkle), 3.8);

    vec3 liquidGold    = vec3(1.48, 0.90, 0.18);
    vec3 champagneStar = vec3(1.78, 1.44, 0.78);
    vec3 emeraldGlint  = vec3(0.08, 0.72, 0.34);

    vec3 col = mix(liquidGold, champagneStar, aRandom.w * 0.48);
    col = mix(col, emeraldGlint, step(0.84, aRandom.w) * 0.65);

    float burstEnergy = 1.0 + swirl * 0.62;
    vColor = col * (0.34 + 1.32 * flash) * aMeta.z * burstEnergy;
    vAlpha = (0.30 + 0.70 * flash) * mix(0.92, 0.88, t) * nearFade;

    // Pinpoint optical starlight — strictly refined cap so sparks stay razor-crisp when zoomed in!
    float baseSize = mix(6.8, 6.2, t) * aRandom.y * (0.72 + 0.55 * flash);
    gl_PointSize = clamp((baseSize * uPixelRatio) / dist * 8.6, 1.3, 13.0);
  }
`;

const SPARK_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;

    // Razor-sharp optical pinpoint core + delicate 4-point star diffraction spikes
    float core = exp(-r * r * 44.0);
    float spikeH = exp(-abs(uv.y) * 38.0) * exp(-abs(uv.x) * 5.8);
    float spikeV = exp(-abs(uv.x) * 38.0) * exp(-abs(uv.y) * 5.8);
    float star = clamp(core * 1.1 + (spikeH + spikeV) * 0.72, 0.0, 1.7);

    float edgeFade = smoothstep(0.5, 0.06, r);
    gl_FragColor = vec4(vColor * star, vAlpha * edgeFade);
  }
`;

export function Foliage() {
  const { gl } = useThree();
  const crystalMatRef = useRef<THREE.ShaderMaterial>(null);
  const wispMatRef = useRef<THREE.ShaderMaterial>(null);
  const sparkMatRef = useRef<THREE.ShaderMaterial>(null);
  const trunkRef = useRef<THREE.Mesh>(null);

  // 1. Build 15,000 True 3D Faceted Emerald & 24K Gold Crystal Shards
  const crystalGeometry = useMemo(() => {
    const baseOcta = new THREE.OctahedronGeometry(1, 0).toNonIndexed();
    baseOcta.computeVertexNormals();

    const inst = new THREE.InstancedBufferGeometry();
    inst.setAttribute('position', baseOcta.attributes.position);
    inst.setAttribute('normal', baseOcta.attributes.normal);
    inst.instanceCount = CRYSTAL_SHARD_COUNT;

    const rng = createRng(771199);
    const formedPos = new Float32Array(CRYSTAL_SHARD_COUNT * 3);
    const chaosPos = new Float32Array(CRYSTAL_SHARD_COUNT * 3);
    const randoms = new Float32Array(CRYSTAL_SHARD_COUNT * 4);
    const metas = new Float32Array(CRYSTAL_SHARD_COUNT * 3);

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < CRYSTAL_SHARD_COUNT; i++) {
      const uRaw = rng();
      const u = 1.0 - Math.pow(1.0 - uRaw, 0.64);
      const tierIdx = Math.floor(u * TREE_CONFIG.tiers);
      const theta = (i * goldenAngle + tierIdx * 0.92 + (rng() - 0.5) * 0.35) % (Math.PI * 2);

      const outerR = getTieredTreeRadius(u, theta);
      const radialFrac = 0.62 + Math.pow(rng(), 0.45) * 0.42;
      const r = outerR * radialFrac;
      const droop = getBoughDroop(Math.min(1, radialFrac), u);
      const y = TREE_CONFIG.baseY + u * TREE_CONFIG.height + droop + (rng() - 0.5) * 0.16;

      const i3 = i * 3;
      const i4 = i * 4;
      formedPos[i3] = Math.cos(theta) * r;
      formedPos[i3 + 1] = y;
      formedPos[i3 + 2] = Math.sin(theta) * r;

      const [cx, cy, cz] = sampleChaosPosition(rng, 4.4, 13.8, 0.65);
      chaosPos[i3] = cx;
      chaosPos[i3 + 1] = cy;
      chaosPos[i3 + 2] = cz;

      // ~28% 24K liquid-gold crystals concentrated toward outer tips & crown; 72% cut emerald crystals
      const isGoldCrystal =
        u > 0.78
          ? rng() < 0.52 ? 1.0 : 0.0
          : radialFrac > 0.92
            ? rng() < 0.34 ? 1.0 : 0.0
            : rng() < 0.16 ? 1.0 : 0.0;

      randoms[i4] = rng();
      randoms[i4 + 1] = 0.65 + rng() * 0.85;
      randoms[i4 + 2] = rng();
      randoms[i4 + 3] = isGoldCrystal;

      metas[i3] = u;
      metas[i3 + 1] = Math.min(1, radialFrac);
      metas[i3 + 2] = theta;
    }

    inst.setAttribute('aFormedPos', new THREE.InstancedBufferAttribute(formedPos, 3));
    inst.setAttribute('aChaosPos', new THREE.InstancedBufferAttribute(chaosPos, 3));
    inst.setAttribute('aRandom', new THREE.InstancedBufferAttribute(randoms, 4));
    inst.setAttribute('aMeta', new THREE.InstancedBufferAttribute(metas, 3));

    return inst;
  }, []);

  // 2. Build 70,000 Silky Antialiased Rotated Botanical Pine-Needle Wisps
  const wispGeometry = useMemo(() => {
    const rng = createRng(20261225);
    const positions = new Float32Array(WISP_NEEDLE_COUNT * 3);
    const chaosPositions = new Float32Array(WISP_NEEDLE_COUNT * 3);
    const randoms = new Float32Array(WISP_NEEDLE_COUNT * 4);
    const metas = new Float32Array(WISP_NEEDLE_COUNT * 3);

    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    const coreCount = 24000;

    for (let i = 0; i < WISP_NEEDLE_COUNT; i++) {
      const isOuterBough = i >= coreCount;
      const uRaw = rng();
      const u = 1.0 - Math.pow(1.0 - uRaw, 0.62);

      const tierIdx = Math.floor(u * TREE_CONFIG.tiers);
      const theta = (i * goldenAngle + tierIdx * 0.85 + (rng() - 0.5) * 0.42) % (Math.PI * 2);

      const outerR = getTieredTreeRadius(u, theta);
      const radialFrac = isOuterBough
        ? 0.46 + Math.pow(rng(), 0.45) * 0.56
        : 0.10 + Math.pow(rng(), 0.68) * 0.56;

      const r = outerR * radialFrac;
      const droop = getBoughDroop(Math.min(1, radialFrac), u);
      const y = TREE_CONFIG.baseY + u * TREE_CONFIG.height + droop + (rng() - 0.5) * 0.22 * (1.0 - u * 0.42);

      const i3 = i * 3;
      const i4 = i * 4;
      positions[i3] = Math.cos(theta) * r;
      positions[i3 + 1] = y;
      positions[i3 + 2] = Math.sin(theta) * r;

      const [cx, cy, cz] = sampleChaosPosition(rng, 5.2, 14.8, 0.65);
      chaosPositions[i3] = cx;
      chaosPositions[i3 + 1] = cy;
      chaosPositions[i3 + 2] = cz;

      randoms[i4] = rng();
      randoms[i4 + 1] = isOuterBough ? 0.68 + rng() * 0.72 : 0.92 + rng() * 0.75;
      randoms[i4 + 2] = rng();
      randoms[i4 + 3] = rng(); // rotation angle seed

      const edgeGold = Math.pow(Math.max(0, (radialFrac - 0.80) / 0.22), 2.0);
      const crownGold = Math.pow(Math.max(0, (u - 0.74) / 0.26), 1.8);
      const goldFactor = Math.min(1, edgeGold * 0.52 + crownGold * 0.66 + (rng() > 0.965 ? 0.48 : 0));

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

  // 3. Build 18,000 Pinpoint 24K Diamond Starlight Sparks
  const sparkGeometry = useMemo(() => {
    const rng = createRng(99887766);
    const positions = new Float32Array(STARDUST_SPARK_COUNT * 3);
    const chaosPositions = new Float32Array(STARDUST_SPARK_COUNT * 3);
    const randoms = new Float32Array(STARDUST_SPARK_COUNT * 4);
    const metas = new Float32Array(STARDUST_SPARK_COUNT * 3);

    for (let i = 0; i < STARDUST_SPARK_COUNT; i++) {
      const u = Math.pow(rng(), 0.74);
      const tierPos = u * TREE_CONFIG.tiers;
      const tierBias = Math.floor(tierPos) + Math.pow(rng(), 1.7) * 0.36;
      const uTiered = Math.min(0.992, tierBias / TREE_CONFIG.tiers);

      const theta = rng() * Math.PI * 2;
      const outerR = getTieredTreeRadius(uTiered, theta);
      const radialFrac = 0.85 + rng() * 0.19;
      const r = outerR * radialFrac;
      const droop = getBoughDroop(Math.min(1, radialFrac), uTiered);

      const i3 = i * 3;
      const i4 = i * 4;
      positions[i3] = Math.cos(theta) * r;
      positions[i3 + 1] = TREE_CONFIG.baseY + uTiered * TREE_CONFIG.height + droop + (rng() - 0.5) * 0.14;
      positions[i3 + 2] = Math.sin(theta) * r;

      const [cx, cy, cz] = sampleChaosPosition(rng, 4.6, 15.2, 0.75);
      chaosPositions[i3] = cx;
      chaosPositions[i3 + 1] = cy;
      chaosPositions[i3 + 2] = cz;

      randoms[i4] = rng();
      randoms[i4 + 1] = 0.52 + rng() * 0.9;
      randoms[i4 + 2] = rng();
      randoms[i4 + 3] = rng();

      metas[i3] = uTiered;
      metas[i3 + 1] = Math.min(1, radialFrac);
      metas[i3 + 2] = 0.56 + uTiered * 0.48;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aChaosPos', new THREE.BufferAttribute(chaosPositions, 3));
    geom.setAttribute('aRandom', new THREE.BufferAttribute(randoms, 4));
    geom.setAttribute('aMeta', new THREE.BufferAttribute(metas, 3));
    return geom;
  }, []);

  const crystalUniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uStrength: { value: 1.0 },
    }),
    []
  );

  const wispUniforms = useMemo(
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
      crystalGeometry.dispose();
      wispGeometry.dispose();
      sparkGeometry.dispose();
    };
  }, [crystalGeometry, wispGeometry, sparkGeometry]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const strength = treeRuntime.interactionStrength;
    const dpr = Math.min(state.gl.getPixelRatio(), 2);

    if (crystalMatRef.current) {
      crystalMatRef.current.uniforms.uTime.value = t;
      crystalMatRef.current.uniforms.uStrength.value = strength;
    }

    if (wispMatRef.current) {
      wispMatRef.current.uniforms.uTime.value = t;
      wispMatRef.current.uniforms.uStrength.value = strength;
      wispMatRef.current.uniforms.uPixelRatio.value = dpr;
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
      {/* Velvet emerald-obsidian interior core grounds the silhouette volume */}
      <mesh
        ref={trunkRef}
        position={[0, TREE_CONFIG.baseY + TREE_CONFIG.height * 0.44, 0]}
        renderOrder={0}
      >
        <coneGeometry args={[2.0, TREE_CONFIG.height * 0.88, 28, 1]} />
        <meshStandardMaterial
          color="#02170e"
          roughness={0.94}
          metalness={0.04}
          transparent
          opacity={0.9}
        />
      </mesh>

      {/* Layer 1: 15,000 True 3D Faceted Emerald & 24K Gold Crystal Shards */}
      <mesh geometry={crystalGeometry} frustumCulled={false} renderOrder={1}>
        <shaderMaterial
          ref={crystalMatRef}
          vertexShader={CRYSTAL_VERTEX_SHADER}
          fragmentShader={CRYSTAL_FRAGMENT_SHADER}
          uniforms={crystalUniforms}
          depthWrite={true}
          depthTest={true}
        />
      </mesh>

      {/* Layer 2: 70,000 Silky Antialiased Rotated Botanical Pine-Needle Wisps */}
      <points geometry={wispGeometry} frustumCulled={false} renderOrder={2}>
        <shaderMaterial
          ref={wispMatRef}
          vertexShader={WISP_VERTEX_SHADER}
          fragmentShader={WISP_FRAGMENT_SHADER}
          uniforms={wispUniforms}
          transparent={true}
          depthWrite={false}
          depthTest={true}
          blending={THREE.NormalBlending}
        />
      </points>

      {/* Layer 3: 18,000 Pinpoint 24K Diamond Starlight Motes */}
      <points geometry={sparkGeometry} frustumCulled={false} renderOrder={3}>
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
