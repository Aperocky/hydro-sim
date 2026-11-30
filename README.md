# HydroSim

HydroSim is a browser-based landscape simulator inspired by digging channels, pits, and dams in wet sand. Watch rivers carve valleys, lakes fill and spill, and sediment build deltas across a generated landscape.

[Open HydroSim in a desktop browser](https://aperocky.com/projects/hydrosim/).

## Explore the map

- **Next year** and **Decade** advance time. **Regenerate** starts a new landscape.
- Drag to pan and zoom in for a detailed view of terrain, vegetation, and rivers. Use **Map** and **Overlay** to explore altitude, biomes, drainage basins, and more.
- Under **Tools**, use **God mode** to edit local rainfall or elevation, or **Climate Change** to change conditions across the map.

## How water shapes the terrain

Rivers carrying at least 100 million m³ per year can split between their two lowest downhill exits. Bed buildup can make a split easier. Equal exits divide the flow evenly, and the lower exit takes 90% at the largest allowed elevation gap. [River routing code](src/main/sim/util/riverRouting.ts)

Lakes overflow through spillways. Sediment can raise a channel bed by up to 1 m per year after erosion. At a lake mouth, delta deposits can reach 1 m above the water at the entry tile. The ceiling drops 0.3 m with every submerged tile the sediment travels. [Erosion and deposition code](src/main/sim/util/erosion.ts)

## Run locally

Run these commands from the repository root with Node.js, npm, Make, and Python 3 installed.

```sh
npm ci
make tsc
python3 -m http.server 8000 --bind 127.0.0.1 --directory output
```

Open the local simulator. After changing TypeScript, run `make tsc` again and refresh. [Local simulator](http://127.0.0.1:8000/)

Run the tests with `make test`.
