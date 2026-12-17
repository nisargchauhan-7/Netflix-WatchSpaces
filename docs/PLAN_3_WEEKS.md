# 3-week plan

The PRD assumes 4 weeks. With 3, the backend code is already written, so your time goes into **typing it in and understanding it**, building the client, and producing the evidence the PRD asks for. Work through the build guides in order; each day ends with something you can run.

Rule from the PRD: *if you fall behind, cut scope (fewer variation points, a simpler recommender), never testing or documentation.*

## Week 1: Backend running and understood
| Day | Do | Done when |
| --- | --- | --- |
| 1 | Guide Part 1, steps 0–3: project setup, config, models, repositories, auth | `npm install` works; files saved |
| 2 | Steps 4–5: AI engine and real-time layer | You can explain, in your own words, what the state machine and retrieval do |
| 3 | Steps 6–8: recommender, seed data, REST API and server entry | `npm run seed` then `npm run dev` start without errors; `/health` returns ok |
| 4 | Step 9: tests | `npm test` passes (117 tests) |
| 5 | Try the API in Postman/Thunder Client: register, login, create a room, call `/ai/ask` | Save a Postman collection (a PRD deliverable) |
| 6–7 | Buffer / read `docs/ARCHITECTURE.md` and the code of `gateway.js` and `engine.js` | You could answer: "How does drift correction work?" and "How do you keep AI answers grounded?" |

## Week 2: Client
| Day | Do | Done when |
| --- | --- | --- |
| 8 | Guide Part 2, steps 1–3: project, API helper, auth, login page, navbar | You can register and sign in |
| 9 | Steps 4–5: dashboard, catalog, create-room modal, join page | Host can create a room and gets a code |
| 10 | Step 6: `useRoom` hook | No console errors when opening a room |
| 11 | Step 7: sync player | Two browser windows stay in step, including after pause and seek |
| 12 | Step 8: chat, AI panel, people panel, vote panel, room page | Chat, Q&A, trivia, voting work end to end |
| 13 | Step 9: admin page; styles | Admin can upload a timeline; invalid files show errors |
| 14 | Buffer: fix whatever broke; align the sample timelines to the video | Trivia appears when the matching scene is on screen |

## Week 3: Evidence, documentation, polish
| Day | Do | Done when |
| --- | --- | --- |
| 15 | Run `npm run loadtest -- 10` and `npm run eval`; copy your numbers into `docs/PERFORMANCE.md` | Real numbers from your machine in the doc |
| 16 | Security pass using the checklist below | Every box ticked, with a screenshot of a rejected viewer request |
| 17 | Record the demo video (below) | One file, under 5 minutes |
| 18 | Finish `docs/RETROSPECTIVE.md` in your own words; update the README if anything differs | |
| 19 | Fresh-clone test: clone to a new folder, follow only the README, get it running | It works without asking anyone |
| 20 | Push to GitHub with real, incremental commits; fill the PRD checklist (section 12) | |
| 21 | Buffer / submission | |

## Commit history (the PRD wants incremental commits)
Commit after each guide step, with a message like `feat: auth service and RBAC middleware`. Do not paste everything and make one commit. Never commit `.env`.

## Evidence to collect (PRD section 12.2)
- [ ] Two or more browser sessions in the same room, in sync (screen recording)
- [ ] An AI Q&A exchange showing the answer and its source chips
- [ ] A subtitle language swap and a group vote being applied
- [ ] The recommendation rail, with the interaction data behind it (`npm run eval` output)
- [ ] `npm test` output showing all tests pass
- [ ] Your measured drift, API and AI latency numbers (from `perf-results.json`)
- [ ] A rejected request showing RBAC: for example, a viewer token calling `POST /watch-spaces` gets 403

## Security pass checklist (PRD 10.1)
- [ ] `git log -p | grep -i "jwt_secret\|password"` shows no real secrets; `.env` is in `.gitignore`
- [ ] Viewer token on host/admin routes returns 403 (Postman screenshot)
- [ ] A non-host socket sending `room.playback.update` gets `forbidden`
- [ ] Chat message `<img onerror=…>` is stored without markup
- [ ] Access token lifetime is ≤ 1 hour (`JWT_ACCESS_TTL_SECONDS`)

## Demo recording script (about 4 minutes)
1. Two windows side by side: host and viewer signed in.
2. Host creates a room; viewer joins with the code.
3. Host presses play; show both players in sync, then pause and seek.
4. Chat both ways; show a reaction.
5. Viewer asks "Who is Frank?"; point at the source chips. Ask something unrelated to show the graceful decline.
6. Trivia card appears at its timestamp.
7. Switch captions to Hindi; host starts a vote at the variation point; both screens show the same winner.
8. Host closes the tab: show the "host disconnected" state, then the new host.
9. End the session; show the analytics on the dashboard.
10. Show `npm test` passing and the performance numbers.
