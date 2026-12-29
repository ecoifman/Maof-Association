---
name: render-models
description: Use when the maker-rooms tool or its renders need a 3D item that is not in the catalog (machine, stool, lamp, shelf, plant, soft corner), or when asked to find, download, import or replace 3D models (GLB, glTF).
---
# Downloading 3D models for the maker-rooms renders

A script does the mechanical part: search, licence check, download, true size, front direction, small file, catalog entry, credits. You choose what fits the room and look at the result.

Repository: `ecoifman/maof-association`. Everything lands in `admin/makers/models/`. The tool shows these items in step 3, under "מודלים להדמיה", by age.

## Steps

```bash
cd .claude/skills/render-models/scripts && npm ci
node models.mjs search drill press            # one concept per search, in English; try synonyms
node models.mjs add polyhaven old_drill_press --code M01 --name "מקדחת עמוד שולחנית" --height 0.6 \
  --look "a green bench drill press on a birch stand" --ages high --stand 0.8 --mount against-wall
node preview.mjs /tmp/sheet.png               # then open the picture and look at it
node models.mjs check && node ../../../../admin/makers/test/models.test.js
```

1. Check `admin/makers/models/manifest.json` first. Use the next free M code; adding with an existing code replaces that model.
2. On the sheet, the red pole is 1 metre and the green line is the front. Wrong front: `--turn 90|-90|180`. Wrong size: `--height` in metres. Several objects in one file: `--only "<part name>"`. A wrong `--only` or `--glow` prints the names that exist.
3. Put today's version in `admin/makers/version.txt`, or browsers keep the old files.
4. Look at the item in a real room in step 3, from eye level, before you say it works.

## Options for `add` and `import`

| Option | Meaning |
|---|---|
| `--code`, `--name` | Required. M + number; the Hebrew name the client reads |
| `--look` | English words for the AI render prompt. Say colour and material, so the render keeps them |
| `--ages` | `kinder`, `elementary`, `high` (comma separated) or `all` |
| `--mount` | `floor`, `against-wall`, `wall` (with `--z`, bottom height), `ceiling` |
| `--stand 0.8` | Draws a birch stand under a bench-top machine; `--height` stays the machine's own height |
| `--hang 0.5` | Hangs a ceiling item on two cables |
| `--glow <material>` | Makes the lit part of a lamp shine |
| `--height`, `--width`, `--scale` | Resize evenly, metres |
| `--turn`, `--tip` | Rotate around the vertical axis / around the width axis |
| `--seat 0.46` | Seat height |
| `--base` | A table, seat or cubby shelf, which Maof makes itself: shown in the gallery, never picked by the AI designer |
| `--tris`, `--tex` | Lower these when the file is over 900 KB |

## Sources

| Source | Good for | Needs |
|---|---|---|
| `polyhaven` | Realistic tools, metal and wood furniture, lamps, plants. All CC0 | Nothing |
| `sketchfab` | Machines that are missing elsewhere: band saw, table saw, laser cutter | `SKETCHFAB_TOKEN`, host `api.sketchfab.com` |
| `polypizza` | Simple low-poly objects; they look like toys next to realistic ones | `POLY_PIZZA_KEY`, hosts `api.poly.pizza`, `static.poly.pizza` |
| `import <file>` | A GLB the user downloaded or got from a supplier | `--license`, `--author`, `--url` |

Sketchfab search works without a token; its download, and all of Poly Pizza, have not run against the live services yet, so test on one model first. When a host is blocked or a key is missing, say so and offer `import`; keys go in the environment's secrets, never in the chat or the repository.

## Rules

- **Our furniture stays the base** (Eyal, 29.12.2026): tables, benches, chairs and cubby shelves in a design are Maof's own. Models add to them: machines, cabinets, lamps, plants, decor. Mark every downloaded table, seat or cubby shelf `--base`, and place it only when the user asks for that item. The tool already draws a 3D printer cabinet (P1) and birch cabinets (K1, K2).
- **Licence:** only CC0 and CC-BY. The script refuses non-commercial, no-derivatives, share-alike, editorial and unknown licences. For `import`, read the licence on the source page; a file with no clear licence stays out. CC-BY items must be credited wherever the picture is published: see `CREDITS.md`.
- **Price:** a model is a picture, not a product. It enters without a price, and the pricing screen lists it as not counted. Tell the user which items on the design still need a supplier, and never invent a price.
- **Age:** machines are for `high` only. Kindergarten tables are about 50 cm high, elementary about 64 cm.
- **Generated files:** `catalog.js`, `CREDITS.md` and `manifest.json` are written by the script. `node models.mjs remove M07` deletes a model with all its files. A model used in saved rooms disappears from them, so replace it under the same code instead.
