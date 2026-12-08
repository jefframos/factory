# Floor is Lava

The floor is lava, and the only way out is up. Run, jump and climb through a 70-room house, from toy-strewn bedrooms to a tower open to the sky. Hop across tables and toy blocks, dodge rolling boulders, swinging axes, arrows and spinners, and bounce off trampolines to reach high ledges. Grab coins to get faster and jump higher, collect gems and keys, and unlock hats and outfits in the hub. Other runners race through the house with you. How high can you climb?

Desktop Controls:
- W / ↑ (Up Arrow): Move forward.
- S / ↓ (Down Arrow): Move back.
- A / ← (Left Arrow): Move left.
- D / → (Right Arrow): Move right.
- Spacebar: Jump. Tap for a small hop, hold for a full jump.
- Mouse drag: Look around.
- Mouse wheel: Zoom the camera in and out.

Mobile Controls:
- On-Screen Joystick: Move in all directions by dragging the joystick.
- Jump Button: Tap for a small hop, hold for a full jump.
- Drag the screen: Look around.

Tips:
- You run on your own. Jump at a toy block too tall to land on, and you grab its edge and climb up.
- Touch the lava or get hit by a boulder and you go back to the last checkpoint.
- Coins level you up right away: faster running, higher jumps.
- Every 5th room ends in a locked door. Open it with a key or by watching an ad, and it stays open.
- Spend coins, gems and keys at the stands in the hub on hats, outfits and portals to rooms you've reached.

## Building

Built on the character package (`games/character`), imported as it is. Rooms are made in the room editor (`npm run editor` with `GAME=lava`) and baked to `rooms/`; `rooms/house.json` is the plan for the house.

```bash
npm run build                                   # with GAME=lava in .env; postbuild copies it to cachedBuilds/lava
npx vite build --config games/lava/vite.config.ts   # standalone
```
