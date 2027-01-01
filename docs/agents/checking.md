# Checking a change

Most of the time of a change goes into opening the game and waiting for it, not into the tests. So: as few browsers as can be, and nothing twice.

## What to check with

1. **A number that the ordinary tests can check** (`pnpm test`) is better than a picture. It stays, and it is checked again for nothing.
2. **The comparison**, for whether anything looks otherwise than before. Only what it says differs has to be looked at.
3. **Pictures**, for how something new looks.
4. **A browser of your own** only for what these cannot do. Write in the change why.

All of them need a server with your version: `pnpm dev --port N`, a port of your own.

## Pictures

```bash
node tests/pictures.ts <out dir> seat-3500 type-3500 --port N --times day,night
node tests/pictures.ts <out dir> "19221/2026-12-30@Estoril,left,doors:open" --port N
```

`tests/places.ts` has the names and how any other place is written; `--json FILE` takes a script to run in the page first. One service takes the pictures for all who work on the computer and shares it out fairly. It starts by itself and keeps drives open: the first picture of a drive takes some seconds, the next about one, and a changed file loads it anew. `pictures.json` beside them has the draws, the triangles and what the console said.

The same version gives the same picture, to within a few pixels. Time in the page goes by pictures and not by the clock, so how something moves cannot be seen this way.

## The comparison

```bash
node tests/compare.ts <out dir> --port N                # the whole game, some minutes
node tests/compare.ts <out dir> train-3500 --port N     # only that train was touched
```

It compares with the commit where the branch left `main`, or with `--base REF`, and puts before, after and difference of what is not the same on a sheet. Look at the sheet, not at the pictures.

## Rules

- **Chrome while building, Firefox once at the end** (`--firefox`), on the version with everything joined. Lettering is the exception: look at it in Firefox whenever it changes.
- **What is settled stays settled.** After a merge, check again only what the merge touched.
- **Wait for a command to end.** No `sleep`, no looking whether it is done: these commands end when the work is.
- **Speed is measured alone:** `tests/frame-times.ts` waits for its turn and keeps pictures out meanwhile. For a script of your own: `node tests/pictures.ts --alone "<command>"`.
- **A failure on a busy computer** is run once more alone before anything is made of it.
