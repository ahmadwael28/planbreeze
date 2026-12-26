# Planbreeze: notes for Claude

## Surface takeoff: keep it complete

`src/model/takeoff.ts` measures every room's finished surfaces for buying materials:
- floors, less what's built on them;
- walls up to the ceiling, less openings, plus columns, niches, reveals and boxes;
- ceilings, with gypsum levels, bulkhead sides, coves, pockets, gaps, boxes and beams;
- stair openings (`stairOpenings`: stairs that reach the floor above), off the ceiling below and the floor above, with the gypsum faces round them; `takeoff(floor, below, above)` needs the floors round it;
- stone (place `'stone'`): worktops, vanity and bench tops, niche sills, and the shelves on toilet boxes and half walls. Each piece is counted in its stone (a `WORKTOPS` id, or `SHELF_STONE`), with its front-edge length.

The Summary panel and each room's "Surfaces to finish" are built from it. It measures what the 3D view builds, from the same model helpers: `builtBox` and `halfWallBoxes` in `model/built.ts`, the `ceilingZones`/`bandEdge` functions in `model/lighting.ts`, and `wallBands`. When a 3D shape changes, the takeoff follows it.

**When you add or change anything that changes a surface, update the takeoff in the same change.** This covers anything built, clad in a finish, cut into a wall, standing on the floor or hanging from the ceiling:
- **A new library item** (a `type` in `SYMBOLS`): give it a rule in `RULES`, or list it in `UNTOUCHED` if it does nothing to the surfaces (plain furniture, lights). In development the app logs `takeoff: no rule for …` for any kind in neither.
  - Reuse the existing rules where they fit: `built`, `standing`, `reveals`, `niche`, `hanging`.
  - Something built against a wall and finished like it should go through `builtBox`, so the 3D view clads it and the takeoff counts it from one box.
- **A new ceiling style:** `CEILING_SIDES` is a `Record<CeilingStyle, …>`, so TypeScript asks for its upright faces. Check `ceilingParts` for its levels and the slab that shows.
- **A new room or wall feature** (like shadow gaps, curtain pockets or hidden-light gaps): check `wallTop` (how high walls show), `roomParts` and `ceilingParts`.
- **New item options that change its size or faces** (a style, a mount, a box height): handle them in its rule. Anything new made of stone gets a `stone(…)` part.

Test against hand-worked numbers in `src/model/takeoff.test.ts`, with `takeoff()` on a synthetic floor. A plain 300×200 cm room with 250 cm walls gives 6 m² of floor and ceiling and 25 m² of walls. A new rule or surface gets a case there, worked out by hand rather than copied from what the code gives. The same file fails when a library kind has neither a rule nor a place in `UNTOUCHED`.

## Properties panel: an inspector

Everything's properties are shown as an `Inspector` with `Panel`s (`src/components/Inspector.tsx`). The header holds the name, quick actions and a search through every setting. Each panel folds to a one-line `summary` of its values and remembers open or closed by its `id`.
- **Keep the same order for every item:** Size, then the item's own panels (e.g. `vanity-basin`, `shower-glass`), Options, Style and finish (`look`), Light (`light`), Position (`place`).
- **A new setting** goes in the panel it belongs to; a new group of settings gets its own panel. Either way, its current value goes into that panel's summary. Don't add loose sections.
- **"View in 3D"** is the first thing under the name of anything there's something to see of (`view3d={viewIn3D}`, `src/utils/view3d.ts`). Where it's seen from is worked out in `src/model/itemView.ts`, from the plan: clear floor in its room, in front of it and a little to one side, with nothing between. Something new that's tall, see-through, or bigger than its `height` says may need a word there (`blockOf`, `GLASS`).
- **Reuse panel ids across items** (`size`, `look`, `light`, `place`, `options`), so an open or closed panel stays that way from one item to the next.

## Lengths and room shapes

- **Typed lengths** go through `parseLength(text, units, near)` (`src/model/units.ts`). It reads Arabic digits and units. A plain number is metres or centimetres, whichever is nearer `near`: the field's current value, or the length being drawn. A new length field uses `LengthInput` (which shows how the text reads as it's typed), not a number input.
- **A room's walls can't cross.** `commit` refuses a change that reshapes a room so its walls cross (`crossesItself`), and `healDrag` takes such a drag back. New rooms are checked where they're made: drawing (`finishPolygon`), dividing (`dividePoints`), importing. Check any new way of making rooms the same way.

## Plans in storage: never lose one

