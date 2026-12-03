# Lucky wheel

A wheel of fortune that any game can use. It is built from the Layer Lab roulette art, and all of its images are in `./assets`, so a game doesn't need to add anything to its own atlas.

| File | What it is |
|---|---|
| `LuckyWheel.ts` | The wheel: 8 pockets, the pointer, and the SPIN button. `spin()` picks a prize by weight, turns the wheel, and resolves with that prize. |
| `LuckyWheelPopup.ts` | The full window: dim, title, wheel, FREE SPIN / video SPIN button, the wait until the next free spin, and close. |
| `LuckyWheelButton.ts` | The HUD button: a small turning wheel, a red "!" when a free spin is ready, and FREE! or a countdown under it. |

## Using it in a game

1. Load the art with `await LuckyWheel.load()`, then build the wheel.
2. Write the prizes, eight of them: `{ id, label, icon, weight }`. `icon` is a texture or a frame name from the game's own atlas.
3. Create a `LuckyWheelPopup` and give it:
   - the words and the font;
   - `free()`, `nextFree()` and `useFree()`, backed by a timestamp the game saves;
   - `watch()`, which plays the game's rewarded video;
   - `onPrize()`, which gives the prize right away (no claim screen);
   - sounds, `onOpen` and `onClose`.
4. Create a `LuckyWheelButton`. Place it on the HUD, set `onTap` to `popup.show()`, and each frame call `button.tick(delta, secondsToFree)` and `popup.tick(delta)`.
5. Call `popup.reposition({ x, y, width, height })` with the screen's rectangle.

The popup stops its touches from reaching the game underneath (for example a stage joystick). To start a boost after the window closes, use `onClose`, so none of the boost's time runs out behind the window.

Working examples: `games/mow/game/ui/FortuneWheel.ts`, `games/dig/game/ui/DigWheel.ts`, `games/wall/game/ui/WallWheel.ts`.
