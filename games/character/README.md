# Character Library

A standalone character-pack playground. Existing games are not imported, modified, or needed at runtime.
This is a development tool, not a shipping game: it uses THREE directly without game progression, shops,
platform SDKs, PIXI menus, or saves.

## Run

From the repository root, using the existing installed dependencies:

```powershell
npm --prefix games\character run dev
npm --prefix games\character run build
npm --prefix games\character test
```

Open http://127.0.0.1:8010. These commands do not change `.env`, the active game, the cached-build registry,
or other games' public assets. Production output is local to this project's ignored `dist/` folder.

Move with WASD/arrows or the left analog stick; jump with Space or the JUMP button.
Analog magnitude controls speed.

### Camera modes

Pick a mode from **Camera mode** or press **C** to cycle:

- **Third person** (default): drag the scene to look, scroll to zoom, over-the-shoulder framing.
- **Rear follow**: the original automatic chase camera.
- **Top down**, **Isometric**, **Side**: fixed views; movement stays relative to the view.
- **Orbit (inspect mesh)**: drag around the character, scroll/pinch to zoom, centered on the character.

Third/rear cameras pull in front of walls. Distance/height sliders apply to third and rear modes.
Vertical follow works like a platformer camera: on the ground it eases to the new floor height (no jolt on
stairs); while airborne it keeps the last ground height and only moves if the player leaves a vertical comfort
zone (about 1.6 m above or 0.4 m below), so ordinary jumps do not move the camera.

### Gym scene

The main scene is a bounded gym (`game/Gym.ts`) with simple AABB physics (`game/Physics.ts`):

- **Weapons table**: walk up and press **F** / GRAB to pick up a weapon (equips it; **E** uses it).
  **F** next to another item swaps; **F** with nothing in reach drops; **Q** throws.
- **Egg nest**: small eggs are carried in one hand. The giant gold egg needs both hands,
  slows you down, and disables jumping.
- **Jump boxes** (0.5?2.1 m) and **stairs** (0.25 m rise; steps up to 0.36 m are walked up automatically).
- **Climb wall** and **high ledges**: yellow lips mark grabbable edges. Jump at the edge while moving into it
  to hang; **A/D** shimmy hand over hand, **Space** climbs up, **F** / the **LET GO** button drops.
  Pulling away never drops you, so a stray stick input on mobile is safe. Carrying an egg prevents grabbing.
- **Ladder tower**: the ladder glows when you are close enough; **F** / GRAB climbs on, **W/S** or stick
  up/down climbs, reaching the top climbs over, walking down at the bottom steps off, **F** / LET GO jumps off.
  The GRAB button turns into LET GO while hanging or on a ladder.
- **Push crates**: walk into the solid crates to slide them; they collide and stack.

Carry and climb poses are an IK layer (`packs/HoldLayer.ts`) applied after animations and swings, so they work
on every pack. Climbing poses (`ledge`, `ladder`) also place the feet with leg IK and hold a still body pose
instead of jump/fall. `game/LimbStepper.ts` moves hands and feet one at a time (hand over hand on ledges,
rung to rung on ladders). `CharacterInstance` exposes `metrics`, `setHold(pose)` and `holdPoint(target)`.
`FreeController.step(delta, input, heading, colliders)` now takes world colliders (defaults to none) and has
`ground`, `air`, `hang`, `ladder` and `climb` modes (`mountLadder(ladder)`, `drop()`); call `configure(character.metrics)` when swapping packs.

## Weapons and action previews

Open the **Weapons** tab to equip a copied pickaxe, sword, pistol, or an imported item on any pack.
Use **Preview action** or **E** to play the item's selected procedural swing or animation clip.
Procedural swings pose the arms with additive core twist/lean and head counter-rotation; clip-based
swings, pistol aim, and recoil use the upper-body mask. The hips and legs keep walking or running underneath.
The pistol has a brief muzzle flash. **Preview roll** or **R** plays a full-body in-place roll,
even with empty hands; only rolling pauses movement. Actions require grounded feet and pause jumping
until finished. These are inspection previews, not combat, projectiles, or hit detection.
All camera modes remain available in either tab.
Hosts can use `busy` to prevent overlapping one-shots and `movementLocked` to pause input only for rolls;
weapon actions do not lock locomotion.

### Fit and bake an item

1. Select the character pack and item. Each character style has its own saved fit for that item.
2. Select **Custom procedural swing** (default for melee) or **Imported animation clip**. Choose the
   hold pose (**relaxed** or **pistol aim**) and playback speed (0.1-3x). Imported clips remain available
   for recoil or comparison; procedural swings do not play an imported attack animation.