Plans live in IndexedDB, reached only through `src/store/storage.ts`; backups are in `src/store/backup.ts`.
- **Storage is asynchronous and takes one thing at a time.** Every function in `storage.ts` returns a promise, and they run in the order they're called, so a save asked for before a delete is made first. `await` one wherever what comes next depends on it (before a reload or a navigation, and always for a read). Never touch the database or the `fp.project.*` keys directly.
- **Images are stored once**, as files keyed by their content (`storage-idb.ts`). A stored plan refers to them (`ref:<key>`), and an image goes only when no plan or deleted plan uses it (left out of a plan, at the second start that finds it unused). A new kind of image in a plan (a data URL anywhere besides `images[].src` and `underlay.src`) goes into `mapImages` there, or it stays inside the plan.
- **Plans move across by themselves.** Each start moves any plan left in localStorage (by older versions, or a tab of one still open) into IndexedDB, one at a time. A key is removed only once IndexedDB has it, and only if nothing changed it meanwhile; one that can't be moved stays for the next start.
- **Two different copies of a plan are both kept** (`adopt`): the newer is the plan, the other goes to Recently deleted as another version (`other`), under an id of its own, as the user's own plan. A copy of a plan deleted since is kept there too. Never let one copy overwrite another unless it's the same save, or was made from it (a note's `base`). The start says how many versions it kept (`versionsKeptApart`), and making room never drops them. Where IndexedDB can't be opened, `storage-local.ts` keeps plans in localStorage, the way it always did.
- **Leaving the page** (`saveOnLeave`) also notes the plan in localStorage at once, its images by reference only where its own stored copy has them, with the stored copy it was made from (`base`). The next start brings the note in like any other copy.
- **Deleting a plan** goes through `trashProject` (kept in Recently deleted for 30 days). `deleteProject` is only for leaving someone else's shared plan.
- **Storing a plan that isn't opened** (restoring, importing many) uses `storeProject`. **Opening a plan** goes through `useEditor.getState().loadProject`, which lets a plan deleted earlier in the session be saved again, and brings it up to date (`upgrade`).
- **Changing what's saved** (a field renamed or moved, a style that's become an option, items that now sit elsewhere) means older plans need a step. Add it to `STEPS` in `src/model/migrate.ts`, raise `SCHEMA_VERSION` in `model/project.ts` by one, and test it in `migrate.test.ts` with a plan as the older version saved it. Each step runs once per plan, whichever way the plan is opened. Don't add fix-ups to `loadProject` itself.
- **Writes that can fill the browser** go through `makeRoom` (`writeRoomy` in the localStorage fallback). It drops the longest-deleted plans in the same transaction as the write, only as many as it takes; a write that still fails changes nothing, so they're all still there.
- **Parts of the UI** sit inside an `ErrorBoundary` (`src/components/ErrorBoundary.tsx`): the plan, the 3D view and the panel, each with a way on. Every dialog is wrapped in a `DialogGuard` in `App.tsx`. A new dialog gets one too.

## The 3D view: keep it quick

