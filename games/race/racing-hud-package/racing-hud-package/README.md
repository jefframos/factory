# Synthwave racing HUD — implementation handoff

## Objective
Replace the existing HUD without changing the race mechanics, camera, road, cars, controls or game state. Match the latest style-guide reference: angular, compact dark-indigo glass panels, cyan edge lighting, restrained magenta highlights, italic bold white numerals. Avoid generic chunky blue mobile buttons.

## Reference priority
1. `references/style-guide.png` — primary visual target and layout. The seven components shown on the right are the design authority.
2. `references/mockup-v2.png` — secondary full-screen composition reference.
3. `references/mockup-v1.png` — earlier exploration, not the final target.
4. `references/original-game.webp` — actual game before redesign; use to preserve functionality and existing icon language.
`reference-crops/` contains close-ups of the primary guide, with text/icons/background baked in; never use those directly as runtime textures. `panels/` contains newly reconstructed transparent PNGs and editable SVG paths. They approximate the reference geometry rather than being exact extracted layers. The earlier mismatched standalone panels are intentionally excluded.

## Asset inventory
See `panel-manifest.json` for filenames and logical sizes. PNGs are 2x resolution; SVGs are editable source. All panel assets are blank: no hardcoded game values or icons. Use existing game icons for money, fuel, nitro, finish flag and garage. Draw the pause glyph from two simple white bars if a real pause action exists. Do not replace the actual garage action with pause just because the concept shows pause.

| Component | Assets | Anchor / target |
|---|---|---|
| Position | position-panel, position-label | Top left; 180–220 x 95–115 logical px |
| Race progress | progress-track, progress-fill, progress-marker | Top centre; 40–45% viewport width, 18–26 px high |
| Money | money-panel | Top right; 170–210 x 50–65 |
| Garage/pause | pause-button | Beneath money on right; 58–76 square |
| Fuel | fuel-track, fuel-segment | Left below position; 36–48 x 180–240 |
| Speed | speed-panel, speed-segment | Bottom centre; 250–320 x 75–95 |
| Nitro | nitro-button, nitro-track | Bottom right; button 82–110 square, track immediately left |

Sizes are starting points on a roughly 1326 x 1152 reference viewport, not hard requirements. Scale responsively; preserve relative positions and avoid collisions. Never stretch diagonal corners. Maintain safe margins ~24 px on desktop reference, 12–16 CSS px on narrow mobile, plus device safe areas.

## Design tokens
- Deep indigo #0B0420; purple #3A0D6B; magenta #FF2EC7; cyan #00E5FF; sunset #FFC95A (guide palette).
- Panel fill dark and nearly opaque; thin cyan rim (about 1–2 screen px), optional pink top rim, subtle reflection. Do not add bloom filters per component; baked edge treatment is sufficient.
- Typography: reuse existing bold italic racing-compatible font, white with subtle dark shadow. No new font dependency required. Large main values, smaller units and labels. Main numbers should remain readable on small screens.

## Runtime behaviour
- Position: display current rank / total racers, e.g. 5 / 6. Label POSITION, optional small magenta tab. Rank is dominant.
- Progress: render track once. Position player marker from normalized course progress; rivals use smaller white or muted markers. Finish flag stays at right edge. Progress may be shown as fill where supported; no hardcoded markers. Handle clamping to [0,1].
- Money: use current currency state and existing cash icon. Keep right-aligned number with room for larger values; abbreviate only if existing convention supports it.
- Garage/pause: keep actual existing garage behaviour and garage icon; if pause is supported as a separate existing action, use same panel shape for it. No new game action required.
- Fuel: existing fuel icon at top, stacked red/pink segments filled from bottom, dark empty segments. Use live fuel fraction, not 6/6 (that number in a concept is not a verified fuel value). Low fuel should be distinguishable; optional restrained pulse only when critically low.
- Speed: live numeric speed, mph unit, horizontal stepped cyan-to-magenta bar. Tint white speed-segment texture per index and show inactive segments dimmed. Scale fill to actual game speed range, not to the example 237 mph.
- Nitro: reuse nitro bottle icon; separate vertical cyan charge meter from its action button. Keep existing input semantics and cooldown/availability. Do not invent a charge count. Visually distinguish unavailable and pressed states, and preserve touch hit target (at least 44 CSS px).

## PixiJS implementation plan
1. Inspect repo conventions, existing HUD and state sources; list affected files before changing them. Reuse the project's asset loader, UI layer, input service, and resize/layout utilities. Verify imports against actual exports. Do not invent framework API names.
2. Load PNGs through existing asset pipeline/atlas. Use texture resolution 2 or equivalent logical sprite sizing. Prefer separate sprites for angled panels rather than nine-slicing across slants. For long progress track, use fixed-size caps + stretchable centre or redraw shape in Graphics on resize; preserve border thickness. Keep labels, icons, fills and markers separate.
3. Build reusable HUD components using Containers/Sprites/Graphics/Text (or existing equivalents). Keep HUD separate from gameplay camera and world transforms. Use one shared token/config definition. Avoid DOM overlays unless the existing HUD architecture requires them.
4. Bind existing state and events. Update text only when displayed value changes, update meter transforms/visibility in place, do not recreate textures or text each frame. Keep interactivity only on actual controls.
5. Implement responsive anchors. Desktop and landscape: top row, left fuel, bottom centre speed, bottom right nitro. Portrait: shrink/reflow top row, move progress to a second row if required, shorten fuel meter, and reserve touch steering space. Keep centre road and player car unobstructed.
6. Run typecheck/build and existing tests. Use Playwright to launch and play the real game. Capture baseline and new HUD at comparable game states. Do not change gameplay to make the HUD test easier.

## Acceptance checks
- [ ] Compare screenshot to primary style-guide: silhouettes, palette, rim, scale, anchors, hierarchy.
- [ ] Test 1326x1152, 1920x1080, 844x390 and 390x844; no clipped controls or overlapping HUD elements.
- [ ] Test initial race, mid-race, finish, fuel empty/full, nitro empty/full/active, long money value, first and last rank.
- [ ] Verify garage/pause and nitro actions behave as before; mouse/touch/keyboard steering unchanged.
- [ ] Verify progress and speed display correct live values and fuel drains in correct direction.
- [ ] Compare FPS with original HUD on same device; avoid unnecessary per-frame allocations and filters.
- [ ] No changes outside HUD and necessary asset wiring unless separately approved.

## Known limitations / decisions
The reference is a generated visual concept, not a layered design file. The provided vector panel templates are deliberately simplified reconstructions; compare against reference and adjust corner curves or highlights if needed. Original icons and game-specific state bindings must be obtained from the repo; they are not included as standalone textures here. No game repo was available, so the implementation has not been built or tested. The layout follows the latest style guide, retaining bottom-centre speed and left-side fuel, rather than the earlier textual proposal to move both.
