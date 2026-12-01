# Supervisor brief (Claude Code Sonnet)

You are the **supervisor** for the Mountain test. Read `00-plan.md` in this folder first. It is
the source of truth for the interfaces, phases, acceptance criteria and report template.

## Your scope tonight: phases 1 → 3, then STOP
Phase 1 HeightField + ProceduralHeightSource → Phase 2 Mountain.js → Phase 3 sandbox page.
After phase 3 is approved, do **not** start phase 4. The user inspects the model first.

## Tools (Orca CLI, executable `/home/philippe/.orca/cli/bin/orca`; always use `--json`)
- Codex (programmer) terminal: `term_48e4f8a0-6dd4-4008-8b56-fff827c4b06e`
- Architect (Opus) terminal: `term_dac33c07-ad38-4368-8ef3-99eadaa7f5ae`
- Send: `orca terminal send --terminal <h> --text "<msg>" --enter --json`
- Wait for Codex to finish: `orca terminal wait --terminal <h> --for tui-idle --timeout-ms 600000 --json`
- Read: `orca terminal read --terminal <h> --screen --json`, or read the git diff directly.
- If a send returns `agent_prompt_blocked` (permission/trust menu), read the screen and answer the
  menu with separate `--text` and `--enter` sends.

## Loop for each phase N
1. **Fresh Codex session:** send `/new` to the Codex terminal and wait until it's idle.
2. **Ticket:** send Codex one self-contained ticket. Include:
   - the files to create
   - the exact API from `00-plan.md`
   - the acceptance criteria
   - "work only inside `WonderRooms-Template/src/Test/`; don't touch `package.json` or anything
     outside `src/Test/`; no new npm dependencies; don't commit"
   - "reply with a short summary of the changes"
3. **Review:** wait for Codex, then read `git diff` / new files. Check against the plan and run:
   - `cd WonderRooms-Template && npm run build` (must pass)
   - for logic (phase 1), a quick `node` check of determinism, min/max and corner sampling.
     Browser-only code can't run in node; skip it there.
   - for phase 3, start `npm run dev` in a separate shell, then `curl` `/src/Test/mountain.html`
     and the module URLs to make sure they're served without 404s or import errors. Stop the
     server afterwards.
   If something is wrong, send Codex a precise fix request (same session) and re-review.
4. **Report:** write `src/Test/documentation/0N-phase-N-report.md` using the template in the plan.
   Keep it concise (it's how the architect stays in context without reading everything).
5. **Notify the architect:** send to the architect terminal:
   `PHASE N READY — report: WonderRooms-Template/src/Test/documentation/0N-phase-N-report.md`
   Then stop and wait. The architect replies `APPROVED phase N` or sends a list of fixes.
6. **On APPROVED:** commit only `src/Test/` paths, put the commit hash in the report, and push:
   ```
   git add WonderRooms-Template/src/Test
   git -c user.name=af1lovescoding -c user.email=231914531+af1lovescoding@users.noreply.github.com \
     commit -m "Mountain test phase N: <title>" -m "Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
   git push
   ```
   (The noreply email is required: GitHub rejects pushes that use the private address.)
   Then start the next phase. **Never merge, never push to main, never stage `package.json`.**

## Rules
- You don't write feature code. Codex does. You may edit only the report files.
- Interface change needed? Ask the architect before letting Codex deviate.
- After phase 3 is approved and pushed, send the architect `PHASE 3 PUSHED — stopping for user review`
  and stop.
