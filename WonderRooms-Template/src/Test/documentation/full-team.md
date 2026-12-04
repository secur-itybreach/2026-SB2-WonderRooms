# Full_Table team (2026-12-04)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Full_Table` (branch `Full_Table`). App: `WonderRooms-Template/`.
Orca CLI: `/home/philippe/.orca/cli/bin/orca` (always `--json`). Never run bare `orca` outside an Orca terminal.

| Role | Who | Terminal handle |
|---|---|---|
| Architect | Claude Opus (main checkout). Owns the brief and tickets, approves | `term_d4e4e045-cac0-48a9-8192-e30d78ee074f` |
| Manager_Table | Claude Sonnet. Sends tickets, reviews diffs, runs the build, writes reports | `term_bc09dd15-e7b4-4308-a8fc-d291e37afd3b` |
| Programmer_Table | Codex (gpt-6.2-sol low). Writes the code | `term_44c30d98-ab4e-4ca1-a4a6-4b2d9fc661f7` |
| Animator_Table | Claude Opus. Feel/tuning from code only | `term_ade4591f-1c7d-4ff3-b648-d9c13c0a1148` |

- Send: `orca terminal send --terminal <h> --text "<msg>" --enter --json`
- Wait: `orca terminal wait --terminal <h> --for tui-idle --timeout-ms 900000 --json` (on a Claude terminal, `tui-idle` can fire while background shells still run: re-read the screen and wait again until "esc to interrupt" is gone).
- Read: `orca terminal read --terminal <h> --screen --json` (text is in `result.terminal.tail`).
- After `/new` in Codex, wait and check the screen shows "Working" before assuming a message arrived (the first message after `/new` can be dropped).

## Tickets (strictly in order)
| Ticket | Owner |
|---|---|
| `full-01-table-textures-ticket.md` | Programmer |
| `full-02-button-feel-ticket.md` | Animator |

## Flow
Manager sends full-01 to the Programmer → reviews the diff + build → writes `full-01-table-textures-report.md` → tells the Architect and waits for OK. After Architect OK, Manager sends full-02 to the Animator → same review → report. Final: Manager starts `npm run dev -- --port 5210 --host` for the user, leaves it running, and sends the Architect the user checklist (what to look at, including `?uvdebug` and `?lighting=0`).
