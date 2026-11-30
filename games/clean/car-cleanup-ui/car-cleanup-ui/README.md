# Car Cleanup — HUD implementation specification

## Goal
Recreate the mockup in PixiJS 8 as a responsive overlay over the Three.js garage. Preserve the vehicle as the main interaction surface. The supplied PNGs are independent textures: never bake labels, values, icons or progress into a scalable panel. The mockup is a visual reference, not a flattened production HUD.

## Layout
Use a logical portrait canvas of 540 × 700 (reference proportions), safe-area padding 12, and responsive anchors. Scale UI with viewport width, capped on desktop; use available safe height for spacing. All measurements below are logical pixels and starting points, not fixed device pixels.

| Element | Anchor | Suggested dimensions | Behavior |
|---|---|---|---|
| Settings | top left | 42 × 42 | Pause/open settings |
| Level shield | top, left of progress | 52 × 58 | Overlay centered level text |
| Main progress | top center | 220 × 28 | Overall vehicle completion, 0–100% |
| Currency | top right | 112 × 36 | Coin icon and live number; plus optional |
| Stage strip | below top HUD | 300 × 48 | Optional compact Scrub/Rinse/Dry/Polish sequence |
| Objectives | upper left | 150 × 125 | Tool/stage icons and small progress bars |
| Coverage | upper right | 100 × 135 | Top-down segmented vehicle schematic |
| Zoom | right, lower middle | 42 × 42 each | Plus/minus; clamp camera zoom |
| Context hint | bottom center above toolbar | 250 × 38 | Current instruction, no permanent obstruction |
| Tool dock | bottom center | 390 × 76 | Four equal slots, camera separate if space permits |
| Camera | bottom right | 54 × 54 | Existing camera action; preserve actual game behavior |

On short landscape screens move the tool dock to the lower edge, reduce objectives to current stage, and collapse coverage if necessary. Never overlap the car interaction region with invisible hit areas. Use at least 44 CSS pixels for touch targets. Maintain a 6–10 logical pixel gap between controls.

## Visual direction
Angular clipped corners, dark navy panels with layered cool-blue bevels, saturated yellow for selection, cyan for cleaning progress, green for camera/positive action. Avoid adding extra black strokes to the supplied backgrounds. Palette: navy #12263E, panel #233F63, bevel #93B8DD, yellow #FFD04B, cyan #40B9FF, green #08B84B, white #FFFFFF. Suggested fonts: Nunito ExtraBold/Black or Montserrat Bold (not bundled); white text, subtle dark shadow. Main percentage 20–24 px, currency 18–22 px, labels 11–14 px. Keep labels live Pixi Text or BitmapText.

## Components and data
- `HudRoot`: owns responsive layout and subscriptions; remains above the 3D canvas.
- `TopHud`: level, overall progress and coins. Update from authoritative game state; do not maintain independent totals.
- `CleaningStages`: scrub, rinse, dry, polish in configured order. The order is a proposed UI mapping; use existing game rules if different. Active stage yellow, complete stage checkmark, future stage muted. Avoid duplicating progress if the objectives panel is visible.
- `ObjectivesPanel`: one row per existing objective, icon + fill + optional numerical progress. Hide completed rows only if that matches gameplay.
- `CoveragePanel`: render top-down vehicle using Pixi Graphics, with separate hood, roof, rear, side and wheel regions. Bind region colors to actual cleaning telemetry; brown dirty, cyan in progress, green completed. Do not invent region completion. Outline and region separators remain visible. This schematic is intentionally procedural, not a bundled texture.
- `ToolDock`: sponge, washer, cloth, polish. Each slot is a separate nine-slice background plus centered 128 px source icon rendered at roughly 38–46 logical px. Locked slots retain readable silhouettes with a lock overlay. Selected tool uses yellow frame; disabled tools cannot be triggered.
- `CameraControls`: zoom plus/minus, optional rotation arrows only if supported. Camera button uses existing capture/inspection action.
- `ContextHint`: examples: SCRUB THE DIRT OFF!, RINSE THE SOAP!, DRY THE CAR!, POLISH TO SHINE! Display only applicable instructions; animate in/out rather than covering the car persistently.

## Nine-slice assets
All shapes are standalone RGBA PNGs with transparent clipped corners. Exact source dimensions and insets are in `nine-slice.json`. Use those values, not guessed borders. Minimum render dimensions must exceed the sum of opposing insets (or uniformly scale a containing component down). Keep bevel proportions intact. Text, title tabs, icons and locks are separate children. Vertical face gradients may stretch with the center; do not stretch entire textures as ordinary sprites.

```ts
import { Assets, NineSliceSprite, Sprite, Container } from 'pixi.js';
// spec is an entry from nine-slice.json
const texture = await Assets.load(spec.file);
const panel = new NineSliceSprite({ texture,
  leftWidth: spec.leftWidth, rightWidth: spec.rightWidth,
  topHeight: spec.topHeight, bottomHeight: spec.bottomHeight,
  width: 180, height: 100 });
const root = new Container();
root.addChild(panel);
const icon = new Sprite(await Assets.load('icons/sponge.png'));
icon.anchor.set(0.5); icon.setSize(44, 44);
icon.position.set(90, 50); root.addChild(icon);
```

For progress: render the track at full size, then render a full-width fill inside its interior and clip it with a Graphics mask whose width is `innerWidth * clamp(progress,0,1)`. This avoids squashing end caps at very small values. Hide fill at zero. Use yellow fill for secondary objectives only if desired. The mask must not extend over track borders.

## Interaction and motion
Set `eventMode = 'static'` only on interactive controls; use non-interactive decorations. Prevent a pointer that starts on a HUD control from initiating a car scrub or camera drag; use a shared pointer ownership mechanism across Pixi and Three. Press feedback: scale 0.94 for ~80 ms then return to 1 over ~120 ms; apply scale to the whole slot container, not its sliced background alone. Progress tween ~150–250 ms; selected state transitions ~120 ms. Keep input responsive during animations. Respect reduced motion where available. Reuse textures and update values only when state changes; avoid recreating Graphics every frame.

## Asset inventory
- `icons/`: sponge, washer, cloth, polish, water, sparkle, coin, shield; white standalone utility glyphs (settings, plus, camera, lock, zoom in/out, rotate left/right). All 128 × 128 RGBA. Shield level number is live text.
- `shapes/`: navy panel, accent panel, blue/yellow/green buttons, idle/locked/selected tool tiles, hint, progress track, blue and yellow fills. No baked text or icon.
- `nine-slice.json`: per-texture pixel dimensions and slice insets.
- `mockup.png`: design reference.

## Acceptance checklist
- HUD remains legible on portrait phone and landscape desktop; no safe-area clipping.
- Car is unobstructed during scrubbing; tool interactions do not leak into gameplay.
- All four tool states render correctly; unavailable tools do not accept input.
- Progress displays correctly at 0%, 1%, 50%, and 100%; no distorted caps.
- Panels resize without changing corner geometry; no baked checkerboard backgrounds.
- Coverage agrees with real game state; level and currency update live.
- Verify actual stage order, camera behavior and source icon edges in-engine. The artwork was derived from a generated reference; the separate nine-slice shapes are reconstructed approximations, not pixel-identical exports of that reference.
