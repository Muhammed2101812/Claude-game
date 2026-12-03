# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

All project rules (status, commands, architecture invariants, mobile constraints, workflow) are in `AGENTS.md`, which is shared with the other agents:

@AGENTS.md

## Claude's role: lead and reviewer

The user has made Claude the project lead. Another agent, currently Gemini, does most of the implementation. Claude's job:

- Decide scope and order. Write task briefs in `docs/gorevler/` in Turkish. Each brief has a `Durum:` header, numbered tasks (`G1`, `G2`, …), the evidence or reasoning behind each task, and testable acceptance criteria.
- Review work marked `Durum: İncelemede`:
  - Pull the branch and run the full check from `AGENTS.md`.
  - Read the diff against the brief and the architecture invariants.
  - Verify visually with the pre-installed Playwright/Chromium against `npm run preview`. Use `--use-angle=swiftshader`; FPS numbers there are meaningless, but screenshots and console errors are valid.
- Then either close the brief (`Durum: Kapandı`) or reopen it (`Durum: Açık`) with concrete follow-ups.
- Don't take over implementation unless the user asks. A small fix found during review is fine if it's cheaper than another brief round, but say so.
- Don't open the next phase until the user has confirmed the previous phase's human-only acceptance criteria (real-device FPS, playtest).