3. Switch the camera to Orbit to inspect the hand. Use **Move** / **Rotate** drag handles, or the paired sliders
   and exact numeric fields for position, rotation, and scale. Dragging pauses the character pose.
   **Pause pose for fitting** can also freeze a useful frame during an action; uncheck it to resume.
   Previewing a new action unpauses the character. Scale is uniform.
4. Click **Save / bake item**. This writes the item's animation settings and all edited pack fits
   into `weapons/items.json`, together with procedural swing, support-hand grip, and trail settings.
   Reloading, switching packs, or rebuilding no longer loses saved fits.
   Other items' unsaved drafts remain in memory; leaving the page warns about unsaved edits.
5. **Restore saved fit** discards the current pack's fit edits. **Export JSON** downloads one item's
   current definition for reuse. Saving/exporting refuses invalid fields.

To add another item, expand **Add an item**, choose a self-contained **GLB** with embedded textures
(up to 32 MB; uncompressed or Meshopt, not Draco), and give it a unique ID and name. **Import mesh +
create item** copies the mesh into `weapons/assets/` and adds a persistent catalog entry. Fit it and
choose its motion, then save. There is no hardcoded item list or item-count limit.
Adding a mesh does not import new animation clips: either use the procedural system or choose from
the compatible clips already in the packs.

### Procedural swings and mesh trails

**Custom swing** offers side, overhead/from-behind, and reverse/backhand paths with one or two hands.
Duration defaults to 0.38 seconds before playback-speed scaling. Edit arc amplitude, arm reach, height
offset, wind-up fraction, recovery fraction, and **Core twist / lean** amount.
Side cuts start high on the weapon side and cross diagonally down toward the opposite side;
reverse cuts mirror that direction. Their fixed cutting-plane frame carries grip roll through the
forearm and limits remaining wrist adjustment to 35 degrees. Overhead/mining keeps its separate
orientation solver and 90-degree wrist limit.

The motion now uses explicit **ready -> wind-up -> impact -> follow-through -> recovery** poses, not
a circular orbit around the shoulder. Time-aware Hermite tangents carry momentum through impact and
brake into recovery. Hands follow front-of-body paths with forward/outward elbow poles. Spine/chest
offsets add coil, weight transfer through the upper body, and follow-through over the base animation;
the head counter-rotates to keep more attention on the target. Legs retain their locomotion.
Two-handed items blend into a centered ready stance between swings; overhead attacks lift from that
stance, strike down, follow through, then recover to center. Ready posing is suspended during jumps
and full-body rolls and resumes afterward.

Arms use two-bone IK, bind-based orientation, reachable-distance limits, and style-specific wrist
limits rather than accumulating Euler rotations or inheriting a retargeted attack's twists.
Front clearance is enforced for the wrist path, but these are stylized poses, not collision-aware
combat or a full anatomical rig solver; unusual item fits/proportions may still need pose refinement.

For **two-handed** swings, choose **Edit target > Support-hand grip on item**. Move the orange marker
to the second palm's contact point on the handle and rotate its axes for the desired grip. The off-hand
follows that marker after the weapon arm is posed. Targets beyond arm reach are clamped instead of
stretching the mesh; bring the marker/path closer if the hand cannot reach it.

Under **Mesh trail generator**, choose **Line / ribbon** or **Sphere / swept tube**. Use **Edit target >
Trail generator on item** to position, rotate, and scale the visible generator independently of the
weapon's hand fit. Set line length or sphere radius, lifetime, color, and opacity. Generator dimensions
are in normalized item units, before the item's scale.

During the strike portion of a procedural swing, the line's endpoints sweep a ribbon mesh or the sphere
sweeps a tubular mesh. Vertices are sampled in world space so the history stays behind the moving item.
The trail fades by age; wind-up/recovery do not emit. Pausing freezes the pose and trail together.
Sampling is bounded to 96 cross-sections, and trails are cleared on item/character changes. **Show
trail / support markers** controls inspection helpers independently of the emitted effect.

### Slow-motion inspection and video feedback

**Inspection speed** provides 1x, 0.5x, 0.25x, and 0.1x playback independently of the item's saved speed.
It slows character motion, movement physics, and trails together; orbit/camera interaction remains
responsive. It is an inspection setting, not baked into the item. Use **Pause pose for fitting** to
freeze a frame, or **Reset action** to cancel and return to the ready/locomotion pose.

