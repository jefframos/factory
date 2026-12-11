# Character Library

A standalone character-pack playground. Existing games are not imported, modified, or needed at runtime.
This is a reusable THREE/PIXI starter and development playground: character packs, controls, cameras,
customization, economy, progression UI, rewards, audio and platform lifecycle hooks can be adopted independently.
The gym is an example, not a shipping game's progression or authoritative economy.

## What this package is

The goal is to start a new game with a complete, consistent character/gameplay foundation instead of
copying a controller from one game, a wardrobe from another and rebuilding their integration each time.
Choose a character style, keep its animations and supported customization, choose a camera, then connect
your own world, goals and rewards. More humanoid styles can be added behind the same runtime contract.

There are three different reuse levels:

1. **Character pack only:** a mesh/style, compatible animation set, appearance fields and shared animation
   runtime. Your game owns input, movement, camera and UI.
2. **Selected systems:** add the free controller, camera, equipment, wardrobe, economy or reward UI as
   needed. Each host supplies the game-specific callbacks and data.
3. **Complete starter:** keep the THREE world, PIXI HUD, settings, shops, platform/audio integration and
   playable gym/boulder examples, then replace the demo content with your game.

This is a source package inside the factory repository, not a published npm package or a one-click game
generator. Character packs do not require the original Dig, Restaurant or Bandit game at runtime.
The complete starter **does** use shared factory `core/` services. Asset-generation tools may additionally
read copied source files or the repository's asset library. Runtime portability and build-time tooling
dependencies are intentionally different; see [Reusing the package](#reusing-the-package-in-a-new-game).

## Contents

- [Feature overview](#feature-overview)
- [Run and controls](#run)
  - [Shared HUD](#shared-gameplay-hud), [input/settings/audio](#input-modes-and-controls-guide)
  - [Progression bars](#bottom-progression-bars), [platforms and ads](#platform-lifecycle-and-advertising)
  - [Cameras](#camera-modes), [gym interactions](#gym-scene), [movement settings](#platform-movement-settings)
  - [Walkable meshes](#walkable-paths-slopes-and-imported-meshes), [boulder challenge](#boulder-run-spawner-ragdoll-trophy-and-return-portal)
- [Architecture and project map](#architecture-and-project-map)
- [Command reference](#command-reference)
- [Wardrobe and cosmetics](#portable-pixi-customization)
  - [Integration](#integrating-in-another-game), [focus shops](#focus-shops)
  - [Economy](#shared-economy-and-reward-shop), [wheel/chests/feedback](#lucky-wheel-chest-opening-and-reward-feedback)
  - [Reskinning and lazy assets](#reskinning-and-lazy-assets)
- [Weapons and authoring](#weapons-and-action-previews)
  - [Fit/save items](#fit-and-bake-an-item), [swings/trails](#procedural-swings-and-mesh-trails)
  - [Slow motion and recording](#slow-motion-inspection-and-video-feedback)
- [Character packs](#packs), [minimal pack integration](#bring-one-pack-into-another-project)
- [Sources and retargeting](#sources-and-retargeting), [Studio body/hair/accessories](#studio-humanoid-body)
- [Reusing the package in a new game](#reusing-the-package-in-a-new-game)
- [Adding characters and game content](#adding-characters-and-game-content)
- [Save data and ownership](#save-data-and-ownership)
- [Validation and production checklist](#validation-and-production-checklist)
- [Troubleshooting](#troubleshooting)
- [Current limits](#current-limits)

## Feature overview

| Area | Included |
| --- | --- |
| Character styles | Dig/Bandit, Restaurant and original Studio Humanoid; pack-independent gameplay contract |
| Animation | Idle, walk, run, jump, fall, land, roll, mine, slash, shoot and aim; layered upper-body actions |
| Appearance | Pack-supported body/skin, faces, hats, clothing, shoes, hair, head/hand accessories and auras |
| Studio customization | Boy/girl bodies, complete hairstyles, hair dyes/gradients, expression decals, clothing patterns and sneaker designs |
| Movement | Camera-relative analog movement, walk/run, jump buffer/coyote time, steps, ledges, shimmy, ladders and moving box supports |
| World collision | Box world/props plus static triangle-mesh walking, slopes, wall/ceiling contacts and camera obstruction |
| Cameras | Third person, rear follow, top down, isometric, side and inspection orbit; optional desktop pointer lock |
| Interaction/combat examples | Carry/throw eggs and weapons, push crates, two-hand restrictions, melee/hitscan targets and a reacting practice NPC |
| Equipment tools | Local GLB import, per-pack hand fitting, support-hand grips, procedural swings, trails, saved catalog and JSON export |
| Development tools | Debug panels, hair lab, paused-pose fitting, slow motion and local canvas video capture |
| Shared UI | Responsive PIXI HUD, top wallet, icon toolbar, contextual touch actions, settings, controls guide and consistent popup art |
| Wardrobe | Live 3D try-on, ownership, buy/reward/equip, saved outfits, compact category shops and world-area triggers |
| Economy | Configurable currencies/items/offers, exchanges, single/multi-ad unlocks, timed chests and idempotent gameplay grants |
| Reward presentation | Timed lucky wheel, basic/premium chests, tap-to-open, pop/burst/fly feedback and optional confetti |
| Progression UI | Reusable green main and blue secondary bars with host-controlled values, labels and visibility |
| Platform integration | Core platform selection, loading milestones, gameplay start/stop, commercials, rewarded ads, storage, pause/mute and native Back |
| Audio | Core-backed music/SFX, separate saved preferences and composed platform/ad/visibility blockers |
| Playable challenge | Curved ramp, lane-based rolling boulders, articulated hit ragdoll, timed respawn, saved summit trophy and return portal |
| Asset workflow | Local bundled assets, on-demand wardrobe previews, image/audio generation and offline animation retargeting |

## Run

Use Node.js/npm with the repository's dependencies installed. This package resolves shared tooling and
runtime dependencies from the factory; its local manifest mainly defines package-scoped scripts.
Use the versions in the repository manifest/lockfile rather than installing arbitrary latest versions.
Asset regeneration is not required for normal startup when the generated assets are present.

From the repository root, using the existing installed dependencies:

```powershell
npm --prefix games\character run dev
npm --prefix games\character run build
npm --prefix games\character test
```

Open http://127.0.0.1:8010. These commands do not change `.env`, the active game, the cached-build registry,
or other games' public assets. Production output is local to this project's ignored `dist/` folder.
The dedicated [Vite config](./vite.config.ts) uses this folder as its root, `base: './'`, no public
directory, and a strict port of 8010. The root factory `npm run dev` is a different entry point.
For character/equipment authoring, use this package's server, not another game's server.

**First tour:** climb the starting boulder ramp, dodge rocks, collect a trophy at the summit and take the
blue portal back. Explore the gym behind the ramp for tools, carrying, stairs, ledges, ladders, targets
and moving platforms. Use the shirt for customization, wallet `+` buttons for the reward shop, the wheel
shortcut for prizes and the gear for settings. Add `?debug=1` to inspect packs, equipment and camera settings.

On PC, move with WASD/arrows, hold either Shift to run, and jump with Space.
On mobile, use the left analog stick, toggle RUN to run/walk, and tap JUMP.
Walking is 2.25 units/s and running is 4.5 units/s at full input; analog magnitude remains proportional.
Jump height is unchanged, and running does not accelerate ladder climbing or ledge shimmying.
Gameplay controls, prompts and Customize use the PIXI overlay. Open with `?debug=1` or `?dev=1`
to enable the shared **Debug** overlay used by Wall and Race for character, hair lab, equipment authoring,
camera and wardrobe theme settings. Its launcher and backtick key toggle the panels. The playground
imports `core/debug/DebugOverlay`; this development UI is not a dependency of the portable character
packs or customization library. Existing editor form
controls are kept hidden as the authoring model, not displayed over the game.

### Shared gameplay HUD

The PIXI HUD uses the library's rounded nine-slice menu buttons, subdued circular touch-action buttons,
action pictograms and joystick sprites, with Wall's Baloo 2 ExtraBold font and rounded dark text outlines. Buttons have press/hover
feedback; the contextual action changes its icon as well as its label for attack, mining and firing.
The HUD uses a centered **720 x 1080 design size**, matching `core/Game.ts`: its root scales by
`min(screenWidth / 720, screenHeight / 1080)` without a 1x cap. Sizes and margins are authored in design
units; controls anchor to the viewport edges converted into those units, keeping the analog and action
cluster clear of the prompts. The top toolbar has independent responsive scaling, so the wallet stays
pinned to the top edge instead of following the centered gameplay design area. Its square shirt button
opens Customize; the gear opens Settings. On narrow screens the two buttons sit below the currency row,
beside the chest shortcut; on wide screens they occupy the top corners. The wardrobe stays mounted
directly on the PIXI stage and keeps its existing responsive portrait/landscape layout.

`game/PlayHud.ts` takes callbacks, local textures and an optional `HudTheme` (button colors);
`DEFAULT_HUD_THEME` supplies the shared palette. It does not import a game, platform or debug manager.
It reuses `customization/parts.ts` for the same nine-slices and typography as the wardrobe.
Call `loadControlsAtlas()` from `customization/assets.ts` before constructing it. The startup bundle is
`controls.webp.json` / `controls.webp`, sourced from `raw-assets/images/controls{tps}`.
Copy those assets and the shared font along with the HUD when reusing it.

### Input modes and controls guide

The primary pointer initially selects **one** control scheme (`game/Controls.ts`), not the window width.
Resizing a desktop window does not turn it into mobile controls:

- **PC**: keyboard/mouse gameplay and a shortcut badge on the shirt button.
  The analog, touch-action buttons and RUN toggle are hidden. Both Shift keys run only while held.
- **Mobile / coarse pointer**: touch controls, a persistent RUN / RUN ON toggle, and touch-only prompts/help.
  Gameplay keyboard shortcuts are ignored; there are no keyboard badges or mouse-lock buttons.
- **Settings** follows Wall's compact blue panel/gear pattern, with a red close button, camera selection,
  a camera-dependent mouse-lock switch, and a Help icon/Controls row revealing the active scheme's guide.
  Instructions no longer cover the game continuously. **H** on PC opens Settings directly to the guide;
  H/Escape or the close button dismisses it. Opening Settings releases capture, clears analog movement,
  blocks gameplay and world camera dragging, and hides gameplay controls until dismissed.
  Input-mode changes clear held movement and running state. `HudActions.settingsToggled` lets importing
  games wire that modal state to their own input/pause handling; `hud.controlsOpen` reports it.

Settings also has **Mobile Mode**, **Music**, and **Sounds** toggles. Mobile Mode overrides device
detection for this session and switches actual movement/tool input, touch controls, help and mouse-lock
eligibility together; it is not just a visual preview. `setTouchControls(undefined)` restores detection.
Music and SFX preferences persist through core `SaveStorage` using the active platform's storage.
`core/audio/AudioChannels` keeps those preferences separate and composes ad/platform/visibility blockers;
it never overrides the platform's global mute. Music starts on first interaction.
`npm --prefix games\character run audio` regenerates the local audio bundle.

### Bottom progression bars

`game/ProgressionBars.ts` provides a wide **green main meter** and a smaller **blue secondary meter**,
using library slider artwork and the same outlined white font as the other screens. Both anchor to the
bottom independently of the gameplay design area. Touch controls and prompts reserve space above them.
The blue meter has at least 24 physical pixels of bottom padding at every supported layout.
They hide with gameplay UI during modals. The playground hooks these to the boulder course's summit
progress and next-spawn timer; games own progression rules, level changes and persistence.

```typescript
hud.progression.set('main', { value: player.xp, max: nextLevelXp, label: `LEVEL ${player.level}` });
hud.progression.set('secondary', { value: quests.complete, max: quests.total, label: 'QUESTS' });
hud.progression.set('secondary', { value: 0, max: 100, label: 'BONUS', visible: false });
// false sets the initial fill immediately; subsequent updates ease toward the new value.
hud.progression.set('main', { value: save.xp, max: save.goal, label: 'PROGRESS' }, false);
const current = hud.progression.get('main'); // Independent snapshot.
```

For another HUD, construct `ProgressionBars(parts)`, add it to the PIXI stage, call
`layout(screenWidth, screenHeight)` and `update(deltaSeconds)` each frame, then destroy with children.
Negative/nonfinite values and nonpositive maxima throw; overflow values remain in the label while the
fill saturates at 100%. Reduced motion uses immediate fills. No timers, XP awards or save keys are imposed.

### Platform lifecycle and advertising

The starter initializes core `PlatformFactory` / `PlatformHandler`, selected by `VITE_PLATFORM`
(default `local` / `MockPlatform`). Configure the importing game's IDs, ad policy and optional native
AdMob/IAP settings in `platforms.config.json`; no other game's production IDs are reused.
Loading calls `startLoad`, `firstFrameReady` and `loadFinished`. `core/platforms/GameplaySession`
balances gameplay start/stop after loading and the first interaction, stops telemetry on popup open,
and requests a commercial on final popup close before resuming. Mouse capture can suppress that
close commercial to preserve browser user activation. The active platform decides ad frequency.

Rewarded offers and extra wheel spins call the real platform wrapper, and grant only on strict successful
completion, never on a cancelled/unavailable/failed video. MockPlatform's local placeholder is only a
test implementation. Platform pause/resume, platform mute and page visibility block input/audio as
appropriate; the YouTube platform's visibility opt-out is respected. Native Back opens a pending chest
or dismisses the top shop/settings screen. Nonmodal focus shops may still allow movement by game policy.
Wardrobe and economy saves use asynchronous platform storage. No real-money billing UI is provided.
Live SDK credentials, ad availability and portal certification still require testing on the target host.

| Action | PC | Mobile |
| --- | --- | --- |
| Move | WASD / arrows | Analog stick |
| Run | Hold either Shift; release to walk | Tap RUN; tap again to walk |
| Jump / climb a hanging ledge | Space | JUMP |
| Grab / release / mount a ladder | F | GRAB / LET GO |
| Use equipped tool | E; left click while mouse is captured | ATTACK / MINE / FIRE |
| Throw | Q | THROW |
| Roll (supported packs) | R | ROLL |
| Cycle camera | C / Settings > Camera | Settings > Camera |
| Wardrobe | B / shirt icon | Shirt icon |
| Controls guide | H / Settings > Controls | Settings > Controls |
| Capture / release mouse (third-person only) | L / Settings > Mouse Lock; L or Esc releases | Not used |

Mouse capture is **opt-in**, not required: third-person also supports dragging the world to look.
While captured, moving the mouse looks without holding a button, and clicks cannot accidentally press
the HUD beneath the hidden cursor. Esc/L, switching away from third-person, opening Settings/wardrobe,
losing window focus, and disposing the camera release it. Browser denial is reported in the HUD status.
Fixed/rear cameras follow automatically and do not capture the cursor; orbit uses drag/pinch controls.

### Camera modes

Pick a mode from Debug's **Camera mode**, press **C** on PC or use **Settings > Camera** to cycle:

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
- On mobile, when a weapon is equipped, the PIXI action button becomes **ATTACK**, **MINE** or **FIRE** to match
  the equipped action. A contextual **THROW** button appears while carrying an item.
- **Hit targets**: the two colored blocks flash on impact. The nearby Studio practice NPC reacts to
  swings and shots. Aim by facing the target; melee checks a short forward arc at impact time, while
  the pistol uses a longer forward hitscan. Solid gym colliders block hits; there is no damage/health
  or projectile simulation yet. `game/Hittable.ts` exposes the reusable volume and impact callback.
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
- **Moving platform**: the blue platform on the right carries a standing player horizontally and vertically.

**Traps** (the level's `traps` list, placed in the level editor; game/GymTraps.ts builds them, level/TrapShapes.ts
has their posts so the editor draws the same): the axe, stomper and arrows lane, the spinner and the trampolines. The
boulder course's shape is level/CourseShape.ts (the editor shows it, read-only).

**The showcase** (the gym's south half, past the SHOWCASE sign; `game/GymShowcase.ts`, every piece placed by the
level's markers and pools, so it's all movable in the level editor). Yellow arrows on the ground (`game/GuideTrail.ts`)
lead to the nearest station not tried yet:

- **Wing stand** (`wings` marker): each step on the pad puts on the next pair (`game/Wings.ts`, `game/WingConfig.ts`):
  Angel 2 jumps, Fairy 3, Fire 4, Gold 5, then off. The pair flutters on the back and beats on each air jump.
  A row of perches (no grabbable edges): 1.8 m needs the double jump; the three **WINGS ONLY** ones (3.2, 4.8 and
  6.6 m) need Fairy, Fire and Gold. Wings' air jumps are stronger than the bare double jump (1 to 1.15 of a jump's speed).
  `wingJumps(controller, design, baseJumps)` sets the controller's `maxJumps` and `airJumpScale`.
- **Shallow water** (a `water` pool): wading is slower (`controller.speedModifiers.set('water', 0.78)`).
- **Floor is lava** (a `lava` pool, blocks standing in it are stepping stones): touching it puts you back on the last
  safe ground (`game/SafeSpot.ts`). Both pools use `game/SurfacePool.ts`, the Lava game's molten shader, and blue for water.
- **Treadmill** (`treadmill` marker, `game/Treadmill.ts`): stand still on the belt and it runs you in place, counting
  reps; push the stick or jump to step off.
- **Fly pad** (`fly-pad` marker): seven seconds of flight (`controller.fly`). Hold JUMP to climb, let go to glide down
  onto the two sky islands.
- **Pickups** (`pickup` markers): the **treasure room** (south-east, where you start) has every model in the economy pack
  in labelled rows: coins and cash, gems, keys and locks, chests, trophies and medals, clovers, a star and energy, with
  cash stacks and gold piles as scenery. Special ones (a `glow` in economy/EconomyModelList: gems, the gem chest, the
  star, the gold clover) get a halo and sparkles (economy/PickupSparkle.ts, reusable on anything).
  More on the perches and sky islands, in the water and along a coin trail between the pools. Collected on touch
  (the status line names it and counts), back after 12 s; `prop` models are scenery and stay.
- **Carrying the giant egg** slows you through the same speed modifiers (`'carry'`) and turns ledge grabbing off.

Each effect has a switch in the debug overlay's Effects panel (`?debug=1`): guide arrows, wing flutter and flap,
flowing pools, the belt, the pads' beams. `controller.speedModifiers` is a named set multiplied into the run speed,
so water, carrying and a game's own boosts never overwrite each other.

Carry and climb poses are an IK layer (`packs/HoldLayer.ts`) applied after animations and swings, so they work
on every pack. Climbing poses (`ledge`, `ladder`) also place the feet with leg IK and hold a still body pose
instead of jump/fall. `game/LimbStepper.ts` moves hands and feet one at a time (hand over hand on ledges,
rung to rung on ladders). `CharacterInstance` exposes `metrics`, `setHold(pose)` and `holdPoint(target)`.
`FreeController.step(delta, input, heading, colliders)` now takes world colliders (defaults to none) and has
`ground`, `air`, `hang`, `ladder` and `climb` modes (`mountLadder(ladder)`, `drop()`); call `configure(character.metrics)` when swapping packs.

### Platform movement settings

`new FreeController(settings?, abilities?)` accepts per-game overrides. Defaults include 0.12 s coyote
time and a 0.14 s jump buffer. Airborne input is buffered, not a double jump; it is consumed on landing
or during the coyote window. `settings` contains speed, gravity, jump speed, collision radius, step height,
shimmy speed and ladder/climb timing. `abilities` exposes `jump`, `ledges`, `ladders` and `roll`.
The controller enforces movement abilities; hosts must gate their roll action with `abilities.roll`
(the playground's equipment editor does).

There is **no implicit floor or world boundary**. Supply floor/platform colliders in `step`; the gym
explicitly supplies its own floor and walls, with an opening into the boulder course. Empty space is a real fall. `PhysicsWorld` also uses
explicit floor/wall colliders, not a hidden ground plane.

`supportCollider` identifies the supporting box. Keep the same collider object while moving a platform
and update its `min`/`max` before the player's next step. The controller applies its translation to the
standing player. Rotating support platforms are not implemented. Static slopes and arbitrary triangle
meshes use the optional `MeshCollision` layer below; box props retain their existing box-only physics.

### Play options: auto run, auto climb, auto snap, forgiving jumps, corner camera

`game/PlayOptions.ts` holds what lava tuned, as options any game switches on. The package defaults (`PLAY_OPTIONS`) are all off; `PLATFORMER_OPTIONS`, `PLATFORMER_CAMERA` and `PLATFORMER_HUD` are lava's values. The demo uses them through `game/DemoConfig.ts`, with everything on except auto run and auto climb.

```ts
const options: PlayOptions = { ...PLATFORMER_OPTIONS, autoRun: true, autoClimb: true };
applyPlayOptions(controller, options);              // again after changing them
applyCameraSetup(PLATFORMER_CAMERA, cameraRig, camera);
hud.landscape = { ...PLATFORMER_HUD };
// each frame / fixed step:
direction.multiplyScalar(moveScale(options, input.running));
controller.step(...); afterStep(controller, options);
corner.enter(areaKey, areaYaw, options);            // e.g. levelScene.pieceAt(x, y, z): its id, frame.turns * PI / 2
corner.update(cameraRig, delta, options); cameraRig.update(...); corner.settle(cameraRig);
```

| Option | What it does |
|---|---|
| `autoRun` | Always full speed; no walking. |
| `autoClimb` | Grabbing an edge climbs up at once, or lets go if there's no room on top. No grab button needed. |
| `autoSnap` (`snapReach`, `snapSpeed`, `snapAngle`, `snapInset`) | Landing assist: in the air, a jump homes in onto the platform ahead. `controller.landTargets` limits which tops count. |
| `coyoteTime`, `jumpBuffer`, `jumpCut` | Forgiving jumps: a late jump off an edge, an early press before landing, a short hop when jump is let go (1 = off). |
| `cornerCamera`, `cornerRate` | Entering a new area, the camera eases round to look down it, until the player turns it. |

`addPlayDebug(...)` adds the debug overlay's Camera, Gameplay and HUD (landscape) panels, editing those objects in place (`?debug`). Each panel's COPY button gives the values to paste back into the config.

### Walkable paths, slopes and imported meshes

`game/PathSurface.ts` builds an upward-facing ribbon from a THREE 3D curve, using the same sampled-path
approach as Race without importing that game. The width is in world units. Curves may bend and climb,
but cannot have vertical tangents or loop upside down. `MeshCollision` also accepts regular indexed or
non-indexed meshes and groups, including imported level geometry:

```typescript
const surfaces = new MeshCollision(48); // Maximum walkable slope, in degrees.
const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 3, 10),
    new THREE.Vector3(3, 8, 24),
]);
const ramp = new THREE.Mesh(pathSurface(curve, { width: 9, segments: 100 }), rampMaterial);
scene.add(ramp);
surfaces.add(ramp); // Snapshots triangles with the full world transform.
surfaces.add(importedStaticLevel);
controller.surfaces = surfaces;
cameraRig.surfaces = surfaces; // Camera avoids the same geometry.
// Keep passing boxes to step() for existing walls, stairs and moving box platforms.
controller.step(fixedDelta, movement, cameraHeading, physics.colliders());
surfaces.rebuild(); // Required after editing vertices or transforming a registered mesh.
surfaces.remove(importedStaticLevel);
```

Walkable faces supply their actual interpolated triangle height, not the top of the mesh's bounding
box. Grounded movement adheres to uphill/downhill surfaces; jumps land back on them. Capsule contacts
keep steep faces, walls and ceilings solid; internal tessellation edges are not treated as walls.
Walkable faces must have upward-facing triangle winding. Collision geometry is static: use simple
dedicated level collision meshes rather than skinned avatars or high-poly decoration. There are no
mesh-edge ledge grabs, rotating supports, dynamic mesh rigid bodies or banked/looping race-track gravity.
`controller.teleport(position, heading)` clears jump/traversal/platform state and render interpolation.

### Boulder run: spawner, ragdoll, trophy and return portal

The starter now spawns at the ramp entrance beside the gym. Walk/run up the curved brown ramp, time
your movement between rocks, reach the safe summit deck and step onto the golden trophy pad.
The blue portal beside it sends you back to the beginning. Existing gym props and shops remain
available behind the starting area.

- `game/BoulderSpawner.ts` is an independent, configurable rolling-path spawner. Supply a downhill
  curve, lateral lanes, interval, radius, initial/maximum speed and maximum active rocks. The sample
  emits one rock every 2.4 seconds in alternating lanes. Rocks accelerate downhill using solid-sphere
  rolling acceleration, rotate, perform swept sphere/capsule hit checks and despawn at the path end.
  `step` uses the fixed simulation delta; pause by not stepping. `clear()` restarts the wave clock.
- A hit interrupts held objects/actions, disables movement and runs `game/Ragdoll.ts` for 2.2 seconds.
  This is an articulated, gravity-driven constrained-particle ragdoll on the current humanoid rig,
  not just a death animation or whole-character spin. It collides with floor/ramp heights and restores
  bone transforms before respawning. It is an arcade effect, not a general-purpose rigid-body solver.
- Respawn restores the ramp start and camera, clears traversal/jump interpolation, and gives 1.5 seconds
  of hit immunity. Falling off the course also respawns. Platform pauses and modal popups suspend
  the course/spawner/ragdoll simulation consistently.
- The summit gives one **Trophy per successful ascent**, atomically saved as an inventory item through
  the existing economy. Staying on the pad cannot farm repeated grants. Failed saves show an error;
  step off/on to retry. Teleporting back or respawning starts a new ascent. Trophy feedback uses the
  shared pop/fly/confetti pipeline and the trophy HUD counter. Existing saves gain the new item without
  resetting currencies or clothes.
- `game/BoulderCourse.ts` composes the example. Its host supplies the scene, box world, controller,
  active character, asynchronous trophy grant/count, notifications and interruption/respawn callbacks.
  `BOULDER_COURSE` holds spawn/goal/portal positions and hit timings. `view`, `path`, `surfaces` and
  `spawner` expose the authored example for adaptation. Dispose the course with the host scene.

The green bottom bar now shows **SUMMIT** progress; the smaller blue bar shows **NEXT BOULDER**.
Other games can replace those hooks without changing the reusable bars.

For fixed-step hosts, call `controller.sampleRenderPose(accumulator / fixedDelta, renderPosition)` after
the physics loop. It writes the interpolated position and returns the interpolated heading (shortest turn).
Use that same pose for the character, following camera and movement effects; keep collision queries on
`controller.position`. The gym does this to avoid display-rate-dependent movement jitter. While paused,
display the current controller pose directly instead of sampling a changing accumulator.

## Architecture and project map

The starter entry point is [index.ts](./index.ts); HTML/CSS provide the canvas mounts and hidden editor
controls. THREE renders the world/character into the lower canvas. A separate transparent PIXI renderer
above it draws gameplay UI and popups. The wardrobe's avatar is an offscreen THREE preview shown as a
PIXI texture; it does not replace the live world renderer.

| Location | Responsibility |
| --- | --- |
| [packs/](./packs/) | Pack contract, common animation/IK/swing runtime and independent style folders |
| [packs/types.ts](./packs/types.ts) | `CharacterPack`, `CharacterInstance`, metrics, actions, look and hold-pose types |
| [game/](./game/) | Controller, cameras, input, HUD/settings, audio adapter, collision and example world/challenge |
| [customization/](./customization/) | Wardrobe state/catalog, popup, preview, aura, focus sensor, common UI parts and generated UI assets |
| [economy/](./economy/) | Economy state/config, demo catalog, wallet/shop, lucky wheel, chest reveal and reward feedback |
| [weapons/](./weapons/) | Saved item catalog, copied assets/sources, equipment runtime, trails and authoring UI |
| [tools/](./tools/) | Asset builders, retargeters, thumbnail generation and local item-editor Vite endpoints |
| [raw-assets/](./raw-assets/) | Source artwork/audio used by the package builders |
| [hairs/](./hairs/) | Supplied modular hair source files used for offline conversion |
| [tests/](./tests/) | Controller, economy, platform and mesh/boulder challenge tests |
| [platforms.config.json](./platforms.config.json) | Per-platform identifiers and advertising configuration |
| [vite.config.ts](./vite.config.ts), [tsconfig.json](./tsconfig.json) | Dedicated development/build configuration |

### Ownership and frame flow

- **Pack:** constructs an avatar, validates appearance and owns animation/rig resources. It does not move
  the player through the world or decide how money/ads work.
- **Controller:** owns simulation position, heading, velocity and traversal state. Configure its metrics
  from the active character. Mesh and box collision inputs come from the host.
- **Camera:** follows the rendered player pose and supplies a movement-relative heading. It does not
  change the selected character pack.
- **Host game:** connects input, controller, world simulation, equipment, camera, UI, platform and saves.
  The gym/course and demo economy are example host content, not mandatory pack dependencies.

The starter simulates movement/world/challenge at **1/120 second** fixed steps. Input is read per frame;
the accumulator runs the required fixed steps, then the controller interpolates its render pose.
The character root receives that pose; animation and procedural carry/action layers pose the rig.
During knockout, the ragdoll replaces normal animation until respawn. Equipment, camera, aura, HUD and
popups update around that state, then both renderers draw.

Modal windows, page/platform pause and ads share explicit blockers. Nonmodal focus shops intentionally
leave gameplay running. Do not equate "a popup exists" with "pause everything"; use its modal/blocking
state. On teardown, unsubscribe host listeners and reward events, dispose popups/effects/equipment and
course resources, then dispose the character, renderers and audio. Keep the starter's cleanup when
adapting it; rebuilding avatars without disposing the previous one leaks GPU resources.

## Command reference

All commands below are run from the repository root. See [package.json](./package.json) for the actual scripts.

| Command | Purpose |
| --- | --- |
| `npm --prefix games\character run dev` | Dedicated playground and local item import/save API on port 8010 |
| `npm --prefix games\character run build` | Typecheck, then bundle production output into the local `dist` directory |
| `npm --prefix games\character run typecheck` | TypeScript checks without generating a build |
| `npm --prefix games\character test` | Run all four package test suites |
| `npm --prefix games\character run test:controller` | Controller/camera, pack binding and related appearance/progression checks |
| `npm --prefix games\character run test:economy` | Transactions, rewards, persistence and cooldown behavior |
| `npm --prefix games\character run test:platform` | Gameplay/ad lifecycle and platform integration checks |
| `npm --prefix games\character run test:challenge` | Mesh walking, jumps, boulders, ragdoll, summit and portal checks |
| `npm --prefix games\character run image` | Rebuild local customization/controls/economy atlases and on-demand images |
| `npm --prefix games\character run audio` | Rebuild the local music/SFX bundle |
| `npm --prefix games\character run thumbnails` | Generate customization item preview images |
| `npm --prefix games\character run assets:faces` | Generate authored face artwork |
| `npm --prefix games\character run assets:restaurant` | Rebuild Restaurant outfits and compatible animations |
| `npm --prefix games\character run assets:block` | Generate Studio boy and girl bodies |
| `npm --prefix games\character run assets:accessories` | Build Studio accessory assets |
| `npm --prefix games\character run assets:hair` | Convert modular hair sources and rebuild the hair catalog |
| `npm --prefix games\character run assets:weapons` | Retarget action clips and rebuild compatible animation bundles |

Source-model regeneration and thumbnail tools have additional source/tool requirements; inspect the
relevant script before running them in a stripped-down copy. Normal users only need the generated assets.
When changing source art, rebuild its generated images/atlas before refreshing or building the game.
These scoped commands are separate from the factory's `.env`-selected asset/build pipeline.

## Portable PIXI customization

Press **Customize** at the gym's top right. This opens a PIXI wardrobe, not an HTML form.
It follows Wall's tuned nine-slice button/card conventions, the library's glossy `Button01_s_*` buttons,
collection frames, rounded outlined text, masked drag scrolling and owned/wearing/locked treatment.
The title sits on a nine-slice library ribbon. Players see item pictures, prices and equipped/owned
states, not cosmetic names; names are enabled only by
`popup.open({ dev: true })` (the gym forwards `?debug=1` / `?dev=1`).
The avatar preview is rendered offscreen in THREE and displayed as a PIXI sprite. Portrait places the
avatar at the upper left with two columns of icon-led category buttons on its right, above a compact
four-column grid. Portrait category buttons keep at least 44 screen pixels of tap height.
Landscape uses a five-column grid beside the avatar. Drag the avatar to rotate and the cards
to scroll. Wheel over the avatar zooms; Escape or the red close button returns to the gym.

Boy/Girl is a toggle above the avatar for packs that support body selection, not a separate section.
Sections are Hair, Hair Color, Faces, Skin, Top, Pants, Shoes, Hats, Head Accessories, Hand Accessories
and Aura. The accessory tabs use short **Head** and **Hands** labels with glasses/watch icons.
Only sections supported
by the selected pack appear, and opening the wardrobe starts in its first supported section.
Restaurant outfits remain complete outfits, not independently swappable
geometry. Studio and Restaurant tops/pants support independent base colors and solid, striped, checked,
dotted or diagonal patterns. Patterns follow the animated clothing without affecting skin or shoes.
Existing wardrobe saves gain new default fields without losing purchases. The original default Studio
eyeline is migrated slightly lower; other authored eye-height values are retained.

- Top/pants grids show named, ready-to-wear designs with real model thumbnails. Select a design to equip
  its default immediately, then optionally tap Original, Remix, Ocean or Plain beneath the grid. Variations
  come with the item, with no separate purchase or setup screen. Legacy color/pattern inventory IDs remain
  valid for existing saves but are hidden from the shopping grid.
- Studio's boy starter wears a blue lightning tee, dark joggers and turquoise-accented white sneakers;
  the girl starter wears a pink star tee, violet joggers and pink-accented sneakers.
  The boy uses Dig's adventurous grin, and the girl uses the original rosy smile.
  The first two hair cards are **Default boy** (Quickly Hair front + Buzzed back) and **Default girl**
  (high ponytail), with the current body's starter first. Switching Boy/Girl updates starter hair and
  untouched starter clothing/color pairs, without replacing custom hairstyles, dyes or clothing.
  Body meshes have distinct shoulder, waist, sleeve and trouser silhouettes while
  sharing the animation rig. Saved appearances are retained.
- In the Debug overlay, **Hair lab** auditions complete presets or random front/back combinations,
  enables orbit inspection, and displays selectable preset JSON to copy. Individual front/back, color and
  fit-scale controls remain available. **Try boy/girl starter look** is a debug-only reset, not a purchase.
  Custom eye/mouth controls are no longer offered; their legacy rendering remains compatible with old saves.
- Owned items equip immediately. Locked items are preview-only until acquired.
- Studio and Restaurant have 15 named shirts, 15 pants and 15 shoes, each with a real model thumbnail;
  colorway buttons are extra variations, not counted as separate grid items. Restaurant also retains its
  original full-outfit choices. Hats have their own category; glasses are under Head Accessories and
  watches are under Hand Accessories. Splitting navigation does not change item ownership IDs or saved appearances.
- Shoes use close-up model screenshots, not color circles. Studio and Restaurant include 15 original
  sneaker designs with panel, chevron, checker, electric and confetti accents, plus one-tap colorways.
  Studio shoes also have thicker sculpted soles and skinned 3D laces; Restaurant retains its authored geometry.
  Sneaker artwork is original and unbranded. Existing shoe-color ownership IDs remain valid but hidden.
- Skin includes natural tones and free fantasy purple, blue, green, pink, yellow and orange colors.
- Hair Color is separate from hairstyles. Studio includes solid dyes and seven one-tap top-to-tip gradients,
  including Midnight Pink (girl starter), Midnight Blue (boy starter), violet, icy blue, sunset, mint and rose gold.
  Both hair pieces share a continuous
  height-based gradient; older saves keep their existing color as a solid dye.
- Category icons use consistent white silhouettes with a dark outline and scale down on compact buttons.
  Hair, hats, clothing, shoes, glasses and watches use isolated item screenshots without a character face;
  watch thumbnails are framed on the actual watch, not the avatar's head.
- Faces has close-up expression previews: Studio includes eight original feminine expressions with
  lashes, colored irises, blush, smiles, winks and freckles, including the girl's rosy starter face.
  Cat, dog, clown, panda and devil overlays, Bandit 1, procedural custom eyes/mouth and artwork with
  baked-in glasses (including the moustache/glasses face) are hidden in both player and dev choices.
  Their metadata remains valid for existing saves; glasses are separate Head accessories.
  Studio and Dig share authored per-texture eye anchors so switching expressions keeps a consistent
  eye line. Studio's frames and shades are lowered to that same line.
  Dig's existing face choices now live in this category rather than Accessories.
- Studio faces and hairstyles carry optional boy/girl style hints, shown as small body-symbol badges.
  The selected body's styles come first (with its starter haircut first), then shared hairstyles, then
  the other styles. These are recommendations only: **nothing is filtered or restricted by body**.
  Switching Boy/Girl updates ordering and body-specific face screenshots in both full customization
  and focus shops. Hair screenshots stay isolated without a face, using Midnight Blue/Pink starter dyes
  for the selected body. Item IDs, prices, ownership and equipped custom choices remain unchanged.
  Reusable catalogs expose `preferredBody`, `thumbnailsByBody`, `cosmeticsForBody` and `cosmeticThumbnail`.
  Expression ownership, try-on, purchase/reward and equipped persistence follow the same item flow.
- Buying or completing a reward unlocks **and equips** the selected item/variation immediately.
  Cancellation changes neither ownership nor appearance. Closing discards an unpurchased try-on.
- The gym uses the shared Coins/Cash/Gems wallet and core platform rewarded ads (MockPlatform locally).
  Customization spends Coins from that same wallet.
- Inventory and equipped appearance are saved through platform storage and restored at startup, before
  Customize is opened. A fresh save uses the coordinated starter outfit. An importing game supplies
  its own host. Debug appearance controls are temporary experiments; opening a shop restores the saved
  outfit. **Reset saved outfit to starter** in the debug Character panel clears only the equipped look
  and aura, keeping purchases and demo currency.
- `hair-presets.ts` defines 18 complete hairstyles (including no hair). Front/back composition stays inside
  the preset; players see one card. `scale` is editable per preset; the initial fit is 3.5% larger.
- Auras include sunset/ocean ribbons, rainbow, candy and aurora multicolor ribbons, starlight, embers,
  confetti and galaxy particles. The preview simulates movement with a wider orbit that clears the avatar.
  In game, call `Aura.follow(delta, character, moving)` to emit from the animated torso (including jumps
  and climbing), not the feet; `update` remains available for an explicit world-space anchor.
  The game emits only while moving. Call `Aura.reset()` on respawn/teleport (large teleports also reset automatically).

### Integrating in another game

Copy `customization/` and the selected character pack with its runtime dependencies. No import reaches
another game, the gym, platform SDKs, or a global game registry. Dependencies are THREE, PIXI 7 and Vite-style
asset URL imports. Copy `raw-assets/` and `tools/` only if you need to regenerate the art.

```typescript
import { CustomizationPopup, Wardrobe, Aura } from './customization';

const effects = new Aura(scene);
const wardrobe = new Wardrobe(pack, {
    acquire: async (item, method) => {
        // Your game must validate/deduct currency or confirm completed rewarded video.
        // Persist an idempotent grant before returning "granted"; cancellation grants nothing.
        return purchaseService.acquire(item.id, method);
    },
    save: async (state) => saveService.saveWardrobe(state),
    changed: async (state) => {
        await player.replaceAppearance(state.look);
        effects.set(state.aura);
    },
    report: (error) => game.showError(error),
}, savedWardrobe);

// For an existing PIXI overlay:
const popup = new CustomizationPopup(wardrobe, (open) => {
    const blocked = open && popup.blocksGameplay;
    player.input.enabled = !blocked;
    game.setGameplayBlocked('wardrobe', blocked);
    hud.setModal(blocked);
}, { masterColor: '#4479cf', pattern: 'diamonds' }, {
    stage: overlayStage,
    screen: () => overlayRenderer.screen,
});
// Host calls popup.update() each frame (also handles resize/orientation).
// UI button: await popup.open(); shutdown: popup.dispose(); effects.dispose().
// Omit the fourth argument for a self-contained transparent PIXI overlay.
// The gym mounts the popup into its existing HUD stage instead.
```

### Focus shops

The same popup and wardrobe also support a single-category shop:

```typescript
await popup.open({ section: 'hats' });
// Title: HATS. Only hats, with no category menu or Boy/Girl toggle.
// Later, popup.open() returns to full customization with the same inventory.
await popup.open({ section: 'hats', modal: false }); // On a later visit: keep gameplay/HUD active.
```

Any supported non-body `Section` can be focused (for example `hair`, `hairColor`, `shoes`,
`headAccessories` or `handAccessories`). Unsupported categories reject with an explicit error.
Focus mode uses a compact centered panel with a small avatar preview, try-on, scrolling and purchases,
leaving space above/below for game bars. Full customization retains its independent responsive sizing.
The raised title ribbon has extra top clearance so it does not clip on short screens.

The **host game chooses interaction**, independently of the focused category:

- `modal: true` (default): consume keyboard input; host pauses movement and hides its gameplay HUD.
- `modal: false`: let movement keys through, consume pointer events only inside the panel, and leave the
  host's HUD visible. Requires `PopupMount` so the shop shares the host's PIXI canvas.
- `popup.blocksGameplay` tells the host which behavior to apply in its toggle callback and game loop.
  `popup.containsPoint(x, y)` lets host camera/editor controls ignore shop taps without blocking the analog.
- Closing on leaving is optional: supply the sensor's fourth callback to close, or omit it to keep
  shopping until X/Escape. A requested close finishes any active purchase/equip operation first.

`FocusShopArea` is a reusable non-blocking box collider sensor:

```typescript
import { FocusShopArea } from './customization';

const hats = new FocusShopArea(shopBounds, 'hats', (section) => {
    void popup.open({ section, modal: false }).catch(game.showError);
}, () => popup.close()); // Optional: close on exit.
// Each gameplay frame; `enabled` should be false while a modal/loading screen is active:
hats.update(controller.position, controller.settings.bodyRadius, controller.height, canShop);
```

Closing inside the area does not reopen it; the player must leave and reenter. The gym demonstrates
this with a hat-wearing NPC and purple shop pad near **(-5, 0, 5.9)**. Its shop keeps keyboard/mobile
movement and HUD active and closes on exit; its NPC has a blocking collider. Full Customize remains modal.
The demo releases mouse capture while shopping; camera dragging/capture cannot steal shop interactions.

`WardrobeSave` is versioned and includes the pack ID, owned cosmetic IDs, equipped look and aura.
Treat client saves as untrusted for a real economy; validate entitlements in the acquisition/save service.
Keep `changed` asynchronous so a failed appearance rebuild is reported instead of claiming success.
The low-level appearance controls in the Debug overlay remain authoring/debug tools and bypass ownership.

### Shared economy and reward shop

`economy/` is a copyable module independent of the gym, character packs, advertising SDKs and real-money
billing. Its PIXI UI reuses the shared parts/font/asset loader; the `Economy` domain has no renderer or
browser dependencies.

- Multiple configured currencies (demo: **Coins, Cash, Gems**) with library artwork, HUD counters and
  `+` buttons that jump to the corresponding shop lane. The chest shortcut shows the next countdown.
- A compact orange/gold reward shop, distinct from Customize, with currency packs, exchanges,
  gear bundles and timed chests. Tabs show only the selected lane. Compact cards keep a single row
  visible without scrolling; short rows of one or two offers are centered. Larger catalogs scroll
  only when their selected lane exceeds the available height. Full Customize also leaves more space around its
  panel; focus shops retain their smaller layout.
- Opt-in single-ad and multi-ad offers: saved progress bars, rewards only after the configured number
  of completed ads, no progress for cancelled/unavailable/failed ads.
- Atomic exchanges debit one currency and grant a configured currency/item bundle. One-time and
  repeatable offers are supported. Owned gear changes to **EQUIP**; the demo actually equips its tools.
- Chests start charging on account creation, count offline wall-clock time and award free once ready.
  Optional ad skip immediately awards the chest and starts its next timer. The demo waits are 1, 5 and
  15 minutes; games control the durations/rewards.
- Balances, inventory, claims, ad progress, chest deadlines and cosmetic entitlements persist together.
  A shared transaction lock prevents duplicate taps/concurrent spending. Failed persistence rejects
  without mutating in-memory balances; shop errors are displayed and forwarded to `host.report`.

The demo saves under `character.economy.v1`. On its first run it migrates the former
`character.wardrobe.demo-account.v1` Coins balance and cosmetic grants without resetting either.
It persists chest deadlines before gameplay, so reloads do not restart the wait. Clothing ownership
and equipped looks retain their existing per-pack saves.

```typescript
import { Economy, EconomyShop, type EconomyConfig } from './economy';

// Your game's config supplies currencies, items and lanes; see economy/demo.ts for the full example.
const config: EconomyConfig = gameEconomyConfig;
const economy = new Economy(config, {
    rewarded: async (placement) => await ads.watchVerifiedReward(placement),
    save: async (snapshot) => await account.saveEconomy(snapshot),
    report: (error) => game.showError(error),
    now: () => game.serverTimeMilliseconds(),
}, savedEconomy);
await economy.persist();
const shop = new EconomyShop(economy, { stage: overlayStage, screen: () => renderer.screen }, {
    title: 'REWARD SHOP', color: 0xd78038,
    toggled: (open) => game.setGameplayBlocked('economy-shop', open),
    useItem: async (id) => player.equipOwnedUpgrade(id),
});
await shop.open('coins'); // Optional currency ID / second argument lane ID.
// Call shop.update() each frame and shop.dispose() on shutdown.
await economy.grant('quest-42', { currencies: { coins: 100 } }); // Persistent, idempotent receipt.
await economy.acquireEntitlement('upgrade:bag-2', { currency: 'coins', amount: 50 });
// Read balance(id), owns(itemId), snapshot(); use WalletHud directly or PlayHud.attachEconomy().
```

Use stable IDs when updating a catalog. Currencies have `id`, `label`, `icon`, `color`, `initial`;
items have `id`, `label`, `icon`, `description`. Lanes have `id`, `title`, `subtitle`, optional `tabLabel`
and wallet-linking `currency`, plus `offers`. Games can omit sections or replace all rewards.
Offers use `price: { ads: count }`, `{ currency, amount }` or `{ free: true }`, and
`reward: { currencies?: { [id]: amount }, items?: { [id]: count } }`. `repeatable` defaults to false.
Add `chest: { waitMs, skipWithAd }` to a free offer for offline timed rewards.
`useItem` must apply an owned item idempotently; the sample provides permanent gear, not consumables.
Copy the economy/controls atlases and shared font along with the runtime UI dependencies.

**Production boundary:** client saves, clocks and local mock ads are not a trusted
economy service. Validate balances, grants, cooldowns and ad receipts on the game's authoritative backend.
`rewarded` resolves `'completed'` only for a verified reward, `'cancelled'` for an incomplete ad or
`'unavailable'` when none can play; rejecting surfaces SDK errors. The playground already uses core
platform wrappers; importing hosts can supply their own verified adapter. Reconcile receipts idempotently on the backend,
including retries after persistence/network failure. The local lock covers one live account instance,
not multiple tabs or servers. Local runs use MockPlatform, never a real payment.

### Lucky wheel, chest opening and reward feedback

The HUD wheel uses the same `core/ui/wheel/LuckyWheel` and `LuckyWheelButton` as Wall, Mow and Dig,
inside the package's standard frame with a yellow ribbon and green background. Settings uses a sky
ribbon, Customize purple, and the economy shop orange. The demo has a free spin every five minutes,
offline countdown, optional platform-rewarded extra spins, currency prizes, a jackpot and a generic
**Mystery Chest**. The chest looks like a chest, not a mining-tool prize; only its configured demo
contents happen to include a pickaxe. Each game replaces the reward payload.
All screens, including the shop, wheel and chest opening, use `WardrobeParts.panelPattern` for the
same subtle stars, inset rounded clipping and opacity as the wardrobe/settings default.

Add optional `wheel: { id, waitMs, allowRewarded, prizes }` to `EconomyConfig`. The shared wheel has
exactly eight pockets: each prize has stable `id`, `label`, `icon`, positive integer `weight`, `reward`
and optional `confetti` / `chest` flags. A `chest: true` prize gets the tap-to-open presentation.
Currency pockets automatically show a larger amount without currency words (the icon identifies it).
Chest pockets are icon-only; `shine: true` adds golden rays behind a special chest. The demo uses a
plain wooden Mystery Chest and a premium Jackpot chest. `pocketLabel` optionally overrides only the
wheel-pocket text; descriptive `label` still names the reward after opening.
For example, replace the Mystery Chest's payload with your game's items/currencies without changing UI:

```typescript
const chestPrize = {
    id: 'game-chest', label: 'MYSTERY CHEST', icon: 'Economy_Chest_Wood', weight: 8,
    chest: true, confetti: true,
    reward: { items: { yourGameItem: 1 }, currencies: { coins: 200 } },
};
```

Register every referenced item/currency in the same catalog. Free spins save the selected reward and
next deadline in one transaction **before** animation; reloading cannot replay the grant. Extra ad spins
do not reset the timed free spin. Failed saves do not consume a spin. Closing during a spin waits for it.

`economy.onReward(listener)` notifies only after a committed award, not partial ad progress, spending,
duplicate receipts or failed transactions. `RewardFeedback.prepare(event)` reserves the displayed
wallet amounts and returns an idempotent reveal callback. Call it when the wheel lands or the chest
opens: icons pop over the scene, burst, then fly along staggered curves to the currently visible currency
counter or item collection UI. Displayed currency arrives per icon; the saved economy is already final.
Optional confetti is controlled per offer/prize. Reduced motion shortens effects, resizing keeps flight
targets live, platform/ad pauses suspend effects, and disposal releases held display amounts.

`ChestOpening` supplies Mow-style closed/open chest artwork, glow, a gentle wiggle and **TAP TO OPEN**.
It queues presentations, accepts a chest tap, the Open button, Enter/Space/Escape or native Back,
then opens and reveals the prepared reward. It does not show another ad, charge or grant again.
Timed shop chests and wheel chest prizes share this pipeline. A refresh during presentation keeps the
already-saved reward. Call its `update(deltaSeconds)`, wire `toggled` into modal/platform handling, and
dispose it with the host scene. `RewardWheel`, `ChestOpening` and `RewardFeedback` are exported from
`economy/index.ts`; adopting the wheel also requires its shared core UI/art dependencies.

### Reskinning and lazy assets

The Debug overlay's **Wardrobe theme** controls master color and Stars/Diamonds/Dots/None.
Games can call `popup.setTheme({ masterColor, pattern })` or supply their own local `patternUrl`,
`patternOpacity` and `patternSeconds`. The color tints the panel; state colors on locks, prices and
equipped cards remain meaningful. Pattern layers drift softly and respect reduced-motion preferences.

Shared UI source images live in `raw-assets/images/customization{tps}`. Original frame/button art was
copied from `library3d/2d/ResourcesData`; wardrobe pictograms and the font follow the existing games.
The local image command uses the same AssetPack PIXI pipeline without reading/changing `.env` or
writing another game's bundles:

```powershell
npm --prefix games\character run thumbnails
npm --prefix games\character run image
```

`thumbnails` launches a temporary local Vite server/browser, captures real character/hair/accessory
screenshots and closes both. Set `CHROME_PATH` if Chrome/Edge is not at a standard Windows location.
Source screenshots live in `raw-assets/non-preload/<pack>/<section>`; packed WebPs live inside
`customization/assets/non-preload`. The gameplay controls atlas and shared font load at startup;
the separate wardrobe UI atlas loads only when the popup opens (the font is reused).
cosmetic thumbnails load two at a time, only for visible cards in the active section. Cosmetic thumbnail
textures are released on close; the shared UI atlas stays cached. Cosmetic meshes load only for the current appearance/try-on.
Keep production `assetsInlineLimit: 0` so tiny images remain on-demand URLs, not embedded JS payloads.

## Weapons and action previews

Use **Equipment** in the Debug overlay to equip a copied pickaxe, sword, pistol, or an imported item on any pack.
Use **Preview action** or **E** to play the item's selected procedural swing or animation clip.
Procedural swings pose the arms with additive core twist/lean and head counter-rotation; clip-based
swings, pistol aim, and recoil use the upper-body mask. The hips and legs keep walking or running underneath.
The pistol has a brief muzzle flash. **Preview roll** or **R** plays a full-body in-place roll,
even with empty hands; only rolling pauses movement. Actions require grounded feet and pause jumping
until finished. The gym uses those same actions for its practice hit detection; it does not simulate
physical projectiles or a health system. All camera modes remain available in the Debug overlay.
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

Click **Start / stop recording** in the Debug overlay, play the action, then click it again and **Download recording**.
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

**Tool Studio** ([tools.html](./tools.html), [tools.ts](./tools.ts)): hand fits, hold poses, motions and
trails are set up here, not in the gym. It shows the character alone on a stage (orbit camera, pack picker,
idle / walk / run preview) with the full item panel beside it; **Save / bake item** writes the catalog the gym
and every game use. Open http://127.0.0.1:8010/tools.html, or the level editor's **Tools** tab, which shows
the same page (opening the tab starts the character dev server if it isn't running; it stops with the editor). The gym is for testing
mechanics: it equips the saved items with `ItemEditor` running headless (no panel).

**Vehicles** ([vehicles/](./vehicles/)): the studio's **Vehicles** mode sets up how a rider looks in each vehicle
([vehicles.json](./vehicles/vehicles.json)), the character seated in it on the stage: the model
(`assets/models/vehicles/<model>.glb`, fitted to `height` and turned by `rotationY` so its front is +z), the **seat**
(where the hips go, in the pack's own sitting clip: `setSeated`, measured on the pose so every pack sits right),
the **hands** on the wheel (mirrored left to right, reached with the arm IK: the HoldLayer's `seat` pose), and where
the rider **steps off**. The wheels roll with the distance driven (a model whose tyres are one mesh, like Mow's lawn
tractor, gets four built wheels in their place, as in Mow). Drag the coloured handles or type. **Rider's camera** previews the chase camera, which is the vehicle's **kind**'s (car, bike or mower: `cameras` in vehicles.json, one for every vehicle of the kind; the studio's "Chase camera" box picks the kind and edits its camera); the driving
numbers (top speed, reverse, acceleration, braking, turning) are there too. **Save vehicles** writes the file.
In a level, a `vehicle` marker (its `model`: the vehicle's id; `turns`: its facing) parks one; the level editor shows
it. In the gym ([GymVehicles.ts](./game/GymVehicles.ts)) walk up and press **F** (DRIVE) to get in: the camera
becomes a chase camera behind it, **W/S** throttle and reverse, **A/D** steer (the stick likewise), and **F**
(GET OUT) parks it and steps off. Driving moves the player's own controller, as wide as the vehicle, so walls,
steps and water work as on foot. The first vehicle is Mow's lawn tractor (the **Lawn Mower**, by the start).

**Bikes:** the **Stunt Bike** ([tools/build-vehicle-models.mjs](./tools/build-vehicle-models.mjs) builds it) is in
separate named parts, which [Vehicle.ts](./vehicles/Vehicle.ts) drives: `WheelFront` / `WheelBack` spin,
`SteerPivot` (the raked steering head: bars, fork) turns and the hands follow it, `ForkSlider` and `Swingarm` are the
front and rear suspension, and `Part_*` pieces (with the wheels, fork, swingarm and body) fly apart in a crash. A real
model with the same names drops in. Riding one: it leans into turns, pitches up accelerating, down braking, with the
jump in the air, its springs give on landings, SPACE (HOP on touch) hops. Into something at its `crash.speed` or
landing at `crash.landing` the rider ragdolls and the bike falls apart; a moment later it's back together and the rider
beside it. In the studio its rider has **feet on pegs** (a checkbox; off, the sitting clip's legs) and a **turn
preview** slider (the bars and lean: the hands should follow the grips). Each effect has a switch in Effects (Bikes).

**Cars:** the **Race Car** is the race game's car-17 (`games/race/raw-assets/models/cars{m}/car-17.glb`, copied as
`assets/models/vehicles/race-car.glb`). The race cars are one mesh whose vertices carry a `_wheel` id (0 the body, 1-4
a wheel); [Vehicle.ts](./vehicles/Vehicle.ts) splits each wheel off into its own mesh on a pivot at its hub, so the
wheels roll and the front pair steers. Any other race car drops in the same way. Its drive has two car numbers (the
studio's Vehicles mode): `bodyRoll` (radians: the body rolls out of turns, squats speeding up, dives braking) and
`drift` (0 none .. 1 loose: **SPACE** held, the jump button on touch, is the handbrake; the back steps out and it
slides, its way of going lagging its nose, scrubbing speed, until let go). It never crashes (`crash` 0). Effects (Cars)
switches each off. It's parked in the gym by the other vehicles.

**Ramps** (the level's `ramps`, [level/RampShape.ts](./level/RampShape.ts); the level editor's 📐 Ramp): a wedge `w` wide
rising `height` over `length` toward `turns`, then flat for `top` (0: a kicker). They're mesh ground (walked and
driven on; the sides and back are walls). Off a lip a vehicle flies on up at the rate it was climbing. The gym's ramp
park runs west from the vehicles: a starter kicker, a table top, a gap jump with its landing, and a big kicker.

**Boost pads and loops** (the level's `boosts` and `loops`, [level/LoopShape.ts](./level/LoopShape.ts); the level
editor's ⏩ Boost and ➰ Loop). A boost pad pushes a vehicle driven over it its way up to its `speed` (m/s), past the
vehicle's top speed; it fades back after (8 m/s each second, unless braking). A loop (the race game's kind) starts on
the ground at its `x`, `z` heading `turns`, goes round a circle `radius` across and comes out `shift` beside the way in
(+: the rider's right). A vehicle driven into its way in rides the track round (gravity slows it on the way up); it
needs about sqrt(5 x 20 x radius) m/s going in (28 for radius 8); its way in has its own boost pad giving that (its
`boost`: the pad's speed, 0 none). On gas its engine pushes along the track: too slow, it climbs as steep as that holds
and stays (let go: it rolls back out). Stalling higher by its own speed it loses balance (the rider tumbles off, the bike
falls apart); too slow over the top it falls off. After any crash the rider is back on the vehicle, where it stopped if
that's stable ground, else on the last stable ground (level under the whole footprint, not a loop or lava; SafeSpot). Round a loop the camera follows the track as the race game's does
(LOOP_CAM: behind along it, toward its middle, turning over with it). Its track is mesh ground and walls on foot. The
gym's loop (radius 8) is in the north-east corner, entered heading south over a 32 m/s pad and its own. Effects:
`BOOST_FX.scroll` (the pads' arrows).

**Grass to mow** (the level's `grass`, [game/GymGrass.ts](./game/GymGrass.ts); the level editor's 🌱 Grass): Mow's grass,
a patch at a time. Each cell is a clump of real blades swaying in the wind and parted round the player and the blade. A
vehicle with a `blade` (the mower; the Tool Studio's Vehicles mode, "Cuts grass": where its saw sits and its radius)
cuts everything from its middle out to the blade, the blade's radius across, as it drives over it: the mowed lawn
underneath is striped lighter or darker by the way it went, chips fly, the saw spins up. All cut, the patch grows back a
few seconds later. The gym's patch is just north of the parked mower. Effects: `GRASS_FX` (sway, chips, grow).

Saving/importing is available only through this project's **local dev server**. The project-local Vite
plugin writes only this catalog/assets folder, checks revisions before saving, and rejects stale-tab
overwrites. Disk errors are shown, not replaced by browser-only "saved" state. Production builds bundle
the saved catalog/meshes and support previewing, fitting, and JSON export, but cannot write project files.
The factory's shared development server does not load this project's Vite plugin. It also runs in
explicit preview-only mode; use the local dev server for authoring rather than requesting meshes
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

## Animals

`animals/` — 24 animated low-poly animals (library3d's animal pack: bunny, cat, cow, panda, tiger...; clips idle, walk,
run, eat, dance) for any game, in any colours, looks, hats and sizes.

```ts
import { createAnimal, ANIMAL_COLORS, updateAnimalLooks } from '../character/animals';
const cat = await createAnimal('cat', { colors: { body: ANIMAL_COLORS.blue }, height: 0.8, hat: 'Crown', look: 'normal' });
scene.add(cat.root);
cat.play('walk');            // each frame: cat.mixer.update(delta); updateAnimalLooks(delta) once (rainbow)
```

- **Colours are real palette swatches, never a tint.** The models are flat-colour: every face's UVs sit in one swatch
  of a 512 x 512 palette (32 x 128 px cells). `recolor.ts` moves faces to other swatches, painting a colour the palette
  hasn't got into a free cell (keeping the swatch's shading). Keys: `body` (the most used swatch), `accent` (the
  second), a cell `'c,r'`, or a colour (the nearest used swatch); values: `'#rrggbb'` or a cell. Each colouring is made
  once per animal and cloned. `listSwatches(model)` shows a model's cells.
- **Looks:** `golden` and `crystal` recolour body and accent and add a metal or glass finish; `rainbow` cycles colour
  (`updateAnimalLooks`).
- **Hats:** any of the block character's hats (`ANIMAL_HATS`), sat on the head and moving with the body.
- **Assets:** `npm run assets:animals` (tools/build-animals.mjs) builds `animals/assets/<id>.glb` from library3d:
  palette inside (PNG, exact swatches), meshopt geometry with float UVs (a recolour shifts them). Fetched when first
  used; `preloadAnimal(id, hat)` fetches ahead.
- The same recolour on disk, for any palette model: `node tools/models/recolor-palette.mjs <glb> --list | <in> <out> --map "body-cell=#hex"`.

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
- The playground preserves each pack's current appearance while switching between packs.
  Wardrobe purchases/equipped looks also persist through platform storage; raw debug appearance
  experiments remain temporary unless committed through the wardrobe flow.

`packs/types.ts` defines the package contract; `packs/runtime.ts` owns animation playback and disposal.
Each style's `index.ts` declares its customization fields and loads only its own assets.
`game/FreeController.ts` and `game/RearCamera.ts` know nothing about a particular style or skeleton.

### Bring one pack into another project

Copy the chosen style folder plus `packs/types.ts`, `packs/runtime.ts`, `packs/ProceduralSwing.ts`,
`packs/HoldLayer.ts`, and `packs/swing-config.ts`. With THREE and Vite:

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

Reused source assets came from this repository or supplied local files; additional Studio geometry,
faces, clothing artwork and some accessories are generated locally. No external asset download is
required to run the included package.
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
The face uses selectable artwork decals, including original feminine vector expressions, conformed
to the head's actual loft profile. Per-artwork anchors keep the eye line consistent when expressions
change; glasses are separate accessories fitted to that line. Old procedural eye/mouth saves still
render, but those authoring controls and choices are no longer offered.
These are selectable expressions, not facial blendshapes or automatic emotional reactions.
Dig shares the eye-line alignment; Restaurant keeps its original face system.
Clothing in this version is body-region color customization; additional interchangeable garments are future additions.

Hair uses the supplied Unity modular set: **10 front sections and 15 back sections**, independently
selectable in the debug authoring controls with shared color/gradient controls. The player wardrobe
presents complete hairstyle presets and body-specific starters rather than requiring front/back
assembly. Choose either piece independently in the hair lab, or compose them into a reusable preset.
They work with both body types.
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

The package test command covers the shared systems described in
[Validation and production checklist](#validation-and-production-checklist). Use the package-scoped
command, not the repository-root `npm test`, which runs other factory suites.

## Reusing the package in a new game

### Option A: start with the whole playground

This is the easiest route when you want the complete pack: controls, cameras, wardrobe, economy,
settings, rewards, audio and platform lifecycle already connected.

1. Copy this project's source/configuration and generated assets into a new game folder at the same
   depth under the factory's `games` directory. Do not copy dependency folders, build output or asset
   caches. Keep source assets/tools only when you want their authoring workflows.
2. Keep the dedicated Vite configuration initially. Change its strict port if both projects will run
   together; run the new folder's scripts with `npm --prefix games\<your-game> run dev`.
   Copying alone does not register a new game in the factory's root build/store/platform pipeline.
3. Give the project its own package name, HTML title, platform identifiers and storage namespace.
   Search for `character.` save/audio prefixes in the entry point and adapters before release so
   different games do not share an account accidentally.
4. Choose the initial pack and camera in the entry point. Keep runtime character switching if useful,
   or remove its debug UI/imports when the game needs only one style.
5. Replace the gym/course with your own scene and collision geometry. Preserve controller metrics,
   fixed-step simulation, interpolation, input/modal blocking and camera collision wiring.
6. Replace the demo economy catalog, cosmetic prices, chest contents, wheel prizes and timers. Connect
   your actual game goals to persisted rewards and the two progression bars.
7. Keep platform initialization/loading, gameplay start/stop, ad pause, native Back, audio preferences,
   save loading and disposal. Those connections are part of the complete starter, not just demo UI.
8. Build and validate the new game's controls, saves, mobile layout and target platform before removing
   unused authoring files. Keep source licenses for every asset you distribute.

Outside this repository, the local manifest alone is not a self-contained dependency installer.
Provide THREE, PIXI and the other dependencies needed by your chosen modules; preserve Vite URL/glob
imports or adapt them to your bundler. For the complete starter, bring the referenced shared `core/`
services with their dependencies or replace them with equivalent host adapters. Update relative core
imports and aliases if the directory depth changes. The small pack runtime does not need the platform
or debug layer.

### Option B: bring only a character style

Follow [Bring one pack into another project](#bring-one-pack-into-another-project).
Copy the chosen style and the shared runtime files it imports, plus its generated assets. Use its
declared field defaults to construct a valid look; do not send another style's appearance fields.
The host sets `character.root.position` and rotation and supplies movement/grounding to `update`.

The character does not generate a floor, read keys, move a camera, save an outfit or show a shop.
Those are separate systems. A basic game can keep its existing controller/renderer and use only this
animation/appearance runtime. Copy the full customization module only if you also want its catalog/UI;
that catalog includes support for the supplied styles, not an automatically generated editor for every rig.

### Option C: adopt selected systems

| Need | Starting point | Host must provide |
| --- | --- | --- |
| Character movement | [FreeController](./game/FreeController.ts), [Physics](./game/Physics.ts) | Input vector, heading, colliders, fixed stepping, character metrics and root synchronization |
| Simple chase camera | [RearCamera](./game/RearCamera.ts) | THREE camera, rendered position/heading and frame delta |
| Multiple camera modes | [CameraRig](./game/CameraRig.ts) | Camera/control mounts, input eligibility and world obstruction data |
| Mesh walking | [MeshCollision](./game/MeshCollision.ts), [PathSurface](./game/PathSurface.ts) | Static meshes/curves, registration/rebuild and controller/camera assignment |
| Equipment without editor | [WeaponPreview](./weapons/WeaponPreview.ts), [ItemTrail](./weapons/ItemTrail.ts), saved catalog | Avatar hand rig, saved pack fits, action triggers and frame updates |
| Wardrobe | [Wardrobe](./customization/Wardrobe.ts), [CustomizationPopup](./customization/Popup.ts) | Pack, saved state, acquisition/save/change/error callbacks and optional PIXI mount |
| Currency/items | [Economy](./economy/Economy.ts), [demo config example](./economy/demo.ts) | Catalog, persistence, clock, verified rewarded adapter and error reporting |
| Shops and reward UI | [economy exports](./economy/index.ts) | PIXI mount, atlas/font loading, economy, reveal targets, modal lifecycle and update/disposal |
| Gameplay HUD/settings | [PlayHud](./game/PlayHud.ts), [HudSettings](./game/HudSettings.ts) | Input/camera/audio callbacks, control state, textures and modal handling |
| Progress meters | [ProgressionBars](./game/ProgressionBars.ts) | Values/maxima/labels, layout and frame updates; no progression rules are imposed |
| Rolling obstacle | [BoulderSpawner](./game/BoulderSpawner.ts) | Downhill curve, options, fixed steps and optional player capsule for hit results |
| Knockout effect | [Ragdoll](./game/Ragdoll.ts) | Compatible humanoid rig, impulse, ground query, simulation/render calls and restoration |
| Obstacle course | [Parkour](./game/Parkour.ts) | Scene and PhysicsWorld; lay out `block`, `rounded` (toy-like, rounded edges), `stairs`, `moving` platforms and `sign`s, call `fixedUpdate` before the controller |
| Pickup income | `Economy.earn(reward, presentation?)` | Repeatable earnings with no receipt (coins on a course); silent unless a presentation is given |
| Own save namespace | `createStoredEconomy(config, key, host, storage)`, `createCustomizationDemo(..., namespace)`, `createCharacterAudio(report, key)` | A game's own keys instead of `character.*` |
| Jump-only HUD | `new PlayHud(actions, textures, theme, audio, { grab: false, run: false })` | Hides the touch GRAB and RUN buttons; roll/attack/throw already hide without their abilities |

[games/lava](../lava/index.ts) is a complete game built this way: it imports these modules from here (nothing copied)
and builds alone with its own Vite config (`npx vite build --config games/lava/vite.config.ts`).

These are source-module entry points, not a promise that each file has no local imports. Follow their
imports when extracting a subset. In particular, UI modules share parts, atlases, font and preview code;
the wheel also uses the shared core wheel implementation. Copy dependencies, not just the visible panel.

## Adding characters and game content

### Add another humanoid style

Retargeting lets another compatible humanoid use the same semantic animation set, but it is an
**offline integration task**, not automatic support for any mesh dropped into the scene.

1. Create a style folder under `packs` with an entry point and locally bundled mesh/animation assets.
   Keep its generated runtime files separate from build-time source models.
2. Inspect the skeleton hierarchy, bone names, scale, facing axis and bind/rest pose. The current
   retargeter maps the known source/target rigs explicitly; extend or create a mapping for the new rig.
3. Normalize the rest pose, account for bone-axis differences and scale hip translation appropriately.
   Generate clips named `idle`, `walk`, `run`, `jump`, `fall`, `land`, `roll`, `mine`, `slash`, `shoot`
   and `aim`. The shared animation-set validator rejects missing clips.
4. Implement `CharacterPack`: stable `id`, display `label`, appearance `fields` with valid defaults,
   and asynchronous `create(look)` returning a `CharacterInstance`. Use the shared animated runtime
   when the rig is compatible, or implement the same contract with your own internals.
5. Ensure the root/feet/world scale matches the controller and expose accurate metrics. The common
   hold, swing, equipment and ragdoll implementations also expect compatible humanoid bones/sockets;
   animation playback alone does not prove those layers fit.
6. Add customization catalog entries, previews, ownership IDs and body hints only for supported
   features. A new pack is not required to support every Studio customization category.
7. Add it to the host's selection/loading flow. Author per-pack item grips and hat/accessory fits.
   Validate walking, jumps, transitions, hands, elbows, feet, clothing deformation, carrying, climbing
   and knockout on the actual mesh.

Use stable pack/item IDs from the start. Renaming a folder is easier than migrating published save IDs.
Do not treat a successful GLB load as completed retargeting or silently substitute idle for missing actions.

### Add cosmetics or equipment

- **Cosmetics:** declare a valid appearance field/value in the pack, add the cosmetic/catalog entry and
  preview asset, then configure its free/paid/reward acquisition. Keep ownership separate from temporary
  try-on. For shared wardrobe behavior, update the supported sections/catalog rather than hardcoding
  a new purchase button into the popup.
- **Hair:** use existing presets or compose front/back pieces in the hair lab. Author fit/color defaults,
  add the catalog/preview metadata and regenerate assets when source geometry changes.
- **Equipment:** use the local GLB importer and fitting workflow above. Save the item metadata and
  per-pack fits; runtime does not call the editor API. A new imported mesh does not bring new actions.
- **World interaction:** add a host interaction/sensor and reuse the carry/hold/action APIs. An equipped
  item, inventory entitlement and visible dropped prop are different states; keep them synchronized.

### Hook up game rewards and progression

Register each currency/item in your economy config before using it. Award only after the actual game
condition succeeds, using a stable receipt for that particular completion:

```typescript
await economy.grant(
    `level:${levelId}:first-clear`,
    { currencies: { coins: 100 }, items: { trophies: 1 } },
    { title: 'LEVEL COMPLETE!', icon: 'Economy_Trophy', confetti: true },
);
hud.progression.set('main', { value: completedObjectives, max: totalObjectives, label: 'LEVEL' });
```

In this example, `levelId` must identify a first-clear reward; retrying the same receipt cannot grant
it twice. For repeatable rewards, use a distinct persisted completion/claim ID, not a random new ID on
every retry. The catalog must contain `coins` and `trophies`, and the selected atlas must contain the
presentation icon. Subscribe to committed reward events once, then route them through reward feedback.
Progression bars display state only: setting a full bar does not grant currency, level up or save anything.

## Save data and ownership

| Data | Current starter behavior |
| --- | --- |
| Economy | `character.economy.v1`; currencies, items, grants/claims, entitlements, ad progress and reward deadlines |
| Wardrobe | `character.wardrobe.v1.<packId>`; owned cosmetic IDs, equipped appearance and aura per pack |
| Legacy account | `character.wardrobe.demo-account.v1` is migration input for the old demo currency/entitlements |
| Audio | `character.audio.music` and `character.audio.sfx`, through core storage/audio preferences |
| Mobile Mode | Session override; automatic pointer detection resumes when no override is set |
| Debug experiments | Temporary unless explicitly saved through the appropriate wardrobe/item workflow |
| Authored items | Project file `weapons/items.json` and local imported assets, not player cloud-save state |
| Challenge attempt | Live spawner, position, ragdoll and current ascent are not checkpoint saves; earned trophies persist |

The complete starter loads platform-backed data before dependent gameplay/customization is ready.
Use your platform's storage interface rather than introducing a second local-storage account beside it.
Change namespaces when cloning a game, preserve stable currency/item/pack IDs across updates, and add
explicit migrations for schema changes. Resetting the saved outfit is not a wallet/ownership wipe.

The economy persists a transaction before exposing its new state and committed reward event. Animated
counters may lag behind the saved balance deliberately while icons fly to the UI. Never grant again
when the chest opens or the icon reaches its target. Wardrobe acquisition and visual application are
separate asynchronous operations: keep error reporting and rebuild failures visible to the player.

All of this is client-side starter behavior, not anti-cheat. A production backend must validate
entitlements, receipts, time-based rewards and balances when trust matters.

## Validation and production checklist

The four package suites cover:

- Controller/camera-relative movement, analog scaling, jump/landing, relevant appearance defaults,
  animation bindings, progression inputs and related regressions.
- Economy persistence, transaction locking, acquisition, exchanges, timed rewards, wheel selection and
  failed/cancelled reward behavior.
- Core-backed gameplay lifecycle, modal/commercial/rewarded behavior and platform pause/resume paths.
- Path winding/transforms, actual mesh support, uphill/downhill walking, jumps/falls, walls/ceilings,
  box coexistence, swept boulder hits, wave timing, ragdoll restoration and course reward/respawn/cleanup.

Run the smallest affected suite when changing code; use the package build for TypeScript/bundle checks.
Tests do not replace a visual review of a new rig, art fit or target-device experience. Node tests and
MockPlatform also do not certify a third-party SDK or prove that live rewarded inventory is available.

Before shipping a derived game:

- Set the real platform IDs and host-specific ad/storage configuration; test on the target host.
- Replace demo rewards/prices/timing and choose the desired gameplay/camera/ability defaults.
- Confirm saved outfits, wallets and cooldowns survive reload without cross-game namespace collisions.
- Confirm cancelled/unavailable ads grant nothing, failures are shown and purchases cannot double-spend.
- Check settings, nested popups, native Back, focus loss and ads consistently stop/resume input,
  gameplay telemetry and audio without resuming under another blocker.
- Review PC/touch controls, viewport orientation, camera obstruction and contextual prompts.
- Inspect imported rigs, item grips, clothing/hair intersections and ragdoll recovery visually.
- Remove unwanted debug entry points/demo content and retain appropriate asset attribution/licenses.
- Build and serve the output through HTTP with valid asset paths; do not open the HTML via `file://`.

## Troubleshooting

| Symptom | Check / action |
| --- | --- |
| `Missing wardrobe UI texture: ...` | Rebuild with `npm --prefix games\character run image`, then refresh. Confirm the icon is included in the atlas used by that screen. `Economy_Trophy` is included in the controls/economy builders. |
| Atlas/image/font 404 | Keep the local generated `customization/assets` files and Vite URL imports. This dedicated project does not load UI assets from another game's public folder. |
| Import mesh / Save item unavailable | Run the dedicated dev server on port 8010. A static/production preview has no project-file write API. |
| Port 8010 already in use | Use the existing instance or choose a separate port for your clone. The server uses a strict port rather than silently moving to another one. |
| Character falls forever | There is no implicit physics floor. Add colliders or register a mesh, then place the controller above supported ground. A visible decorative plane alone is not collision. |
| Slope is invisible to grounding | Check world transforms, upward triangle winding, slope limit and mesh registration. Call `rebuild()` after geometry/transform edits. |
| Character is stuck on an imported wall/slope | Simplify the collision mesh, inspect face winding/steepness and start outside solids. Static mesh collision is not a general dynamic-mesh solver. |
| Avatar appears but will not move | Check modal/platform/page/ad blockers, frozen equipment preview state and knockout. In a custom host, make sure controller steps and root synchronization actually run. |
| New pack fails to load | Validate all appearance defaults, required clip names, asset URLs and skeleton bindings. Do not reuse another pack's look unvalidated. |
| Hair, hands or weapons intersect | Review the pack-specific proportions, hair/hat fit, hand socket and saved item/support grip. Retargeting does not automatically solve accessory fit. |
| Music is silent on initial load | Music starts after user interaction. Also check saved Music/Sounds settings, platform mute and ad/visibility blockers. |
| Expected ad does not play | Local uses MockPlatform. On a real host, SDK policy, cooldown, configuration or inventory may decline the request. Do not force a reward on failure. |
| Wallet appears below saved balance briefly | Reward feedback intentionally holds displayed currency until its flying icons arrive; the committed save is already final. |
| Timer behavior differs after clock changes | Offline timers use the supplied clock. Use authoritative server time/validation when client clock manipulation matters. |
| Root `npm test` runs unrelated tests | Use `npm --prefix games\character test` or a targeted package suite. |

## Current limits

- This is a reusable arcade starter, not a universal character retargeter, full level editor, multiplayer
  framework, backend economy or real-money store.
- Restaurant outfits retain their authored complete-geometry selection. Studio clothing designs use
  body-region materials/artwork rather than an arbitrary garment/cloth simulation system.
- Expressions are selected face artwork, not facial animation/blendshapes. Hair is head-attached without
  secondary physics, and extreme hair/hat combinations can intersect.
- Box props use simple axis-aligned gravity/collision/stacking, not rotational rigid-body dynamics.
  Mesh support is static and needs manual rebuilds after edits; use modest collision-mesh complexity.
- Ledge/ladder traversal uses its existing box/ladder setup, not automatic ledge extraction from every mesh.
- Boulders roll along a configured path/lane with swept hit detection, not arbitrary free-world rigid-body
  contacts. The ragdoll is a temporary ground-colliding humanoid effect, not full wall/self-collision physics.
- Practice combat has hit detection/reactions, not a complete health, damage, projectile or enemy-AI game.
- Item import/save requires the local development API. Production can consume baked items but cannot
  rewrite the project. Video capture records the game canvas, not UI panels or audio.
- Host-specific SDK certification, authoritative purchases/rewards and final game progression remain
  responsibilities of the importing game.
