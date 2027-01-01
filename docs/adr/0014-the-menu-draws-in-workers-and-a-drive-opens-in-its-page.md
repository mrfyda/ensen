# The menu draws in workers, and a drive opens in the menu's page

**Status: accepted** (ensen#30). It amends ADR-0010: the shell is no longer a list of lines.

The menu is four words (Drive, Watch, Cab rides, Depot) over what they are about: a train in the
game's own world, or a map from the globe down to a train. Both cost seconds to make and a good
part of a picture's time to draw. Two decisions keep them out of the Player's way.

## 1. What stands behind the words is drawn in workers

The map has one worker. Every train behind the words has one of its own, which runs the same world
as a drive. The page has only the words, the keys and two or three canvases that it has handed over.

- **No key waits longer than 50 ms for its answer.** `tests/menu.ts` walks through every screen by
  its keys and fails where one does. With the world on the page's own thread a key waited up to 1 s;
  with it in workers the longest took 39 to 41 ms, in Chrome and in Firefox.
- **To let go of a train is to end its worker.** Nothing of its world has to be taken apart, and
  nothing of it stays.
- **`src/route` does not know that it runs in a worker.** `src/shell/page-stand-in.ts` gives it the
  few things of a page that it asks for. It has three doors for the menu: a canvas to draw on, a
  camera held from outside (`renderPosed`), and a drive that throws where the page of a drive would
  say what is wrong (`timetabledDrive`).
- **There is no picture before the first one of the world.** Home begins as words in the dark, with a
  hairline of how far the world has come, and then the light comes up. Any train of the country can
  so stand there: pictures made beforehand would have been one for each place and light, and each
  of them old with the next change to a model or a station.

## 2. A drive opens in the menu's page

To start a drive, the menu changes the address to that of the drive, puts the elements and styles of
`route.html` into its own page and loads `route-page.ts` there (`src/shell/to-the-cab.ts`). What was
behind the words goes on moving over the real loading: the camera goes along the train, on the side
of its platform, to the cab's window, or the map goes down to where the drive begins. The menu goes
when the drive can be seen.

- **The train waits for who walks to it**, as the drive begins with it at its platform. By the hour
  alone it would leave while one chooses it or walks.
- **The walk goes by what has been loaded**, and is at the window about when the drive is there. If
  the drive is not, one steps in and it gets dark, with the thin line of the wait over it. The worker
  draws the dark as well: the page is too busy then to do it in time.

- `route.html` is still a page of its own, for an address that is opened, kept or sent. If a drive
  does not open in the menu's page, the browser loads that page.
- **Out of a drive the browser loads a page**: the menu, at the address in `back`. A page has had at
  most one drive in it. So a drive never has to clear up after itself, and the back button of the
  browser loads the page anew as well.
- The menu and a drive have one document between them for a while. What the menu styles is under
  `#menu`.
- **The Service debrief is a screen of the menu in the page of the drive**: the menu's frame, styles
  and list, before the train where it stands. It is loaded once the train is on its way to the last
  station, so a drive does not wait for it, and the menu's styles may be there while one drives.

- **The settings lie over the screen that is on**, which stays as it is under them, with its train or
  its map. They have no address: one comes back from them to the same place. Over a drive they
  are loaded when they are asked for, in the menu's frame like the debrief.

## Alternatives considered

- **The world on the page's own thread**, in a frame of its own. Tried, and rejected for the keys:
  shaders and textures cannot be cut into pieces of 50 ms. A drive draws on the page all the same,
  for nobody chooses anything while it loads.
- **One worker for every train, with one renderer lent from world to world.** It keeps the shaders
  on the graphics card. Rejected: each world would have to be taken apart by hand, and what was
  forgotten would stay.
- **A page of its own for the drive, with pictures of the way in put by for it.** Rejected: the
  browser ends the menu's page first, so there is a black page between the two, and pictures do not
  go on moving.
- **To hand the world behind the words over to the drive.** Not possible as it is: it lives in a
  worker, and a drive draws on the page. The same world is made twice, once for each.

## Consequences

- While a drive loads two worlds are drawn on one graphics card. The menu's is drawn with fewer
  pictures then in Firefox, and not at all once it is dark. From Home a drive can be seen as soon as
  from its own address in Chrome (3.0 to 3.2 s), and up to 0.3 s later in Firefox (4.0 to 5.0 s).
- What `src/route` uses of a page has to be in `page-stand-in.ts` too. No type tells of it: the
  browser check does.
- Firefox decodes `createImageBitmap(blob)` of a worker on the page's thread, which held the keys
  for a third of a second. `src/shell/decoding.ts` goes round that, and can go when Firefox does not.
- The Depot is no train picker (ADR-0011): a Unit leads to the next Service that it runs.
