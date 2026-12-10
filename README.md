# HexRide: nearest-driver matching with H3

## Requirements
Node.js 18 or newer, and Docker Desktop (running) for Redis and MongoDB.

## First-time setup (from the hexride folder)
    docker run -d --name hexride-redis -p 6379:6379 redis:7
    docker run -d --name hexride-mongo -p 27017:27017 mongo:7
    cd server
    npm install
    cd ../client
    npm install

If Redis or MongoDB is already installed and running, skip its docker command.

## Run (three terminals, each opened in the hexride folder)
    Terminal 1:  cd server   then   npm run sim    (wait for "Updated in ... ms")
    Terminal 2:  cd server   then   npm start
    Terminal 3:  cd client   then   npm run dev    (open http://localhost:5173)

## Next time
    docker start hexride-redis hexride-mongo
then run the three terminals again.

## Benchmark (can take a few minutes)
    cd server
    npm run bench

## Troubleshooting
- ECONNREFUSED 6379: Redis is not running. `docker start hexride-redis`
- ECONNREFUSED 27017: MongoDB is not running. `docker start hexride-mongo`
- "port is already allocated": that database is already running, so skip that container.
- "npm.ps1 cannot be loaded" (Windows PowerShell): use Command Prompt instead.

## How it works
1. Redis holds each driver (hash `d:id`) and a set of driver ids per H3 resolution 9 cell (`c:cell`).
2. The simulator moves every driver and changes cell sets only when a driver crosses a hexagon.
3. A query expands ring by ring until the k-th distance is within the covered radius.
4. Booking claims a driver atomically (`SADD busy`), and that driver then drives to the pickup.

## Why step 3 matters (the PDF exercise)
Cells: W(0,0), X(0,0), Y(1,0), Z(1,1), Q(2,0). Query (4,4) is in cell (0,0).
Stopping at "2 candidates" gives [X, W]. But Y (3.61) is closer than W (4.24), so the correct answer is [X, Y].

## Interview notes
- Cells too large: many drivers per cell, close to a linear scan. Too small: many empty rings.
- Clustering: one cell holds most drivers. Use a finer resolution there (H3 is hierarchical).

## Resume bullet (fill in from your benchmark)
Built a nearest-driver dispatch engine with an H3 hexagonal index in Node.js, cutting k-NN query latency by X% versus brute force across N simulated drivers.
Percentage = (1 - grid ms / linear ms) * 100
