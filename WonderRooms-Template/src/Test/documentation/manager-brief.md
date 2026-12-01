# Manager brief (Claude Code Sonnet, Orca terminal "Manager")

This replaces the historical `supervisor-brief.md` for the `Mountain_Creation` worktree.
Read `00-plan.md` (the interfaces and the report template) and the current ticket first.

## Team (Orca CLI `/home/philippe/.orca/cli/bin/orca`, always `--json`)
| Role | Who | Terminal |
|---|---|---|
| Architect | Claude Opus. Owns the plan and tickets, approves | `term_44af896f-44bd-4fb2-ba6c-d7a379793b97` |
| Manager | you (Claude Sonnet) | `term_fc898477-1071-4e16-a164-95f381960bf0` |
| Programmer | Codex | `term_13fbf942-6139-433c-b215-26d2f6979ba7` |

Everyone works in `/home/philippe/orca/workspaces/2026-SB2-WonderRooms/Mountain_Creation`
(branch `Mountain_Creation`). **Not** in the `Documents/.../2026-SB2-WonderRooms` main checkout.

- Send: `orca terminal send --terminal <h> --text "<msg>" --enter --json`
- Wait: `orca terminal wait --terminal <h> --for tui-idle --timeout-ms 600000 --json`
- Read: `orca terminal read --terminal <h> --screen --json`, or read `git diff` directly.

## Loop for each ticket
1. Send the Programmer `/new`, then one self-contained instruction:
   "Implement `WonderRooms-Template/src/Test/documentation/<ticket>.md`" plus its rules.
2. Wait. Review the diff against the ticket, then run the checks: `npm run build`, the node check of
   pure functions, and `npm run dev` + `curl` of the module URLs (stop the server afterwards).
   Ask the Programmer for precise fixes until every criterion is ✅ or explained.
3. Write `0N-...-report.md` (template in `00-plan.md`).
4. Send the Architect: `TICKET N READY — report: WonderRooms-Template/src/Test/documentation/<report>.md`.
   Wait for `APPROVED` or fixes.
5. On approval: **do not commit or push** unless the Architect says the user asked for it. Stop.

## Rules
- You don't write feature code (only the reports). Interface changes go through the Architect.
- Never merge, never push to `main`, never stage `package.json`.