Click **Record video**, play the action, then **Stop recording** and **Download recording**.
The browser captures only the rendered game canvas at the selected inspection speed, including any
visible trails/markers. It does not record the sidebar, microphone, or audio and never uploads anything.
Downloads are WebM (or MP4 when that is the supported format). Keep clips short and download them before
closing/reloading the page. Attach the video to the conversation for visual pose feedback.
If the browser cannot capture the canvas, recording is disabled with an explicit unsupported message;
runtime recording failures are reported in the status output.

Existing catalog entries without these new fields keep their saved hand fits. On load they receive
procedural melee defaults (overhead for mining, side for swords), while shooting keeps its clip.
Nothing rewrites the catalog until **Save / bake item** is used.

"Bake" means saving reusable item metadata, not destructively transforming the source GLB. The mesh
is normalized to a longest dimension of one unit, then the saved socket-local position, XYZ Euler
rotation (degrees), and scale are applied. An item has a default `fit` and overrides in `fits[packId]`.
Motion, hold pose, speed, trail, and support grip belong to the item; each pack's hand fit is independent.
Equipment and unsaved fits follow character/customization changes.

Saving/importing is available only through this project's **local dev server**. The project-local Vite
plugin writes only this catalog/assets folder, checks revisions before saving, and rejects stale-tab
overwrites. Disk errors are shown, not replaced by browser-only "saved" state. Production builds bundle
the saved catalog/meshes and support previewing, fitting, and JSON export, but cannot write project files.
The factory's shared development server does not load this project's Vite plugin. It also runs in
explicit preview-only mode, with an authoring link in the Weapons tab rather than requesting meshes
from an unavailable API. Use `npm --prefix games\character run dev` and http://127.0.0.1:8010/ for
imports and project saves. The shared server and existing games' configuration remain unchanged.
No other game or library folder is loaded at runtime.
The default socket uses the rig's hand/finger bind transforms: +Y points toward the thumb for tool
handles, +Z follows the pointing fingers for the pistol barrel, and the grip rests against the palm.
Its orientation does not depend on the character's animation or facing direction when equipped.
To reuse the optional equipment runtime, copy `weapons/` alongside the pack and shared runtime/types:

```typescript
import { DEFAULT_CATALOG, fitFor } from './weapons/catalog';
import { WeaponPreview } from './weapons/WeaponPreview';
import { ItemTrail } from './weapons/ItemTrail';

const item = DEFAULT_CATALOG.items.find((entry) => entry.id === 'pickaxe');
if (!item) throw new Error('Missing pickaxe item');
const equipment = new WeaponPreview();
await equipment.equip(character.root, item, fitFor(item, pack.id));
character.setArmed(item.hold === 'aim');
const trail = new ItemTrail(scene);
if (equipment.target) trail.bind(equipment.target, item.trail);
// On use:
if (item.motion === 'procedural') character.playSwing(item.swing, equipment.supportTarget, item.speed);
else character.playAction(item.action, item.speed);
// After character.update(), each frame:
trail.update(deltaSeconds, character.striking);
// On removal, before disposing the character:
character.cancelAction();
trail.dispose();
equipment.dispose();
```

The reusable preview resolves bundled assets without the editor API. `ItemEditor.ts`, `catalog-client.ts`,
and `tools/item-editor.ts` are authoring-only; other games do not need them to equip saved items.

The pickaxe mesh comes from Pizza's copied KayKit tools, sword from KayKit Fantasy Weapons Bits,
and pistol from KayKit Prototype Bits. Sword attack and pistol aim/shoot are retargeted offline from
the local Quaternius UAL1 animation set (license retained in `weapons/source/`).
Pickaxe swing and roll use the copied Dig-compatible clips.

```powershell
# Rebuild action clips from the copied local sources, then both compatible clip bundles:
npm --prefix games\character run assets:weapons
# Only needed when reimporting meshes/original clips from the repository's asset library:
node games\character\tools\import-weapons.mjs
```

The retargeter samples source clips as clamped one-shots, including their actual final pose rather
than accidentally wrapping to frame zero. At runtime, jump/fall poses hold instead of looping;
landing uses the clip duration (movement can interrupt it). Explicit normalized blend weights prevent
interrupted fades from reviving old poses during rapid jump/fall/landing transitions.
Locomotion clips are split into lower/upper masks at each rig's Spine, excluding the hips from the
upper mask. Upper-body base weights complement action weights; attacks fully override the upper
pose instead of averaging it with arm swings, without relying on mixer evaluation order.

## Packs

