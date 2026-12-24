# Hostel Warden Stealth Patrol (Curfew Crisis)

## 0. IMPORTANT
First-person 3D, realistic, moody (Three.js). Not 2D top-down. Smartphone landscape first, desktop keyboard/mouse fallback.

## 1. Premise
It's way past curfew. Sneak back into your hostel with a cold pizza box without waking sleeping seniors, getting snitched on by awake exam-week students, or getting busted by a hyper-alert warden with a blinding torch. Comedic tone.

## 2. Look and Feel
Dark corridors lit by flickering tube lights, fog, film grain, vignette. Player torch (SpotLight) and warden torch with visible light shaft. Comic-book popups (CLANG!, SQUELCH!, SLIP!). Procedural Web Audio, no audio files. Positional 3D audio.

## 3. Mobile Landscape Requirements
- Fullscreen canvas (100dvh, overflow hidden, touch-action none, safe-area insets).
- "Rotate your phone!" overlay in portrait.
- Left half: floating virtual thumbstick. Drag distance = speed and noise: small = silent tiptoe, medium = walk, full = loud sprint.
- Right half: drag to look. Buttons: Throw (hold, drag to aim, release; dotted arc preview), Hide/Fake Sleep, Interact (only near interactables), Gadget Toggle (Slipper/Maggi), Crouch.
- Multi-touch must work (move + look + throw together).
- Haptics via navigator.vibrate (feature-detected). AudioContext resumed on PLAY tap.
- Head bob, crouch lowers the camera, torch sway.

## 4. Enemies and NPCs
- Warden FSM: Patrol -> Suspicious -> Alerted -> Chase -> Search -> Patrol.
  Vision: torch cone + 3D raycast blocked by walls and closed doors. Hearing: investigates noise.
  Speech subtitles: Low: "Must be the wind... or a rat." Medium: "Who ordered food at 3 AM? I can smell oregano." Caught: "ID card! Room number! Calling your parents tomorrow!"
  Gag: a slipper hit stuns him for 2 seconds and he spins 360 degrees.
- Awake exam-week students (Level 3+): pace in lit doorways, shout for notes/food if they spot you, which summons the warden. A Maggi Packet silences them.
- Stray hostel dog (Level 4): sleeps in corridors, barks if you aren't tiptoeing, bribable with Maggi.

## 5. Gadgets and Hazards
- Stray Slipper: throw for a decoy thud or to stun the warden. Can be picked up again.
- Maggi Packet: limited, pacifies students and dogs.
- Steel buckets: knocked over = massive CLANG, screen shake.
- Water cooler puddles: SQUELCH and a brief uncontrolled slide.
- Creaky doors: opening fast is loud, holding Interact opens quietly.
- Corridor breaker box (Level 4): cuts lights in a zone until the warden flips it back.
- Laundry racks, blanket piles, beds, closets: hiding spots.

## 6. Levels
1. 12:30 AM "The Warm-Up": movement, tiptoeing, torch, 1 creaky door, 1 puddle. Reach Room 104 with the pizza.
2. 1:45 AM "Bath Time Hazard": buckets, laundry racks, slipper decoy, intersecting corridors, tiled bathroom.
3. 3:00 AM "The Snitch Zone": exam week, lit rooms, awake students, Maggi introduced.
4. 4:15 AM "Monsoon Blackout": pitch dark, lightning flashes, large puddles, breaker switches, roaming dog.
Difficulty: Fresher (slower warden, wider hiding, visible noise ripples, extra gadgets), Senior (standard, randomized bucket/puddle spawns), Warden's Nightmare (random blackouts, no checkpoints, warden checks closets and blanket piles).

## 7. Scoring and Juice
Report card grade C to S+ from times spotted, noise alerts, completion time, optional bonus loot (Friend's Charger, Leftover Birthday Cake, Confiscated Kettle). Muffled heartbeat fades in as the warden approaches. Relief sigh when you lock Room 104.

## 8. Tech and Assets
Vite, Three.js, Rapier, lil-gui, stats.js.
Textures (public/assets/textures/<name>/color.jpg, normal.jpg, roughness.jpg): ceiling, concrete_floor, painted_wall, rusty_metal, tiles.
Models (public/assets/models): bed, bucket, closet, door, pizza_box, slipper, water_cooler (.glb).
Folders: src/engine, src/systems, src/entities, src/levels, src/ui.

## 9. First Development Task
Playable prototype of Level 1 and Level 2 with first-person touch controls, torch, noise system, warden AI, gadgets, and Win/Caught screens.