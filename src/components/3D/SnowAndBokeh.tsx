import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { treeRuntime } from '../../stores/useTreeStore';
import { createRng } from '../../utils/proceduralMemories';

const SNOW_COUNT = 3400;

const SNOW_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uStrength;
  uniform float uPixelRatio;

  attribute vec4 aParams; // x: speed, y: size, z: phase, w: isGoldBokeh (0..1)

  varying float vGold;
  varying float vAlpha;

  void main() {
    vec3 pos = position;

    // Gentle snow fall wrapping smoothly from y = +12 down to y = -4.5
    float fallRate = mix(0.28, 0.62, aParams.x) * mix(0.45, 1.0, uStrength);
    float yRange = 16.5;
    float wrappedY = mod(pos.y - uTime * fallRate + 4.5, yRange) - 4.5;
    pos.y = wrappedY;

    // Soft atmospheric cross-drift
    float driftAmp = mix(0.45, 1.15, aParams.w);
    pos.x += sin(uTime * 0.35 + aParams.z * 6.2831) * driftAmp;
    pos.z += cos(uTime * 0.28 + aParams.z * 6.2831) * driftAmp;

    // Slow cosmic rotation in Chaos mode
    float rot = uTime * 0.04 * (1.0 - uStrength);
    float c = cos(rot);
    float s = sin(rot);
    pos.xz = mat2(c, -s, s, c) * pos.xz;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(1.8, -mvPos.z);
    vGold = aParams.w;

    // Fade gently near top & floor boundaries so particles never pop
    float verticalFade = smoothstep(-4.4, -2.5, pos.y) * smoothstep(12.0, 9.5, pos.y);
    float twinkle = 0.5 + 0.5 * sin(uTime * 1.9 + aParams.z * 31.4);
    vAlpha = verticalFade * twinkle * mix(0.42, 0.24, aParams.w);

    float baseSize = mix(7.5, 22.0, aParams.w) * aParams.y;
    gl_PointSize = clamp((baseSize * uPixelRatio) / dist * 6.5, 1.4, 34.0);
  }
`;

const SNOW_FRAGMENT_SHADER = /* glsl */ `
  varying float vGold;
  varying float vAlpha;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float r = length(uv);
    if (r > 0.5) discard;

    // Crisp crystal flake vs. creamy 35mm cinema gold bokeh disc
    float crystal = exp(-r * r * 18.0);
    float bokehDisc = smoothstep(0.5, 0.26, r) * (0.7 + 0.3 * smoothstep(0.18, 0.42, r));
    float mask = mix(crystal, bokehDisc, vGold);

    vec3 snowColor = vec3(0.52, 0.64, 0.72);
    vec3 goldBokeh = vec3(0.92, 0.58, 0.14);
    vec3 col = mix(snowColor, goldBokeh, vGold);

    gl_FragColor = vec4(col, mask * vAlpha);
  }
`;

/**
 * Ambient Atmospheric Depth Layer:
 * Softly drifting crystalline diamond snow & warm 35mm champagne-gold cinema bokeh orbs.
 */
export function SnowAndBokeh() {
  const { gl } = useThree();
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const geometry = useMemo(() => {
    const rng = createRng(122500);
    const positions = new Float32Array(SNOW_COUNT * 3);
    const params = new Float32Array(SNOW_COUNT * 4);

    for (let i = 0; i < SNOW_COUNT; i++) {
      const isGoldBokeh = rng() > 0.72 ? 1.0 : 0.0;
      // Distribute across wide theatrical volume, keeping immediate camera lens clear
      const angle = rng() * Math.PI * 2;
      const radius = isGoldBokeh ? 5.2 + rng() * 14.5 : 3.2 + rng() * 17.5;
      const y = -4.5 + rng() * 16.5;

      const i3 = i * 3;
      const i4 = i * 4;
      positions[i3] = Math.cos(angle) * radius;
      positions[i3 + 1] = y;
      positions[i3 + 2] = Math.sin(angle) * radius;

      params[i4] = rng(); // speed
      params[i4 + 1] = 0.45 + rng() * 0.95; // size
      params[i4 + 2] = rng(); // phase
      params[i4 + 3] = isGoldBokeh;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geom.setAttribute('aParams', new THREE.BufferAttribute(params, 4));
    return geom;
  }, []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uStrength: { value: 1.0 },
      uPixelRatio: { value: Math.min(gl.getPixelRatio(), 2) },
    }),
    [gl]
  );

  useEffect(() => {
    return () => geometry.dispose();
  }, [geometry]);

  useFrame((state) => {
    if (!matRef.current) return;
    matRef.current.uniforms.uTime.value = state.clock.elapsedTime;
    matRef.current.uniforms.uStrength.value = treeRuntime.interactionStrength;
    matRef.current.uniforms.uPixelRatio.value = Math.min(state.gl.getPixelRatio(), 2);
  });

  return (
    <points geometry={geometry} frustumCulled={false} renderOrder={4}>
      <shaderMaterial
        ref={matRef}
        vertexShader={SNOW_VERTEX_SHADER}
        fragmentShader={SNOW_FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}