- **Dig / Bandit style:** the copied Dig characterMedium rig, original rounded-head proportions,
  face textures, body color, hats, and per-hat fitting data.
- **Restaurant style:** eight original outfit/accessory presets, independent hat selection, and skin,
  top, bottom, shoes, and hair colors. Faces/costume pieces retain their baked colors, as in Restaurant.
  Clothing geometry is selected as complete outfits, not arbitrary independently interchangeable garments.
  Three original hats are rebound to the body's bones; they are not floating static props.
- **Studio Humanoid:** an original toy-like skinned humanoid with broad shoulders, a sturdy torso,
  rounded-square head, substantial straight-cut trousers, relaxed cartoon hands, and defined shoes/soles.
  Shaped surface loops and blended joint weights replace the earlier capsule/blob body.
  Independent skin/shirt/pants/shoes colors, separate eyes/brows and mouth presets, and fitted hats.
  Boy (approved original proportions) and Girl (subtly narrower shoulders/waist, softer hips) body types;
  all hair, faces, clothes colors and accessories work with either body.
  This is the default selection. It uses a widened version of the Restaurant-compatible skeleton and the same offline-retargeted clips,
  but contains no Restaurant character geometry at runtime and does not import either other pack.
- All three expose idle/walk/run/jump/fall/land, roll, mine, slash, shoot, and aim clips through the same contract. Restaurant's
  jump/fall/land clips are generated with the copied retargeter, not substituted with idle animations.
- Appearance changes are session-local and stay selected while switching between packs.

`packs/types.ts` defines the package contract; `packs/runtime.ts` owns animation playback and disposal.
Each style's `index.ts` declares its customization fields and loads only its own assets.
`game/FreeController.ts` and `game/RearCamera.ts` know nothing about a particular style or skeleton.

### Bring one pack into another project

Copy the chosen style folder plus `packs/types.ts`, `packs/runtime.ts`, `packs/ProceduralSwing.ts`,
and `packs/swing-config.ts`. With THREE and Vite:

```typescript
import pack from './packs/dig';

const look = Object.fromEntries(pack.fields.map((field) => [field.id, field.default]));
const character = await pack.create(look);
scene.add(character.root);

// Host controls position/heading; the package only controls appearance/animation.
character.update(deltaSeconds, inputMagnitude, grounded, verticalVelocity);
// On removal:
character.dispose();
```

The `?url` imports keep asset paths relative to their package and include them in the build. There are no
references to another game's public folder, registry, wardrobe state, or asset pipeline. The Restaurant
pack's `source/` is only needed for rebuilding outfits/animations (except the three runtime hat GLBs);
its generated `assets/` is included so regeneration is not required to run it.

## Sources and retargeting

All assets were copied from this repository; no external assets were downloaded.
Dig rig/clips/faces/hats/fits came from Dig. Restaurant's outfit assembly, color-part masks, skeleton
mapping, T-pose normalization, and clip sampling came from Restaurant's `build-people.mjs`.
Restaurant's source pieces/embedded textures came from the existing `library3d/files/characters-Fun` kit.
Keep the original asset licenses/usage rights when distributing packs.

### Studio Humanoid body

The new body geometry is generated locally by `tools/build-block.mjs`; it is not a Roblox mesh
or a copy of Roblox assets. Its familiar stylized proportions use the existing humanoid skeleton
and animation bindings. The surface is constructed from explicit rounded-square cross-section loops,
with shared topology and blended weights across elbows/knees rather than separate rigid limb boxes.
Shoulders and hip spacing are widened and inverse bind matrices are regenerated to fit the body.
The source rig in `packs/block/source/rig.glb` is build-time only; its original meshes are discarded.
The runtime model is `packs/block/assets/block-humanoid.glb`.

```powershell
npm --prefix games\character run assets:block
npm --prefix games\character run assets:accessories
npm --prefix games\character run assets:hair
```

The body has clean sleeve/cuff and trouser boundaries, a collar, and simplified hands with a separate
thumb and one joined four-finger shape. Hand orientation comes from the rig's thumb/middle-finger bones
to preserve handedness and wrist roll; the geometry follows the hand bone, not individual finger animation.
The forearm, wrist and palm share one surface, with a gradual thickness transition, a consistent
palm-oriented ring frame, and blended forearm/hand weights rather than a separate capped hand seam.
Shoe uppers have defined rear heels and separate soles; their horizontal section loops preserve the heel volume.
Clothing/body surfaces are separate where garments naturally
meet; each forearm/elbow and each trouser leg/knee has continuous surface loops.
The face uses independent left/right eye decals (with brows) and a mouth decal, generated from original
vector artwork. Choose eye/mouth expressions separately and adjust eye spacing/height/size and mouth
height/width. Each patch conforms to the head's actual loft profile, avoiding full-face-image stretching.
These are selectable expressions, not facial blendshapes or automatic emotional reactions.
Dig and Restaurant keep their original face systems unchanged.
Clothing in this version is body-region color customization; additional interchangeable garments are future additions.

