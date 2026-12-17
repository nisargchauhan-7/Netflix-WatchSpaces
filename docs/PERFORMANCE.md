# Performance measurements

Measured with `npm run loadtest -- 49` (script: `server/scripts/loadtest.js`, raw numbers in `perf-results.json`): **one host plus 49 simulated participants = a full 50-person room**, the PRD's design capacity.

**Environment:** one machine, server and clients in the same process tree, in-memory store, no LLM. Network latency is therefore near zero, so these numbers are a best-case floor, not a WAN result. **Re-run on your own machine (and against MongoDB) and replace the table with your numbers.**

| Dimension (PRD 1.3 / 10.2) | Target | Measured (49 participants + host) |
| --- | --- | --- |
| Room join success rate | > 99 % | 100 % (50 of 50 joins returned a playable snapshot) |
| Playback fan-out, host action to every client | < 500 ms | p50 2 ms · p95 4 ms · max 5 ms (980 deliveries) |
| Sync drift as computed by the server from client reports (latency-compensated) | < 100 ms good, < 250 ms ceiling | p50 2 ms · p95 8 ms · max 22 ms (735 reports) |
| AI answer latency (extractive path, no LLM) | < 3 s P95 | p50 27 ms · p95 36 ms (245 questions, 49 clients asking in parallel) |
| API latency, non-AI endpoints | < 200 ms P95 | p50 1 ms · p95 2 ms (150 requests) |

## What these numbers do not show
- Real browser playback drift over a real network. In the two-browser end-to-end run the players differed by 4 ms after 4.5 s of playback and the viewer's drift readout showed −14 ms (localhost).
- AI latency with a hosted LLM: it adds the model round trip, bounded by a 2.4 s timeout that falls back to the extractive answer.
- Behaviour with MongoDB in the loop (the in-memory store has no disk or network cost).

## Recommender (offline evaluation, PRD KPI: Precision@5 ≥ 0.6)
`npm run eval` reports two protocols over the generated dataset (80 synthetic users, 125 titles: 121 real film, series, anime and cartoon names plus the 4 playable entries):

| Model | A: held-out generated set (PRD protocol) | B: leave-out split of training data (stricter) |
| --- | --- | --- |
| content-only | 0.260 | 0.263 |
| collaborative-only | 0.263 | 0.221 |
| **hybrid, default (0.7 content / 0.3 collaborative)** | **0.287** | **0.263** |
| hybrid 0.5 / 0.5 | 0.293 | 0.274 |

Protocol A scores against extra likes drawn from each synthetic user's taste model that the recommender never trains on; users with fewer than 5 such likes are excluded because Precision@5 would be unattainable for them (67 users evaluated in A, 76 in B). **The default hybrid scores 0.287 on protocol A, well below the 0.6 target.** An earlier run on a 60-title fictional catalogue scored 0.608, and 0.547 on the 68-title real-name catalogue. Growing the catalogue to 125 titles lowered it again, because the generated users' held-out likes are drawn at random from their favourite-genre pools and the new catalogue's genre pools are smaller and uneven. This is a property of the synthetic data, not evidence about real viewers. Protocol B, which treats every unseen title as a miss, is lower still. The 0.7 weight was picked from an earlier sweep on protocol B, not tuned on protocol A.
