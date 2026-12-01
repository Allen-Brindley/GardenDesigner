# GardenDesigner

A simple browser app for planning a garden layout to scale. It's a single file, `index.html`, with no install or build step.

## Use it

Open `index.html` in a browser.

- **Edit areas:** change the width, depth, X and Y boxes in the side panel (all in metres), or drag areas on the plan. Drag the corner handle of a selected area to resize it. Moves and resizes snap to 5 cm.
- **Add areas:** click **+ Add area**. Each area can be duplicated, rotated, deleted, recoloured and given notes.
- **Locking:** the overall plot is fixed at **5.5 × 14.5 m**, and nothing can be moved or resized outside it. Areas marked 🔒 (the conservatory, by default) can't be moved or resized. Use the Lock button on any area to lock or unlock it.
- **Saving:** changes save automatically in your browser. **Save JSON** and **Load JSON** export and import a layout file. **Export PNG** saves an image. **Reset** goes back to the starting layout.

## Layouts

| File | What it is |
|---|---|
| `garden-layout.png` | The garden as it is now: conservatory, to gate, decking and garden |
| `proposal-shed.json` / `proposal-shed.png` | Proposed plan: decking replaced by a BBQ patio, a 4.5 × 4 m shed with a lifting platform and workbench, grass, and the sunny area with trees and bench |

To open the proposal, click **Load JSON** in the app and choose `proposal-shed.json`.

## Current measurements (width × length)

| Area | Size |
|---|---|
| Conservatory (back door 50 cm off the floor) | 4 × 3 m |
| To gate | 1.5 × 3 m |
| Decking | 5.5 × 4 m |
| Garden | 5.5 × 7.5 m |
