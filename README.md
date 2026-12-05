# GardenDesigner

A simple browser app for planning a garden layout to scale. It's a single file, `index.html`, with no install or build step.

## Use it

Open `index.html` in a browser.

- **Edit areas:** change the width, depth, X and Y boxes in the side panel (all in metres), or drag areas on the plan. Drag the corner handle of a selected area to resize it. Moves and resizes snap to 5 cm.
- **Add areas:** click **+ Add area**. Each area can be duplicated, rotated, deleted, recoloured and given notes.
- **Locking:** the overall plot is fixed at **5.5 × 14.5 m**, and nothing can be moved or resized outside it. Areas marked 🔒 (the conservatory, by default) can't be moved or resized. Use the Lock button on any area to lock or unlock it.
- **Saving:** changes save automatically in your browser. **Save JSON** and **Load JSON** export and import a layout file. **Export PNG** saves an image. **Reset** goes back to the starting layout.

## 3D view

Click **🧊 3D view** to see the current plan in 3D.

- **Orbit view:** drag to rotate, scroll or pinch to zoom, right-drag to pan.
- **🚶 Walk around:** walk through the garden at eye height (1.7 m). Drag to look, and use W A S D or the arrow keys to move (hold Shift to go faster). On a touchscreen, use the on-screen arrows.
- **Labels and roofs:** buildings have see-through walls so you can look inside. Show or hide roofs and labels with the buttons.
- **Surroundings:** your house is in a terrace of four, with two neighbours to the left and one to the right as seen from the garden, plus their gardens, so their shadows show. All the houses are the same size, and the neighbour on the right has a conservatory. It starts right next to yours, 10 cm across the fence. Drag it on the 2D plan to move it, and set its width and depth in the side panel.
- **Neighbour's tree:** the 2D plan shows the right-hand neighbour's garden, their conservatory and their tree. Drag the tree to where it really is (its trunk stays in their garden, but its crown can overhang your fence) and set its height in the side panel. It appears in 3D with its shadow. The tree is saved in your browser with the compass and location, not in layout files, so it stays put when you load a different layout. The house is modelled from the ground-floor plan: 7.55 m deep, with the hall/stairs strip set back 1.7 m at the front. It has two storeys and a pitched roof (heights are estimates). There are 1.8 m fences down both long sides and a 1.45 m (shoulder-high) stone wall across the far end. Their sizes are set in `BOUNDARY` and `TERRACE` in `index.html`.

### Compass and sun

- **🧭 Garden faces:** the slider at the top of the side panel sets the compass direction from the house towards the end wall. The compass rose on the 2D plan and on the ground in 3D turns to match.
- **☀️ Sun panel (3D view):** pick a date and drag the time slider. The sun's position comes from the date, time and location using the NOAA solar-position equations. The sky, light and shadows change through sunrise, day, sunset and night.
- **Season buttons:** the view opens on midsummer around midday. ☀️ Midsummer, 🌱 Equinox and ❄️ Midwinter jump to midday on those dates, and Today uses today's date.
- **▶ Play day:** runs the day cycle (adjust Speed), starting just before sunrise. **Sunrise**, **Midday** and **Sunset** jump to those times. The panel shows that day's sunrise, sunset and the sun's highest angle.
- **Location:** defaults to Edinburgh (lat 55.97, lon −3.27, rounded). Type your exact location, or press **📍 Mine** (needs location permission, works when the page is served over https, e.g. GitHub Pages). Times use your device's time zone, so British Summer Time is handled automatically.

The facing and location are saved in your browser.

Each area has a **3D type** and **Height** in the side panel. Both are worked out from the area's name unless you set them:

| 3D type | Drawn as | Default height |
|---|---|---|
| Surface (patio, grass, path…) | Flat ground | 3 cm |
| Building (shed, conservatory…) | See-through walls, floor, optional roof | 2.5 m (conservatory 2.7 m) |
| Object (platform, workbench, rack, steps…) | Solid block (steps are drawn as steps; a platform gets a barbell for scale) | Depends on the object |
| Trees | Ground plus about one tree per 5 m² (and a bench if the name includes "bench") | 4 m |

The whole app is the single file `index.html`. Three.js 0.147 is included in `vendor/` (MIT licence) for the 3D view, so it works offline and opens straight from your computer without a web server. If `index.html` is used without the `vendor` folder, the 2D plan still works and the 3D view loads Three.js from the internet instead.

## Layouts

| File | What it is |
|---|---|
| `garden-layout.png` | The garden as it is now: conservatory, to gate, decking and garden |
| `terrace-midsummer.png` | The proposal in its terrace on a June evening in Edinburgh, with the neighbour's conservatory and tree |
| `sun-day-cycle.png` | The proposal on 21 June at 07:00, 13:00, 20:30 and 23:00 (garden facing SSW) |
| `proposal-3d.png`, `proposal-3d-walk.png` | The proposal in the 3D view: from above, and walking through the shed |
| `proposal-shed.json` / `proposal-shed.png` | Proposed plan: decking replaced by a BBQ patio, a 4.5 × 4 m shed with a lifting platform and workbench, grass, and the sunny area with trees and bench |

To open the proposal, click **Load JSON** in the app and choose `proposal-shed.json`.

## Current measurements (width × length)

| Area | Size |
|---|---|
| Conservatory (back door 50 cm off the floor) | 4 × 3 m |
| To gate | 1.5 × 3 m |
| Decking | 5.5 × 4 m |
| Garden | 5.5 × 7.5 m |
