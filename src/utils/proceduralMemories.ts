import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so the tree's architectural silhouette
 * is reproducible, balanced, and exquisitely proportioned on every load.
 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Unified Architectural Tree Proportions (World Units)
 * Shared by Foliage, Ornaments, Garland, Tree Topper, PhotoOrnaments, and Stage
 * so every ornament nests seamlessly onto the scalloped spruce boughs.
 */
export const TREE_CONFIG = {
  baseY: -4.15,
  height: 9.2,
  topY: 5.05, // baseY + height
  maxRadius: 3.45,
  tiers: 11,
  chaosRadiusMin: 5.5,
  chaosRadiusMax: 12.8,
} as const;

/**
 * Computes the outer scalloped radius of the tiered imperial spruce
 * at normalized height u in [0, 1] and azimuth angle theta (radians).
 * Creates realistic layered bough shelves rather than a sterile cone.
 */
export function getTieredTreeRadius(u: number, theta: number): number {
  const clampedU = Math.max(0, Math.min(1, u));
  // Overall noble spruce taper (slightly flared skirt at bottom, graceful spire near apex)
  const macroEnvelope = Math.pow(1.0 - clampedU * 0.965, 0.86) * TREE_CONFIG.maxRadius;

  // Tiered horizontal bough shelves (11 cascading whorls)
  const tierPos = clampedU * TREE_CONFIG.tiers;
  const tierIndex = Math.floor(tierPos);
  const tierFrac = tierPos - tierIndex; // 0 = bottom flare of tier, 1 = tucked under next tier

  // Sawtooth-like botanical cascade: widest near bottom of each tier, tucked under above
  const tierShelf = 0.72 + 0.34 * Math.pow(1.0 - tierFrac, 0.58);

  // Scalloped radial branch lobes (more lobes near base, fewer near crown)
  const lobeCount = Math.max(5, Math.round(9 - clampedU * 4));
  const tierPhase = tierIndex * 1.18;
  const branchLobe = 0.88 + 0.14 * Math.cos(theta * lobeCount + tierPhase);

  // Taper cleanly right at the pinnacle beneath the Tree Topper
  const apexTaper = clampedU > 0.94 ? 1.0 - ((clampedU - 0.94) / 0.06) * 0.55 : 1.0;

  return Math.max(0.06, macroEnvelope * tierShelf * branchLobe * apexTaper);
}

/**
 * Vertical bough droop offset (outer tips curve gently downward with botanical weight,
 * then curl subtly upward right at the needle tip).
 */
export function getBoughDroop(radialFrac: number, u: number): number {
  const droopScale = (1.0 - u * 0.7) * 0.44;
  return -Math.pow(radialFrac, 1.55) * droopScale + Math.pow(radialFrac, 4.0) * 0.1;
}

/**
 * Generates a curated spherical-shell chaos coordinate so exploded particles
 * form a rich, balanced 3D celestial nebula rather than clumping at origin.
 */
export function sampleChaosPosition(
  rng: () => number,
  minR: number = TREE_CONFIG.chaosRadiusMin,
  maxR: number = TREE_CONFIG.chaosRadiusMax,
  yOffset: number = 0.4
): [number, number, number] {
  const u = rng();
  const v = rng();
  const theta = u * Math.PI * 2.0;
  const phi = Math.acos(2.0 * v - 1.0);
  // Slight preference for mid-to-outer orbital shell for dramatic spatial depth
  const r = minR + Math.pow(rng(), 0.72) * (maxR - minR);
  const sinPhi = Math.sin(phi);
  return [
    r * sinPhi * Math.cos(theta),
    r * Math.cos(phi) * 0.78 + yOffset,
    r * sinPhi * Math.sin(theta),
  ];
}

export interface DefaultMemorySpec {
  id: string;
  title: string;
  subtitle: string;
  palette: [string, string, string];
  motif: 'star' | 'vendome' | 'champagne' | 'snowflakes' | 'constellation' | 'wreath';
}

