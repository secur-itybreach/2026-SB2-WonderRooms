# NewAnim team (2026-12-04)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/NewAnim` (branch `NewAnim`). App: `WonderRooms-Template/`.
Orca CLI: `/home/philippe/.orca/cli/bin/orca` (always `--json`). Never run bare `orca` outside an Orca terminal.

| Role | Who | Terminal handle |
|---|---|---|
| Architect | Claude Opus (main checkout). Owns brief and tickets, approves | `term_ca4ac37d-a9a4-4d1b-a59c-13423c413dd6` |
| Manager_NewAnim | Claude Sonnet. Sends tickets, reviews diffs, runs the build, writes reports | `term_8b84ffb6-ffcc-4b76-a2c3-d56de9e29ff0` |
| Animator_Red | Claude Opus. new-01 (UFOs) | `term_5987355c-02b8-47a3-b7f9-b2c672d17143` |
| 3D | Claude Opus. new-02 (buoy GLB) | `term_f6bbefa8-2b4e-4880-99a2-b1f41454e947` |
| Animator_Blue | Claude Opus. new-03 (water), starts after new-02 | `term_9e75e115-ad4c-48aa-b105-26043af58067` |

- Send: `orca terminal send --terminal <h> --text "<msg>" --enter --json`
- Wait: `orca terminal wait --terminal <h> --for tui-idle --timeout-ms 900000 --json` (on a Claude terminal `tui-idle` can fire while background shells still run: re-read the screen and wait again until "esc to interrupt" is gone).
- Read: `orca terminal read --terminal <h> --screen --json` (text in `result.terminal.tail`).

## Tickets
| Ticket | Owner | Starts |
|---|---|---|
| `new-01-red-ufo-ticket.md` | Animator_Red | immediately |
| `new-02-buoy-model-ticket.md` | 3D | immediately |
| `new-03-blue-hunt-ticket.md` | Animator_Blue | after new-02 is reviewed by the Manager |

## Flow
- The Architect launches the agents with their tickets. The Manager supervises all three.
- When an agent reports done, the Manager reviews its diff (scope, dispose, reset, constants, no stray files), runs `npm run build`, checks no dev server is left, and writes the report (`new-01-red-ufo-report.md`, `new-02-buoy-model-report.md`, `new-03-blue-hunt-report.md`).
- When new-02 passes review, the Manager tells the Architect; the Architect launches Animator_Blue on new-03.
- Fixes go back to the same agent by terminal send.
- After each report: tell the Architect and wait for OK. Final: the Manager starts `npm run dev -- --port 5210 --host`, leaves it running, and sends the Architect the user checklist (what to look at per section, with URLs on `http://100.119.164.41:5210/`).
