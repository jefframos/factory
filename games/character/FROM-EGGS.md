# Character controller features built in Eggs, to move into the package

Eggs (games/eggs) added several player-movement features on top of the character package. Some are already in the
package; the rest live in Eggs' own code and need porting so another game can use them. Paths are from the repo root.

## Already in the package (nothing to port)

| Feature | Where | Notes |
|---|---|---|
| Multi-jump | `FreeController.settings.maxJumps`, `airJumpScale`, `airJumps` counter | Eggs sets these from the wings worn. |
| Ledge grab, hang, pull-up | `FreeController` modes `hang` / `climb`, `abilities.ledges`, `canClimb` | Eggs turns ledges off while carrying. |
| Jump height scale | `FreeController.jumpScale` (0 = no jump) | Eggs scales it by the egg carried. |
| Two-handed hold rig | `character.setHold(...)` | Eggs uses it to hug an egg. |
| Aura | `games/character/customization/Aura.ts` | Shared with lava. |
| Footsteps | `game/MoveSounds.ts` | |
| **Fly mode (new, from Eggs)** | `FreeController.fly(delta, input, cameraHeading, vertical, speed)` | Added in this round. No gravity or walls; moves along the camera like `step()`. Eggs uses it for the debug Cheats panel. |

## Ported (2026-12-10): now in the package, shown in the gym's showcase

| Feature | Package file | Gym station |
|---|---|---|
| Ledge climb pose (hands on the edge, feet braced) | `game/ClimbPose.ts` | the climb wall, high ledges, ladder |
| Auto pull-up from a hang | `PlayOptions.autoClimb` (`afterStep`) | debug overlay, Gameplay panel |
| Speed modifiers | `FreeController.speedModifiers` / `speedFactor` | water, giant-egg carry |
| Carry state (slower, no ledges) | `speedModifiers.set('carry', …)` + `abilities.ledges` | the giant gold egg |
| Wings (jumps, flutter, flap) | `game/Wings.ts`, `game/WingConfig.ts`, `assets/models/wings/` | wing stand + WINGS ONLY perches |
| Water / lava surface | `game/SurfacePool.ts`, level `pools` | shallow water, floor is lava |
| Safe-spot respawn | `game/SafeSpot.ts` | floor is lava |
| Treadmill | `game/Treadmill.ts` | treadmill |
| Guide arrows round obstacles | `game/GuideTrail.ts`, `game/Detour.ts` | the arrows to the next station |
| Fly mode | `FreeController.fly` | fly pad + sky islands |

