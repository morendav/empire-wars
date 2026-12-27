# Empire Wars

A single-player turn-based tactical strategy web game combining *Advance Wars* grid combat clarity with *Age of Empires* resource gathering, dynamic scarcity trading, modular walls, and ancient factions (**Egyptians**, **Greeks**, and **Vikings**).

## Features

- **3 Playable Factions & 7-Turn Commander Powers:**
  - **Egyptians (*Sun Decree*):** Reset all friendly units and towers that have acted so they can act again this turn.
  - **Greeks (*Polis Patronage*):** 50% off (rounded up) all unit and building costs this turn.
  - **Vikings (*Berserker Fury*):** 1.5× damage for all friendly non-ranged (melee) units this turn.
- **Villager Economy & Supply-and-Demand Market:** Harvest non-exhaustible **Wood** (Forests), **Coin** (Gold Mountains), and **Meat** (Orchards & Grain) in clean `+1` increments, construct production buildings in 1 turn, and trade surpluses at dynamic scarcity rates.
- **Tactical Grid Combat & On-Map VFX:** Uniform 10-HP scaling firepower, Armor & terrain cover stars, melee Move-and-Attack with counterattacks vs. ranged Move-or-Fire, Fog of War with Forest stealth, Scout detection, Wagon transports, non-traversable auto-connecting Walls, and procedural 60fps Canvas battle VFX.

## Running Locally & Tests

```bash
# Run automated engine test suite
node --test tests/engine.test.mjs

# Serve static web app locally
python3 -m http.server 8080
```

## License

Copyright (c) 2026 D.Moreno (`morendav`). **All Rights Reserved.**

This repository is source-available for **personal viewing and playing the official hosted game only**. Copying, modifying, redistributing, re-hosting, creating derivative works, or reusing any source code or custom artwork (`assets/`) is strictly prohibited without prior written permission. See [LICENSE](./LICENSE) for full terms.

