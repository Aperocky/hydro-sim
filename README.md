# HydroSim

[![HydroSim landscape with wetlands, woodland, and a river canyon](images/hydrosim-overview.png)](images/hydrosim-overview.png)

HydroSim is a hydrology and biome simulator - it's not just a terrain generator. Water will shape the terrain over hundreds or thousands of years and carry sediment to create flat plains and support massive forests - Until the climate changes! Zoom in for a beautiful journey through time and space.

[Open HydroSim in a desktop browser](https://aperocky.com/projects/hydrosim/).

## Explore the map

**A century of change.** The same watershed at year 150 and year 250, with the valley carved deeper.

[![Watershed at year 150 with the Inspector showing a lake tile](images/watershed-year-150.png)](images/watershed-year-150.png)
[![The same watershed at year 250 with the pinned tile now woodland](images/watershed-year-250.png)](images/watershed-year-250.png)

**River canyon.** Zoom in to see the details

[![A river running between cliff ledges and patches of woodland](images/river-canyon.png)](images/river-canyon.png)

**Delta channels.** Follow the river as it creates a delta

[![Branching channels spread across a delta dotted with vegetation](images/delta-channels.png)](images/delta-channels.png)

**Forested shoreline.** On the other side of the map, a dense forest into a quiet lake.

[![Streams weave through dense forest along a shoreline](images/forested-shoreline.png)](images/forested-shoreline.png)

**Other modes** The map has other modes - shown here are altitude ith precipitation overlay.

[![Altitude map with the Precipitation overlay and a visible river network](images/altitude-and-precipitation.png)](images/altitude-and-precipitation.png)

## Run locally

Run these commands from the repository root with Node.js, npm, Make, and Python 3 installed.

```sh
npm ci
make tsc
python3 -m http.server 8000 --bind 127.0.0.1 --directory output
```

Open the local simulator. After changing TypeScript, run `make tsc` again and refresh. [Local simulator](http://127.0.0.1:8000/)

Run the tests with `make test`.
