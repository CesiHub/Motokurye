# Asset & License Manifest — MotoKurye: İstanbul

All project assets are original, self-contained, or licensed under permissive open licenses for offline bundling without third-party IP infringement.

## Fonts (`assets/fonts/`)
- `ChakraPetch-Bold.ttf` — SIL Open Font License 1.1 (see `assets/fonts/OFL.txt`)
- `VarelaRound-Regular.ttf` — SIL Open Font License 1.1 (see `assets/fonts/OFL.txt`)

## 3D Models (`assets/models/`)
Generated procedurally via `scripts/build_models.py` (Blender headless export, `export_lights=False`):
- `courier_moto.glb` — Original courier motorcycle + rider + thermal delivery box
- `istanbul_taxi.glb` — Original city taxi model
- `delivery_van.glb` — Original commercial delivery van
- `police_car.glb` — Original traffic police patrol car
- `ambulance_112.glb` — Original emergency 112 ambulance
- `istanbul_mosque.glb` — Original skyline landmark silhouette

## Textures (`assets/textures/`)
- `asphalt_road.png` — Seamless tileable asphalt road texture (project original)
- `cobblestone.png` — Seamless tileable cobblestone ground texture (project original)

## Audio (`assets/audio/`)
- `istanbul_groove.mp3` — Original ambient background music track; all vehicle/UI/impact SFX synthesized at runtime via Web Audio API (`src/audio.ts`).
