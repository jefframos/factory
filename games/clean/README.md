# CLEAN

## Description

Run your own car wash! Dirty cars drive into your garage: grab the sponge and scrub every bit of mud off until they sparkle,
then send them on their way and bring in the next.

## Controls

- **Scrub:** drag your finger (or the mouse) over the car; the sponge rubs the dirt off where it goes.
- **Tools** (the toolbar at the foot; a tick when its job on this car is done, faded if this car doesn't need it):
  - **Sponge:** loose dirt. Can't shift crusted mud (it says so).
  - **Power washer** (from car 2): hold it on the car; blasts crusted mud off (and some dirt), with a jet and spray.
  - **Glass cloth** (from car 3): rub the windows' milky grime off; the dirt on them has to go first.
  - **Wax** (from car 4): rub it on clean paint (it hazes, then shines); a wax car's paint is dull till it's waxed.
  Car 1 needs only the sponge; each of cars 2-4 brings one new tool (announced, with a hint); after that each car's a mix
  ([CarJobs](game/data/CarJobs.ts)). Tuning → Tools has "Every job on every car" for testing.
- **Find what's left:** the map (top right) is the car from above (front up): front, back, sides, top, four wheels, each
  brown to blue as it's cleaned, green once done; the part with most left pulses yellow. Tap a part and the camera goes to
  it. Near the end of a job (75%), what's left of it glows orange on the car. Each part done flashes, sparkles and pays
  cash (coins fly to the counter, top right); the whole car pays more.
- **Turn the car:** drag beside the car to spin the turntable and reach its other side.
- **Get closer:** tap the camera button (bottom right) and markers show on the car (front, back, roof, each side); tap one and the
  turntable turns that spot to you and the camera moves in. Close in, the up and down arrows above it move
  the camera a step (on the roof: further along the car or nearer). Tap the button again (now a zoom-out glass) for the whole car.

---

Run it: `GAME=clean` in `.env`, `npm run dev`. Assets: `npm run image`, `npm run font`, `npm run models`; the cars come from
`node games/clean/tools/build-cars.mjs` first.

## The MVP

- **A car comes in** ([CleanScene](game/scenes/CleanScene.ts)): the roll-up door in the back wall opens, a dirty car drives in
  towards the player onto the turntable (flush with the floor), and the door closes behind it. Built for portrait.
- **Scrubbing** ([DirtyCar](game/car/DirtyCar.ts), [Sponge](game/car/Sponge.ts)): the car's model (library3d's City2 cars, 45 of them,
  baked by `tools/build-cars.mjs` to one mesh with its colours in its vertices) is cut 16 times finer, rounded off (Taubin smoothing, each piece on its own) and softly shaded but for its sharp edges
  (not low poly: `SMOOTH` in DirtyCar), and holds a dirt amount at
  each point; the material draws it as mud in patches (a noise over the car's own space). A finger on the car puts the sponge
  there (its scrubbing side to the paint, foam behind it) and takes dirt off within its reach, as much as it's rubbed, on the
  faces turned to it. Only what the player can see is dirty and counted: each car is drawn off screen from the camera,
  the turntable turned 24 times, every face in its own colour, and the faces that show are the ones that get dirt (under a
  bumper, inside an arch, behind a wheel stay clean and out of the count, so 100% can always be reached).
- **Materials** ([DirtyCar](game/car/DirtyCar.ts) `STUFF`): the build marks what each face is made of (`_MAT`: paint, glass,
  chrome, rubber, plastic, light), from where it sits on the kit's shared colour grid (glass is its light blues, chrome its
  mid greys ...: `stuffOf` in build-cars.mjs). Each has its own look in one cheap material (one draw a car, fine on phones): the
  garage mirrored in it (a cube rendered once from where the car stands, its mip levels blurring it for the rough stuff),
  more at a slant, tinted for chrome; dark glass; a highlight; lights glow. Mud dulls it, water brings some back; wet goes
  darker and deep blue, drying. A soft shadow under each car grounds it.
- **Repainting** (`DirtyCar.paint(color)`): recolours the paint faces only, their shades kept (two-tone stays two-tone);
  glass, chrome, tyres, trim and lights untouched. Tuning > Repaint tries it.
- **Wheels**: they roll as the car drives in and out, as far as it goes (the material turns them round their hubs; the
  build marks each vertex's wheel, `_WHEEL`); parked, where they stopped is kept in the car's shape, so the sponge and dirt match.
- **Turning**: a drag beside the car spins the turntable (it carries on a little after).
- **Done** ([CleanHud](game/ui/CleanHud.ts)): the bar up top fills with how clean it is (each bit by its area); at 96% the rest
  washes off, SPOTLESS!, the turntable turns it to face the door, the door opens and it drives out; the next car (45 models in turn) comes in.
  The count of cars cleaned is kept (`clean.save`).
- The first car says what to do (scrub it; then drag beside it to turn it).

Numbers to tune: `SCRUB` (the sponge's reach and how fast it cleans), `DONE.at`, `DRIVE`, `TURN`, `VIEW` in CleanScene; `MUD` and
`CAR.finer` in DirtyCar.
