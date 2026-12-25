# #Hexathon2022

**Can one globe show five things at once?** I asked that at the [ECMWF Hackathon 2022: Visualising Meteorological Data](https://events.ecmwf.int/event/305/) and ran out of weekend. This is the globe I had in mind, finished four and a half years later and running on real ECMWF forecasts.

**[Open the globe](https://mwmckenzie.github.io/hexagonal-waves/)** · [Watch the 2022 talk](https://vimeo.com/719601412/4912fa4a10) (16 minutes, live demo and all) · [The story with pictures](https://mwmckenzie.github.io/hexagon-globe/)

![The finished globe: a sea of large and small hexagons in the North Atlantic](docs/2026-hexagons.jpg)

## The idea

| What you see | What it means |
| --- | --- |
| Size of a hexagon | time between waves: the longer, the larger |
| Height | height of the waves |
| Motion | where the waves are going |
| Color | waves higher than a limit you choose turn orange |
| Time | four days back, six days ahead |

In 2022 I called it five-dimensional. It sounds fancier than it is.

## Timeline

| When | What happened |
| --- | --- |
| **Sat 11 June 2022** | The hackathon starts at ECMWF in Reading: 37 people, nine teams, 24 hours. This repository is made that afternoon. First sketch: raised hexagons on a flat map. |
| **Sun 12 June 2022** | Show & Tell. Last one on stage, with a rippling globe live in Unity. |
| **14 June 2022** | The first renders of a hexagon globe, with only the land. |
| **16 and 17 June 2022** | Land and sea together, then the first clip with waves moving across the sea. |
| **19 June 2022** | The size of each hexagon follows a real forecast. Then the project rests. |
| **23 Dec 2026** | The globe runs in a browser, all five things at once, with made-up storms. |
| **25 Dec 2026, midday** | A smoother sea: bevelled edges, and small hexagons that ease into large ones. |
| **25 Dec 2026, afternoon** | Real waves from ECMWF's open data. Then time controls, places to visit, and triangles in six sizes. |

## How the design changed

### 1. A flat sketch

![A flat map of northwest Europe with raised hexagons over the North Sea and the English Channel](docs/2022-sketch.jpg)

Large hexagons for long waves, small ones for short waves, and higher where the sea is higher. Along the coast the hexagons get smaller until they fit. Both rules are still in the finished globe.

The weekend took four tools:

- **Copernicus** for swell period, height and direction, from that same day.
- **ArcGIS Pro** to find where a long wave begins. The data had natural breaks, one for each size of hexagon.
- **Blender** to make hexagon globes, from coarse to very fine, because there was none to put it on.
- **Unity** to make the surface ripple. I looked up how late on Saturday. On Sunday it did, on stage.

### 2. The week after

| First only the land, cut into tiles | A detour: continents that float | Hexagon size follows a forecast |
| --- | --- | --- |
| ![A globe with only the land, cut into large hexagonal tiles](docs/2022-land.jpg) | ![A smooth ocean with continents that float above it](docs/2022-float.jpg) | ![A sea of large and small hexagons in the Pacific](docs/2022-period.jpg) |

The floating continents were pretty, but not the right fit. The third picture was the goal. It was also a still picture: one moment, from one side.

### 3. Boats become pistons

On stage, the hexagons rocked like little boats. I wanted pistons. The finished globe moves like pistons, and the boats are still there under *View > Movement*.

### 4. Edges that behave

Hexagons of different sizes do not fit together exactly, so a moving sea can open holes or push small hexagons through large ones. It took three versions to get this right:

1. Small hexagons copied the surface of the large one next to them. No holes, but they looked glued on.
2. They got their own movement and sat a little lower. That looked like a ditch around every large hexagon.
3. Now they start with the height and rhythm of the large one and ease over to their own with distance.

One rule holds in all of them: a small hexagon never stands above a larger one that it touches.

### 5. Hexagons or triangles?

![The North Atlantic made of triangles in several sizes](docs/2026-triangles.jpg)

I still think hexagons are the bestagons. With triangles, all those sharp points pull my eye to the pattern, and the wave gets lost. But triangles have one advantage: four of them fit exactly into a larger one. The smallest is a sixth of a land hexagon, so the coast fits too. Compare them under *View > Shape*.

## Finishing it

The 2022 version needed four programs and made pictures. The finished one is a web page that draws the globe on your own graphics card and gets its waves from [ECMWF's open data](https://www.ecmwf.int/en/forecasts/datasets/open-data).

- **The waves:** significant height (`swh`), mean period (`mwp`) and mean direction (`mwd`) on a 0.25 degree grid. The past comes from the first hours of each earlier forecast, the future from the newest complete one.
- **No server and no key:** the page can read ECMWF's GRIB2 files itself. The decoder here was compared with ECMWF's own ecCodes on three files, about 40 million values, without a single difference.
- **Always something to see:** published files first, then ECMWF directly, then made-up storms with a clear label.

## Run it

Needs Node 24 or newer.

```sh
npm install
npm run data           # reads the newest forecast (about 100 MB of downloads)
npm run dev
npm test
npm run build
npm run test:browser   # needs Chrome, and data and build first
```

| Folder | What it holds |
| --- | --- |
| `src/lib` | the globe: grids, choice of cells, WebGL2 drawing |
| `src/data` | ECMWF's files: decoder, averages for each hexagon, timeline |
| `src/components`, `src/content.ts` | the page and its texts |
| `docs` | the pictures on this page |

**To publish it from this repository**, set *Settings > Pages > Source* to *GitHub Actions* and add a repository variable `PUBLISH_SITE` with the value `true` (*Settings > Secrets and variables > Actions > Variables*). Then run the workflow *Waves and site*. It fetches a new forecast four times a day.

Development goes on in [mwmckenzie/hexagonal-waves](https://github.com/mwmckenzie/hexagonal-waves).

## Thanks and credits

Thanks to ECMWF and everyone who ran [#VisMetHack](https://github.com/vismethack) for the weekend that started this.

Code: Apache 2.0, see [LICENSE](LICENSE). Contains ECMWF open data, © ECMWF, changed for this globe, used under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); ECMWF is not responsible for this use of it. Earth: NASA Blue Marble. Coastlines: Natural Earth. Fonts: Red Hat Display and Red Hat Text (SIL Open Font License). "Hexagons are the bestagons" is borrowed, with thanks, from [CGP Grey](https://www.youtube.com/watch?v=thOifuHs6eY).

Made for exploring. Please don't navigate by it.
