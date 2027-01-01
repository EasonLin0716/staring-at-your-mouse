# staring-at-your-mouse

Stop moving your mouse and a photo appears of someone staring right at it. Move and stop again, and someone else takes over.

On a touchscreen, tap anywhere to place a small cursor. Tap again to see another person looking at it.

Inspired by [Pointer Pointer](https://pointerpointer.com/).

**Live demo: https://easonlin0716.github.io/staring-at-your-mouse/**

## Running it

```sh
npm start        # http://localhost:8123 (needs Python 3)
npm test         # checks coverage at several window sizes, and the photo data
```

It is a static page with no dependencies and no build step, so you can host the folder anywhere that serves static files.
Add `?debug` to the URL to draw the gaze line and its error in degrees.

## How it works

For each photo, `photos.json` records the position of the eyes (`eye`, 0–1), the on-screen gaze direction (`angle`, in degrees: 0 right, 90 down, 180 left, -90 up) and the face height (`face`, as a fraction of the photo height).

When the mouse stops or you lift your finger, `match.js` tries each photo at several zoom levels, both normal and mirrored. It shifts the photo so the gaze passes through the cursor while the photo still covers the window, and keeps the face large and close to the cursor. It then picks at random from the photos whose gaze is within 3° and whose eyes are less than one face height from the cursor. Photos you have not seen yet go first, then the ones you saw longest ago; the history is kept in `localStorage`. In corners and on narrow screens, where few photos qualify, it falls back to the closest matches.

## Adding photos

1. Put a compressed WebP (1600px on the long side) in `photos/`.
2. Add an entry to `photos.json` with the annotation, author, license and source, and list the photo in `CREDITS.md`.
3. Check the gaze direction with `?debug`, then run `npm test` (update the photo count in the test too).

If a photo contains text that looks wrong when mirrored, add `"noflip": true` to its entry.

## Photo licenses

All 600 photos come from Wikimedia Commons and are public domain, CC0 or CC BY. See [CREDITS.md](CREDITS.md) for details.
The photos were resized and compressed. They are cropped when displayed and may be mirrored. The people shown have no connection to this project and do not endorse it.
