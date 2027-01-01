# Checking a change

What takes time is opening the game and waiting for it, not the tests. So open as few browsers as you can, and check nothing twice.

## What to check with

1. **A number that the ordinary tests can check** (`pnpm test`). It is better than a picture: from then on it is checked every time, at no cost.
2. **The comparison**, to see whether anything looks different from before. Look only at what it says differs.
3. **Pictures**, to see how something new looks.
4. **A browser of your own** only for what these cannot do, such as how something moves or how fast it is.

2 and 3 need a server with your version, on a port of your own: `pnpm dev --port N`.

## Pictures

```bash
node tests/pictures.ts <out dir> seat-3500 type-3500 --port N --times day,night
node tests/pictures.ts <out dir> "19221/2026-12-30@Estoril,left,doors:open" --port N
```

`tests/places.ts` has the names of places, and says how to write any other. With `--json FILE` a script can run in the page first. One service takes the pictures for everybody on the computer. It starts by itself and keeps drives open: the first picture of a drive takes 5 to 15 seconds, the next about one. When a file of the game changes, it opens the drive again. `pictures.json` has the draws, the triangles and the complaints of the console for each picture.

Two visits to one version give the same picture, but for a few single pixels. For that, time in the page goes by pictures and not by the clock.

## The comparison

```bash
node tests/compare.ts <out dir> --port N                # the whole game, some minutes
node tests/compare.ts <out dir> train-3500 --port N     # only that train was touched
```

It compares with the commit where the branch left `main`, or with `--base REF`. What differs is put on a sheet: before, after and difference. Look at the sheet, not at the single pictures.

## Rules

- **Chrome while building, Firefox once at the end** (`--firefox`), on the version with everything joined. Lettering is the exception: look at it in Firefox whenever it changes.
- **What a comparison or a test has settled is not checked again** after a merge, unless the merge touched it.
- **Wait for a command to end.** Do not poll and do not `sleep`: these commands end when the pictures are there.
- **Measure speed alone.** `tests/frame-times.ts` waits for its turn and keeps pictures out meanwhile. For a script of your own, use `node tests/pictures.ts --alone "<command>"`.
