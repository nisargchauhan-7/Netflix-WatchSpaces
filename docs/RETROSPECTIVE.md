# Retrospective

> Template pre-filled from what is actually in the repository. Edit it so it reflects your own experience, then delete this note.

## What was built
- Full MERN system per PRD Track A: auth with JWT + refresh rotation and server-side RBAC; room creation and invite codes; authoritative playback state machine with drift correction; chat, presence, reconnect and host-loss handling; moderation; AI Content Engine with grounded Q&A, trivia, caption localization and group voting; hybrid recommender; dashboard and per-session analytics; admin timeline upload with schema validation.
- 102 automated tests (state machine, drift, retrieval grounding, trivia timing, voting, schema, RBAC over HTTP, live multi-client sockets) plus a two-browser end-to-end run.

## What was descoped or simplified, and why
- **Video**: three open-licensed sample clips with hand-authored timelines instead of a content pipeline (the PRD supplies no dataset).
- **AI answers**: extractive and citation-checked by default; an LLM is optional. A hosted model improves phrasing, not grounding, and the grounding check is what the PRD asks to see.
- **Recommender**: trained and evaluated on a generated dataset. Precision@5 is 0.29 against a generated held-out set (PRD protocol) and 0.26 under a stricter leave-out split, so the 0.6 target is not met; see "Known limitations".
- **Scale**: load-tested with a full 50-person room on one machine; single process, so no Redis adapter for multi-process fan-out.
- **Subtitles**: caption lines are authored per title with per-locale alternates; there is no separate subtitle-file asset store.

## Known limitations
- Precision@5 is 0.29 on generated data (80 users, 125 titles), below the 0.6 target; under the stricter split protocol it is 0.26. It was 0.61 on an earlier 60-title fictional catalogue and 0.55 on 68 titles, so the number moves with the synthetic data and falls as the catalogue grows. Real usage data would be needed to make a real claim.
- Timeline timestamps for the sample videos are estimates and should be aligned to the clip.
- Playback "watched seconds" uses the furthest position reached, so seeking forward counts as watching.
- The first public-bucket video URL depends on the network being able to reach it.

## What I would do next
- Run the load test against MongoDB over a real network, add the Socket.IO Redis adapter for multiple server processes.
- Evaluate the recommender on a held-out set from real usage, add negative sampling.
- Add a subtitle asset store with versioning and a review step for new variation points.
- Add end-to-end tests to CI (the Playwright script used during development is a starting point).

## What I learned
(Write 3–5 sentences in your own words: for example, how drift correction works, why the room state lives in memory, how grounding is enforced.)