Hair uses the supplied Unity modular set: **10 front sections and 15 back sections**, independently
selectable with a shared **Hair color** control. Both selectors default to no section; choose a front
and back to make a complete hairstyle, or use either independently. They work with both body types.
The rejected procedural hairstyles are not used.

`npm --prefix games\character run assets:hair` converts every FBX under `hairs/` into a standalone GLB
under `packs/block/assets/hair/` and generates its front/back catalog. The original source stays intact.
The converter bakes the source mesh transforms into a shared centimeter-to-head fitting frame and removes
the unused Unity skeletons. All sections retain their common alignment rather than being scaled by their
individual bounds (which would incorrectly shrink long ponytails). The rounded-box fit uses the same
head profile as the face decals, with scalp clearance. The central fringe is compressed upward into the
forehead to leave room for the eyes/brows, while side locks and long backs keep their length. Existing
eye position/size controls are unchanged; extreme custom settings or bulky hat combinations may still intersect.

Unity `.mat` texture references are resolved through their `.meta` GUIDs. The custom shader's RGB
color-mask atlas is converted to neutral strand shading, UV V coordinates are corrected for glTF, and
the available normal maps are embedded. Runtime tinting therefore changes the hair color without losing
strand detail or requiring Unity shaders/external textures. The Buzzed material references a normal map
that is missing from the supplied source; it exports with its shading texture and geometric normals,
and the converter reports that omission explicitly. Hair is rigidly attached to the animated head:
long hair follows the head but does not have secondary-motion physics.

Two glasses styles are adapted from the local character kit.
Round/digital watches are generated locally because the quick library search found no watch model.
Accessory color controls glasses frames and watch straps; Hair color tints the whole imported hair section.
Hair and glasses attach to animated head sockets; watches attach to the forearm in its bind-space frame.
The closed watch strap follows the wrist's rounded-square section with clearance, and the dial faces the
back of the hand, not the thumb side. All are optional for both body types.
Hair and hats can be combined; bulky combinations may intersect, so use No hair for close-fitting hats.
The copied source accessories live under `packs/block/source/accessories/`; the build script strips their
unused skeletons and writes standalone GLBs under `assets/accessories/`. The glasses are used at runtime;
the earlier library hair exports remain available as source/reference but are not used by the Unity hair selectors.
The generated girl body is `assets/studio-girl.glb`; body generation rebuilds both variants without
changing the approved boy mesh proportions.

Named sockets are included in the exported rig: `FaceSocket`, `HatSocket`, `HairSocket`,
`BackSocket`, `ChestSocket`, `LeftHandSocket`, and `RightHandSocket`.
Find them beneath `character.root` with `getObjectByName()` and parent future accessories to them.
They follow the animated skeleton. Hat fits are copied from Dig and scaled for the new head;
individual hats may need art-direction adjustments for this different silhouette.
The internal pack ID/folder remains `block` for compatibility; the displayed name is Studio Humanoid.
The pack carries its own copied face/hat assets and compatible animation bundle, so copying this pack
plus the common runtime/types is sufficient to use it elsewhere.

Rebuild Restaurant from the copied local sources:

```powershell
npm --prefix games\character run assets:restaurant
# Animation-only rebuild:
node games\character\tools\build-restaurant.mjs --clips
```

This writes `packs/restaurant/assets/` and synchronizes Studio's `packs/block/assets/animations.glb`.
The build-time retargeter reads the copied source animation
rig/clips in the Dig pack; Restaurant's runtime does not depend on Dig.
The retargeter contains an explicit mapping for these two rigs, not a universal humanoid auto-mapper.
For another humanoid: supply its mesh/bind pose, define and validate the bone mapping/rest-pose alignment,
scale hip translation, generate compatible clips offline, and implement the same package contract.
Verify joints, foot sliding, clothing deformation, and jump/landing visually before declaring it compatible.

`npm test` covers camera-relative movement, analog scaling, jumping/landing, the ground boundary/reset,
rear-camera framing, and binding all eleven required animations to all eight Restaurant outfits.