Eggs and Lava still use their own copies (climbPose in both index.ts files, Eggs' WingShop/World trail/treadmill,
Lava's LavaSurface). Switching them to the package's modules is the next step; nothing in them changed.

## Original notes: where each lived in Eggs

### 1. Ledge climb pose (hands on the edge) — duplicated, port first
- **What:** while hanging or pulling up, the character's hands grip the ledge and the feet brace on the wall.
- **Where now:** `climbPose()` is copied in two games: `games/eggs/index.ts` (~line 1681) and `games/lava/index.ts` (~line 1299). The call that applies it (`character.setHold(climbPose(...))` when `mode` is `hang` or `climb`, then back to `{ kind: 'none' }`, or to the carried item's pose) is copied too.
- **Port as:** a package helper, e.g. `ledgePose(metrics, controller): HoldPose | undefined`, plus a small sync function that restores the previous hold when the climb ends.

### 2. Wings (extra jumps with a visible pair that flaps)
- **What:** a pair of wings on the back. Each pair gives a number of jumps (2–5) and an air-jump strength (`lift`). The wings flutter while moving and give one big flap on each air jump.
- **Where now:**
  - `games/eggs/game/WingShop.ts`: models, attachment to the back (`WINGS.back`, `up`, `root`, `size`), flutter and flap animation, `flapNow()`.
  - `games/eggs/index.ts` ~line 1290: sets `maxJumps` and `airJumpScale` from the wings worn; calls `flapNow()` when `controller.airJumps` goes up.
  - Config: `WINGS` in `games/eggs/game/EggsConfig.ts`.
  - Models: `games/eggs/assets/models/wings/*.glb`, baked by `games/eggs/tools/bake-wings.mjs`.
- **Port as:** a package `Wings` attachment (load, attach to a character, `update(delta, moving)`, `flap()`), and a `wingJumps(controller, pair)` helper. The wing stands and shop stay in the game.

### 3. Speed multipliers stacked onto the controller
- **What:** the run speed is the base speed times several factors: shoes owned, aura worn, the player's power, the carried item's weight, and wading in water.
- **Where now:** `games/eggs/index.ts` ~line 1238 rewrites `controller.settings.speed` every frame from these factors.
- **Port as:** a named set of speed modifiers on the controller (e.g. `controller.speedModifiers.set('water', 0.78)`), multiplied in `step()`, so several systems can't overwrite each other's change.

### 4. Carry state (both arms full)
- **What:** carrying a heavy item slows you, lowers or blocks the jump, and turns off ledge grabbing (no free hands).
- **Where now:** the `carryFor()` presets and `EggRun.speedScale` / `jumpScale`; `controller.abilities.ledges = !carrying` in `games/eggs/index.ts` ~line 1262.
- **Port as:** `controller.carry({ speed, jump, grab: false })` / `controller.carry(undefined)`, together with the hold rig.

### 5. Shallow water (wading)
- **What:** inside water areas on the ground the player is slower (0.78×). Never deadly.
- **Where now:** `World.inWater()` plus the speed factor in `games/eggs/index.ts`; the water look (`waterLook()`, the lava shader in blues) is in `games/eggs/game/world/World.ts`.
- **Port as:** a slow-zone surface kind (the speed modifier from item 3), and the water material as a shared surface beside the lava's.

### 6. Hazard respawn at the last safe spot
- **What:** stepping into lava puts you back where you last stood safely, instead of sending you home.
- **Where now:** `EggRun.lastSafe`, recorded each frame while on the ground and away from lava, then `controller.teleport(back, heading)` (`games/eggs/game/EggRun.ts` ~line 509).
- **Port as:** a `SafeSpot` tracker that takes a hazard test and returns the last safe position. Lava (the game) does something similar with checkpoint landings; the two could share it.

### 7. Treadmill (running on the spot)
- **What:** standing still on the belt takes the player out of physics: the run animation plays in place, the belt scrolls, and each step counts as a rep. A push on the stick, a jump or a panel steps off, and physics resumes from the belt.
- **Where now:** `treading` / `leaveTreadmill()` in `games/eggs/index.ts` (~line 380) and the frame update (`character.update(delta * pace, run, true, 0)`).
- **Port as:** a controller "locked in place" mode (no physics, animation driven by a pace value) that a game turns on and off.

### 8. Auto pull-up from a hang
- **What:** no button needed: once the hang settles, the player climbs up, and lets go if there's no room on top.
- **Where now:** one line in the fixed step of `games/eggs/index.ts` (and the same in lava): `if (mode === 'hang') { canClimb ? jump() : drop() }`.
- **Port as:** a controller setting, e.g. `settings.autoClimb: true`.

### 9. Guide path to a goal (on-ground arrows)
- **What:** animated chevrons on the ground from the player to the next goal, going round obstacles.
- **Where now:** `World.guidePath()` / `updateTrail()` and `Detour.ts` in `games/eggs/game/world/`.
- **Port as:** a package `GuideTrail(scene)` with `set(from, to, obstacles)`. It isn't strictly the controller, but every game with goals uses it.

## Suggested order
1. Ledge climb pose and auto pull-up (copied in two games already).
2. Speed modifiers (wings, water and carry all depend on them).
3. Carry state.
4. Wings attachment.
5. Water slow zone, safe-spot respawn, treadmill, guide trail.
