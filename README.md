# Fairway Lab: golf shot tracker

A shot-by-shot golf tracker on satellite maps. Tap where each shot finished on an aerial view of the hole and get strokes gained after every shot, your miss patterns, and a practice plan built from your own rounds.

It's a static web app (plain HTML, CSS and JavaScript, no build step, no account, no API keys).

## What it does

- **Satellite view of every hole**, rotated so the tee is at the bottom and the green at the top. Imagery: Esri World Imagery (default), Esri Clarity, or USGS (US only). A menu button opens the same spot in Google Maps or Google Earth.
- **Course maps from OpenStreetMap**: your saved courses open instantly; "Courses near me" starts by itself once location is allowed and shows results from two sources as they arrive; or search by name, or pan the map to a course. Hole routing, greens, fairways, bunkers and water load automatically where they're mapped. Holes that aren't mapped take two taps (tee, then green) the first time and are saved for next time.
- **Drag the ball to place each shot**: a yellow ball sits where your shot probably went (your usual drive, near the green on approaches, or your GPS spot). Drag it, or tap the map to move it, and its label shows the shot's yards, the lie and the distance left. Tap **Set ball** to save. Distance rings every 50, 25 or 10 yards fan out from your ball, so a 300-yard drive is easy to put on the 300 ring.
- **Rangefinder like a GPS golf app**: front, pin and back of the green on the left of the map, bunker and water labels with yards to reach and to carry, and a measuring tool.
- **Live GPS** (the target button): a blue dot shows where you are, yardages are measured from you, and the ball follows you, so you can walk to your ball and tap Set ball. Short signal drop-outs are ignored. The screen stays on while you play.
- **One-tap clubs**: tap the club for each shot; after a few rounds you get suggestions from your own average distances.
- **Quick navigation**: tap the hole number to jump to any hole and see your score on each.
- **Other entry**: buttons for OB/lost (stroke and distance), chip-ins and penalties. Every marker can be dragged to fix it later, with a live yardage while you drag.
- **Feedback at each step**:
  - after every shot: strokes gained for that shot
  - after every hole: score, strokes gained by category and one coaching tip about the costliest (or best) shot
  - after every round: scorecard, where the strokes went compared with your own average, and what to work on
- **Stats across rounds**: strokes gained off the tee, approach, around the green and putting; a ranked practice plan with drills for your three biggest leaks; an approach miss chart (short/long/left/right); your tee-shot dispersion pattern; putting make rates against tour players; and a round-by-round trend.
- **Course management**: once you have 5+ tee shots logged, the hole map shows the area where 80% of your drives finish, so you can pick a line and club that keeps your whole pattern out of trouble.

Strokes gained uses an approximate PGA Tour baseline (after Mark Broadie's published tables). Negative numbers are normal for amateurs: the useful parts are the trend and which category costs the most.

## Running it

Host the folder anywhere that serves static files, for example GitHub Pages (Settings > Pages > deploy from branch). HTTPS is needed for GPS on a phone, and some browsers block course search when `index.html` is opened straight from disk. On your phone, open the page and add it to your home screen.

To try it locally, run `python3 -m http.server` in this folder and open http://localhost:8000.

Course data comes from the free public Overpass API. If it's busy, wait a minute and try again: the app also tries two mirror servers.

Data is kept in the browser's local storage. Use **Export backup** on the Rounds tab to save a JSON file, and **Import backup** to move it to another device.

## Files

- `index.html`: page shell
- `styles.css`: styles
- `js/geo.js`: distance, bearing and point-in-polygon helpers
- `js/sg.js`: strokes gained baseline, hole analysis, tips, stats and practice plan
- `js/course.js`: OpenStreetMap course search and loading (Nominatim and Overpass)
- `js/app.js`: map, shot entry and screens

## Credits

Map library: [MapLibre GL JS](https://maplibre.org). Course data: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Imagery: Esri, Maxar, Earthstar Geographics; USGS.
