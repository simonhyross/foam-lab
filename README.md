# The Foam Lab

A tiny 3D pub in a web page. Live at **https://simonhyross.github.io/foam-lab/**

- **The bar**: a 3D pint under a row of brass taps. Tilt the glass, hold the tap, and land the head height the ticket asks for. The beer stays level however you hold the glass, foam settles back into beer, and a tilted glass spills sooner. Serve it, then drink it.
- **Inside the beer**: dive into the pint and slide through the SRM colour scale from pale lager to imperial stout. Darker beer swallows more of the light. Bubbles can be popped.
- **The cellar**: three barrels of imaginary beer at a time. Brew more, or tap one and pour it at the bar.

## Controls

- **Desktop**: drag sideways on the glass (or use the slider or arrow keys) to tilt, hold the tap or `Space` to pour, `Enter` to serve. Click another tap to switch beers before you start pouring.
- **Phone**: press "Tilt with your phone", then roll the phone left to tip the glass (iPhone asks for motion permission first).
- **MacBook lid**: on Macs with a lid angle sensor, run the local helper and tilt the glass by moving the screen:

```sh
pip3 install hidapi
python3 foamlab_hinge.py        # opens http://localhost:8765
python3 foamlab_hinge.py --fake # simulated sensor for testing
```

## How it's put together

Plain HTML, CSS and JavaScript modules. No build step and no image files, every texture is painted at load. Because it uses modules, open it through a web server (GitHub Pages, the helper above, or `python3 -m http.server`), not by double-clicking the file.

- `js/game.js` pour rules and scoring, `js/beer.js` styles, colours and the keg generator
- `js/bar.js`, `js/dive.js`, `js/cellar.js` the three rooms, `js/pint.js` the glass and liquid
- `js/film.js` the camera look: lens blur behind the subject, reflections on the bar, glow, colour grade. Slow machines drop to a lighter version on their own
- `js/main.js` controls, room changes and the render loop
- `vendor/` [three.js](https://threejs.org) 0.187.0, minified
- `classic.html` the original flat version, also the fallback when a browser has no WebGL
