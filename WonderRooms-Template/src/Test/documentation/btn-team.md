# Buttons_Replacement team (2026-12-03)

Worktree: `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Buttons_Replacement` (branch `Buttons_Replacement`). App: `WonderRooms-Template/`.
Orca CLI: `/home/philippe/.orca/cli/bin/orca` (always `--json`). Never run bare `orca` outside an Orca terminal.

| Role | Who | Terminal handle |
|---|---|---|
| Architect | Claude Opus (main checkout). Owns the brief and tickets, approves | `term_d4e4e045-cac0-48a9-8192-e30d78ee074f` |
| Manager_Buttons | Claude Sonnet. Sends tickets, reviews diffs, runs the build, writes reports | `term_101307df-4503-4127-b505-3acecbc7ac0f` |
| Programmer_Buttons | Codex (gpt-6.2-sol low). Writes the code | `term_38a7ec6c-3d6d-4d8f-aec5-c7c3ae5308ac` |
| Animator_Buttons | Claude Opus. Feel/tuning from code only | `term_4f70f3d1-4119-4612-87d9-eb074c2f2954` |

- Send: `orca terminal send --terminal <h> --text "<msg>" --enter --json`
- Wait: `orca terminal wait --terminal <h> --for tui-idle --timeout-ms 900000 --json`
- Read: `orca terminal read --terminal <h> --screen --json`
- After `/new` in Codex, wait and check the screen shows "Working" before assuming a message arrived (the first message after `/new` can be dropped).

## Tickets (strictly in order)
| Ticket | Owner |
|---|---|
| `btn-01-glb-buttons-ticket.md` | Programmer |
| `btn-02-feel-ticket.md` | Animator |

## Flow
Manager sends btn-01 to the Programmer → reviews the diff + build → report → tells the Architect. After Architect OK, Manager sends btn-02 to the Animator → same review → final: Manager starts `npm run dev -- --port 5210` for the user and leaves it running, and sends the Architect the user checklist.