What `buildScene.ts` builds isn't what's drawn. The view stays smooth because the work is done once and kept, so new things have to fit in with that:
- **What's drawn is a merged copy** (`drawn.ts`): each room's meshes poured together by material, their corners shared; colors and what glows (a lamp's glass, switched on or off) go with the corners. A room where nothing changed keeps its copy through an edit. Something that moves or is shown and hidden by itself has to stay `loose` there, as doors do (`userData.door`). After moving or hiding something in the built scene, tell the stage: `partsMoving` (as it moves), `partsMoved`, `partsShown` or `shadowsDirty`.
- **Only the rooms in view are drawn** (`inView.ts`): those in line with the camera through `doorways.ts`' openings, or with a mirror. A mesh is in the room its own origin is in, and one at the plan's origin counts as outside: something merged for a whole room is `rooted` in it (`buildScene.ts`), or it goes missing, or takes the wrong room's light.
- **Walking through a door changes nothing at once.** A doorway is as deep as its wall and in no room's outline: the camera's still in the room it came from there (`roomStoodIn` in `inView.ts`), as being outside takes the roof off and starts all the light again. What's seen mustn't go by the room the camera's in: colors are balanced to the rooms that fill the picture (`filledBy`), and each room reflects its own (`roomEnv` in `roomLight.ts`), kept up to date as the light changes.
- **Lamps aren't three.js lights** (`lamps.ts`): each room's are a row of one table, and a surface's shader goes over those that reach its half-meter cell (`lampGrid.ts`). So a switch changes numbers, never a shader, and fifty lamps cost little more than a few. A new fixture uses `spotLight`, `pointLight` or `stripLight` (`lighting3d.ts`; `CabinetLeds.strips` for a cabinet's): anything long is a strip, never a spot or a row of points, or it reflects as a round one. Its glass is marked `userData.lamp`, so its light isn't counted twice. In shaders, read a shadow map with `textureGrad`, not `textureLod`, and never leave a shadow sampler empty (`noShadows`), the sun's by night included: nothing that uses it would be drawn. What's sized in pixels goes by what it's drawn to (`getRenderTarget`): the exposure is read from a tiny picture.
- **Light is baked from a simplified copy** (`bounce.ts`, `roomLight.ts`), a few probes a frame. Anything that changes the light goes through the stage's `lightChanged`, or rooms keep the old light. It starts from an estimate of what's left (`Lamps.left`: lamps, windows, doorways, the roof and whether it's hidden), after every change and every new scene: one that's too bright takes many rounds to go, and rooms are seen darkening.
- **With every light off, what's seen is daylight**, in at the windows and no other way: the roof's on whenever the camera's inside, after an edit too (`Stage.roof`), and the exposure only makes up for so much (`DARKEST` in `film.ts`). At night there's next to none (`sky.ts`), so rooms are black. A new lamp is in the lighting panel, by its switch or under "Lights without a switch".
- **Each side of a door takes the light of the room it faces** (`sides.ts`): its leaves are drawn in two parts, one for each room, and `Drawn.face` changes them over as it opens. A new kind of door marks its leaves `userData.door` and a panel that stays still `fixedPanel()` (`furniture.ts`), and anything added to a door's face goes through `onSide`. Both parts use one shader: only the numbers differ.
- **An open door and a curtain can't be in the same place** (`model/curtains.ts`). While a door stands open through a curtain or blind, that's drawn clear of its leaf (`openNow` gives 2: past open); drawing it over the door shuts the door first, and a door behind one that starts drawn starts shut. How open a part is comes from `openNow`, never from `doorsClosed` alone.
- **The lighting panel lists switches by room** (`LightGroups.tsx`, `switchesByRoom` in `model/switches.ts`), each room a fold with a switch for all of it; lights with no switch have a fold of their own.
- **Models are kept between builds** (`modelStore.ts`) under a key holding everything they're made from. A new option that changes a model must be in the item it's keyed by. Where the item stands isn't part of the key, so moving it keeps its model; one made by where it stands must read `x`, `y` and `rotation` from the item it's handed. One fitted to what's round it must read that from the lists it's handed: what it looked at there is noted (`looked.ts`), and it's made afresh only when that changes. What's built of a whole floor (its walls, its ceilings) is kept the same way, through `ModelStore.part`. The fixtures' shapes are kept too (`ModelStore.shape`: `boxOf`, `cylinderOf` and so on in `lighting3d.ts`), shared by all that are alike. Never change a kept model's or shape's geometry in place.
- **An edit redoes only what it changed**, about 0.12 s of work in a real home. Keep it so: the light's copy (`bounce.ts`) says which rooms are different, and only those have their light taken again (`invalidate`'s `only`); lamps are worked out again only if something that gives light changed (`Stage.litBy`). It all goes by what's the same object as before, so a change made through `commit` must leave the rest of the plan alone.
- **Any color picker is a `ColorInput`** (`src/components/ColorInput.tsx`), never a bare `<input type="color">`: dragging about in one sends a color for every move, and each would build the scene again, one after another, long after letting go.
- **People are sculpted** (`person.ts`, from the soft shapes in `sculpt.ts`), an adult's measures scaled to who it is. A shape is kept by everything in `Figure`; colors aren't in it, so changing one doesn't sculpt again. What's the same on everyone (faces, hair, shoes, hands) is made `once`.
- **Textures are drawn by workers** (`drawTextures.ts`, `textures.worker.ts`). To use one at another size or turn, take `copyOf` it (`surfaces.ts`), not `.clone()` with `needsUpdate`, which sends the picture to the graphics chip again.
- **The upper three qualities share their shaders** (`quality.ts`, which has a test for it). A new material flag, light count or define that differs between them means seconds of compiling at each change.
- **Take the old scene apart only after the stage has the new one** (`setContent`): the new one takes over what it can.
- **The pointer and the camera mustn't re-render `Viewer3D`.** What changes as you walk (the door hint) lives in a small store with a component of its own.

## Tests and checks: nothing deploys without them

`npm test` runs the Vitest tests (`src/**/*.test.ts`, in Node). They cover the takeoff, lengths, plan upgrades, dividing and healing rooms through the editor, the Arabic, and storage (`storage.test.ts`, on fake-indexeddb: the move across, images stored once, the trash, the notes). Before every deploy, `.github/workflows/checks.yml` runs `npm run lint`, `npm run typecheck` and `npm test`; `deploy.yml` builds only once they pass, and pull requests run the same checks. Run all three before committing.
- **Model code stays testable in Node:** no `window`, `document` or `localStorage` when a module loads, only inside functions, and guarded.
- **The Arabic test** (`src/i18n/i18n.test.ts`) finds every string in a `t()` call. Names in the app's own lists that are shown through `t()` where they're used are found by the patterns in its `LISTS`; a new list of names like that gets a pattern there. Arabic must keep the English's `{names}`.

## Repo habits

- **Line endings are mixed (LF and CRLF).** Python's text-mode writes on Windows turn LF into CRLF, so edit with the Edit tool or write in binary. Don't run Prettier: the code isn't Prettier-formatted.
- **Every string shown through `t()` needs Arabic**, in `src/i18n/ar/*.ts`. `npm test` lists any that are missing.