const DEFAULT_MEMORY_SPECS: DefaultMemorySpec[] = [
  {
    id: 'default-mem-1',
    title: "Nuit d'Or",
    subtitle: 'PLACE VENDÔME • DEC',
    palette: ['#041b13', '#0b4430', '#f6d57a'],
    motif: 'vendome',
  },
  {
    id: 'default-mem-2',
    title: 'Étoile Polaire',
    subtitle: 'WINTER SOLSTICE',
    palette: ['#071320', '#132d46', '#ffe49e'],
    motif: 'star',
  },
  {
    id: 'default-mem-3',
    title: 'Minuit Doré',
    subtitle: 'GRAND SOIRÉE',
    palette: ['#1d0810', '#4a1021', '#f7cf73'],
    motif: 'champagne',
  },
  {
    id: 'default-mem-4',
    title: "Forêt d'Émeraude",
    subtitle: 'ALPINE NOCTURNE',
    palette: ['#021610', '#0d4e38', '#e8c468'],
    motif: 'wreath',
  },
  {
    id: 'default-mem-5',
    title: "Cristal d'Hiver",
    subtitle: 'FIRST SNOWFALL',
    palette: ['#09151c', '#183747', '#f9e7b5'],
    motif: 'snowflakes',
  },
  {
    id: 'default-mem-6',
    title: 'Constellation',
    subtitle: 'LUMINARY ARCHIVE',
    palette: ['#0b0e19', '#1e2140', '#ffd875'],
    motif: 'constellation',
  },
];

/**
 * Generates museum-grade illustrated holiday keepsake textures via Canvas2D
 * so the Polaroid ornaments shine immediately on initial load before user uploads.
 */
