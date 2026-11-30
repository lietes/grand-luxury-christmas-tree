# L'Arbre d'Or — Grand Luxury Interactive Christmas Tree

A cinematic, high-performance 3D interactive holiday installation built with **React 19**, **TypeScript**, **Three.js / React Three Fiber**, **Drei**, **Postprocessing**, **Zustand**, **Tailwind CSS**, and **MediaPipe Hand Landmarker**.

## Live Demo

- **GitHub Pages:** https://lietes.github.io/grand-luxury-christmas-tree/

## Highlights

- **65,500+ Custom Shader Foliage Particles**: Multi-layer Tiered-Spiral deep emerald pine needles with linear-calibrated jewel color grading, gilded branch tips, breathing breeze animation, and helical vortex morphing.
- **Haute-Joaillerie Ornaments & Differential Physics**:
  - Faceted 3D beveled 24K gold 5-point Tree Topper with orbiting armillary rings & volumetric anamorphic starburst halo.
  - Four staggered physical inertia tiers: wrapped velvet/lacquer gift boxes with gold ribbons (slowest) → mirror-polished baubles, crown caps & diamond crystals (standard) → twin-helix liquid-gold pearl garland (medium-fast) → 480 twinkling HDR fairy lights (fastest).
- **Obsidian Mirror Stage & Cinema Post-Processing**: High-resolution `MeshReflectorMaterial` floor, gilded double-ring pedestal plinth, procedural studio `<Lightformer>` HDRI environment, ACES Filmic tone mapping, mipmap Bloom, Vignette, and burst-reactive Chromatic Aberration.
- **Hybrid Gesture & Mouse Interaction + Strict Camera Lock**:
  - **Open Hand** → `interactionStrength = 0.0` (Chaos Unleashed)
  - **Closed Fist** → `interactionStrength = 1.0` (Tree Formed)
  - **Strict Lock**: Camera resets and locks to Imperial Front when `interactionStrength >= 0.5`; smoothly unlocks into spherical Parallax Orbit when `< 0.5`.
- **Batch Polaroid Photo Memories**: Click **Upload Memories** or drag-and-drop multiple photos to hang gilded archival Polaroids across the tree; in Chaos mode, frames open into a camera-facing Billboard gallery.

## Development

```bash
npm install
npm run dev
npm run build
```
