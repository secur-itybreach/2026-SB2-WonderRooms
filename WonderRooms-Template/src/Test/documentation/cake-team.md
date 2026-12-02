# Cake_Changes team (2026-12-02)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/main` (branch `Cake_Changes`). App: `WonderRooms-Template/`.
Orca CLI: `/home/philippe/.orca/cli/bin/orca` (always `--json`). Never run bare `orca` outside an Orca terminal.

| Role | Who | Terminal handle |
|---|---|---|
| Architect_Cake_Anim | Claude Opus. Owns `cake-00-brief.md` and the tickets, approves | `term_aa673085-6308-4da1-9ba1-23d2906e59de` |
| Manager_Cake_Anim | Claude Sonnet. Sends tickets, reviews diffs, runs checks, writes reports | `term_68738262-0570-4ec1-a389-0a7e505d3699` |
| Programmer_Cake_Anim | Codex GPT-6.2-Sol low. Writes the feature code | `term_05a05fd7-d121-4ce2-bfc6-490465a6f1e7` |
| Animator_Cake_Anim | Claude Opus. Motion, feel, visual tuning, browser checks | `term_b7801f61-afb7-478d-adf0-e85a623ab42e` |

- Send: `orca terminal send --terminal <h> --text "<msg>" --enter --json`
- Wait: `orca terminal wait --terminal <h> --for tui-idle --timeout-ms 900000 --json`
- Read: `orca terminal read --terminal <h> --screen --json`

## Tickets (in order, all touch `AnimPink.js`, so strictly one at a time)
| Ticket | Owner | Part |
|---|---|---|
| `cake-01-half-cut-ticket.md` | Programmer | A: cut height, static bottom half, 3 cake faces, knife depth, table wiring |
| `cake-02-spatula-return-ticket.md` | Programmer | B: spatula never under the table. C: no knife on the way back |
| `cake-03-icing-ticket.md` | Programmer | D: animated pink icing on the terrain |
| `cake-04-feel-ticket.md` | Animator | Horizontal knife cut, icing/cap look, timing, full visual pass |

## Rules (from the user, for everyone)
- **Never commit, push, stash, merge or checkout.** The user reviews the working tree first.
- Ports 5173–5175 are taken by other sessions. Manager uses `--port 5210`, Animator `--port 5220`, Programmer `--port 5230`.
  **Before reporting done, stop any `npm run dev` / Vite server you started and confirm the port is free** (`ss -ltnp | grep 52`). Never kill a server you didn't start.
- ES classes, **no code comments** in `src/*.js` and `src/anims/**`. App.js holds no logic (wiring only).
- Don't touch `src/Button3D.js` or the button code in `src/Stations.js` (main is changing it). Only `Stations.createAnims` may change.
- Every effect reverses back to normal when the button is released, including a release half-way.
- Test URLs: `/?color=pink` (single) and `/?color=multi` (local toggles, no Firebase).
- Report template: `00-plan.md` ("Phase report template"); name it `cake-0N-…-report.md`.