export function createCuratedDefaultMemories(): Array<{
  id: string;
  name: string;
  caption: string;
  url: string;
  texture: THREE.Texture;
  isDefault: true;
  aspectRatio: number;
}> {
  if (typeof document === 'undefined') return [];

  return DEFAULT_MEMORY_SPECS.map((spec, idx) => {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Rich nocturnal luxury radial backdrop
    const bgGrad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.38,
      size * 0.05,
      size * 0.5,
      size * 0.5,
      size * 0.72
    );
    bgGrad.addColorStop(0, spec.palette[1]);
    bgGrad.addColorStop(1, spec.palette[0]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    // Subtle fine gold frame inlay
    ctx.strokeStyle = 'rgba(246, 213, 122, 0.38)';
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 22, size - 44, size - 44);
    ctx.strokeStyle = 'rgba(246, 213, 122, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(30, 30, size - 60, size - 60);

    // Ambient stardust specks
    const rng = createRng(1001 + idx * 77);
    for (let i = 0; i < 90; i++) {
      const x = 32 + rng() * (size - 64);
      const y = 32 + rng() * (size - 64);
      const r = 0.7 + rng() * 2.1;
      const alpha = 0.15 + rng() * 0.65;
      ctx.fillStyle = `rgba(255, 236, 180, ${alpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Hero gold foil emblem by motif
    ctx.save();
    ctx.translate(size * 0.5, size * 0.44);
    const gold = spec.palette[2];

    if (spec.motif === 'star') {
      // Soft halo
      const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, 145);
      halo.addColorStop(0, 'rgba(255, 235, 170, 0.55)');
      halo.addColorStop(0.5, 'rgba(232, 193, 90, 0.16)');
      halo.addColorStop(1, 'rgba(232, 193, 90, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, 145, 0, Math.PI * 2);
      ctx.fill();

      // 8-point compass star
      ctx.fillStyle = gold;
      for (let k = 0; k < 8; k++) {
        ctx.save();
        ctx.rotate((k * Math.PI) / 4);
        const len = k % 2 === 0 ? 118 : 66;
        const w = k % 2 === 0 ? 18 : 11;
        ctx.beginPath();
        ctx.moveTo(0, -len);
        ctx.lineTo(w, 0);
        ctx.lineTo(0, len * 0.18);
        ctx.lineTo(-w, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(255, 240, 195, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 88, 0, Math.PI * 2);
      ctx.stroke();
    } else if (spec.motif === 'vendome') {
      // Stylized luminous gilded pine silhouette with glowing rings
      for (let ring = 0; ring < 3; ring++) {
        ctx.strokeStyle = `rgba(246, 213, 122, ${(0.35 - ring * 0.08).toFixed(2)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -8, 65 + ring * 34, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = gold;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let t = 0; t <= 120; t++) {
        const p = t / 120;
        const angle = p * Math.PI * 10;
        const radius = p * 98;
        const x = Math.cos(angle) * radius;
        const y = -115 + p * 215 + Math.sin(angle) * radius * 0.18;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      // Top star dot
      ctx.fillStyle = '#fff5d1';
      ctx.beginPath();
      ctx.arc(0, -120, 10, 0, Math.PI * 2);
      ctx.fill();
    } else if (spec.motif === 'champagne') {
      // Art Deco champagne sunburst & twin flutes silhouette
      ctx.strokeStyle = 'rgba(247, 207, 115, 0.32)';
      ctx.lineWidth = 1.4;
      for (let r = 0; r < 16; r++) {
        const ang = (r / 16) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * 28, Math.sin(ang) * 28);
        ctx.lineTo(Math.cos(ang) * 145, Math.sin(ang) * 145);
        ctx.stroke();
      }
      ctx.strokeStyle = gold;
      ctx.lineWidth = 3;
      [-28, 28].forEach((offset, i) => {
        ctx.save();
        ctx.translate(offset, 10);
        ctx.rotate(i === 0 ? 0.14 : -0.14);
        ctx.beginPath();
        ctx.moveTo(-18, -78);
        ctx.lineTo(18, -78);
        ctx.lineTo(8, 12);
        ctx.lineTo(-8, 12);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 12);
        ctx.lineTo(0, 72);
        ctx.moveTo(-20, 72);
        ctx.lineTo(20, 72);
        ctx.stroke();
        ctx.restore();
      });
    } else if (spec.motif === 'wreath') {
      // Botanical gilded wreath
      ctx.strokeStyle = gold;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 86, 0, Math.PI * 2);
      ctx.stroke();
      for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * Math.PI * 2;
        ctx.save();
        ctx.rotate(ang);
        ctx.translate(86, 0);
        ctx.fillStyle = k % 3 === 0 ? '#fff2c6' : gold;
        ctx.beginPath();
        ctx.ellipse(0, -14, 5, 16, 0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(0, 14, 5, 16, -0.45, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (spec.motif === 'snowflakes') {
      // Crystalline geometric frost mandala
      ctx.strokeStyle = gold;
      ctx.lineWidth = 2.6;
      for (let k = 0; k < 6; k++) {
        ctx.save();
        ctx.rotate((k * Math.PI) / 3);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -112);
        ctx.moveTo(0, -45);
        ctx.lineTo(-22, -68);
        ctx.moveTo(0, -45);
        ctx.lineTo(22, -68);
        ctx.moveTo(0, -78);
        ctx.lineTo(-18, -96);
        ctx.moveTo(0, -78);
        ctx.lineTo(18, -96);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = '#fff9e6';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Celestial constellation network
      const pts: Array<[number, number]> = [
        [-88, -42],
        [-38, -82],
        [18, -52],
        [78, -76],
        [94, 12],
        [24, 48],
        [-44, 62],
        [-92, 18],
        [0, -4],
      ];
      ctx.strokeStyle = 'rgba(255, 216, 117, 0.48)';
      ctx.lineWidth = 1.6;
      const edges: Array<[number, number]> = [
        [0, 1],
        [1, 2],
        [2, 3],
        [3, 4],
        [4, 5],
        [5, 6],
        [6, 7],
        [7, 0],
        [1, 8],
        [8, 2],
        [8, 5],
        [8, 6],
      ];
      edges.forEach(([a, b]) => {
        ctx.beginPath();
        ctx.moveTo(pts[a][0], pts[a][1]);
        ctx.lineTo(pts[b][0], pts[b][1]);
        ctx.stroke();
      });
      pts.forEach(([px, py], i) => {
        const g = ctx.createRadialGradient(px, py, 1, px, py, i === 8 ? 22 : 12);
        g.addColorStop(0, '#fffaf0');
        g.addColorStop(0.45, gold);
        g.addColorStop(1, 'rgba(255, 216, 117, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, i === 8 ? 22 : 12, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.restore();

    // Subtle engraved editorial typography at bottom of print
    ctx.fillStyle = 'rgba(255, 240, 200, 0.92)';
    ctx.font = '500 28px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(spec.title, size * 0.5, size - 78);

    ctx.fillStyle = 'rgba(232, 193, 90, 0.72)';
    ctx.font = '500 13px sans-serif';
    ctx.fillText(spec.subtitle, size * 0.5, size - 52);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.needsUpdate = true;

    return {
      id: spec.id,
      name: spec.title,
      caption: spec.title,
      url: canvas.toDataURL('image/jpeg', 0.88),
      texture,
      isDefault: true as const,
      aspectRatio: 1,
    };
  });
}
