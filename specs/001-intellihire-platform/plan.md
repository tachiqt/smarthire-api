# Implementation Plan: IntelliHire Platform Baseline

**Feature**: `001-intellihire-platform`  
**Date**: 2026-07-14  
**Constitution**: `.specify/memory/constitution.md` v1.0.0

## Goal

Align the running server + client with the baseline spec’s P1 journeys and clear
the highest-risk gaps that block a reliable PESO demo.

## Current State

- Server + client + local MongoDB are operable
- Gemini keys used server-side; email SMTP proven
- Spec Kit constitution + baseline spec now connected

## Priority Work (from Gaps)

| Priority | Work | Spec refs |
|----------|------|-----------|
| P0 | Migrate deprecated `gemini-2.0-flash` → supported Flash/Flash-Lite | FR-019, SC-007, Const IV |
| P0 | Fix `authorize(...roles)` to enforce passed roles | FR-003, Const II |
| P1 | Remove/replace stale OpenAI Vision docs/comments; single AI client module | Const IV, VII |
| P1 | Converge dual matching algorithms (document one model) | Const VIII, FR-009/015 |
| P2 | Career path UX polish | Story 7 |
| P2 | Employer role depth (if required by stakeholders) | Assumptions |
| P2 | Loading, process & system optimization (pagination, skeletons, async feedback) | Story 8, FR-021–FR-025, SC-009–SC-012 |

## Constitution Check

| Principle | Status |
|-----------|--------|
| I PESO Mission | ✅ Spec goal aligned |
| II Role Integrity | ⚠ needs authorize fix |
| III PDS Correctness | ✅ implemented path; keep tests |
| IV AI Governance | ⚠ model migration needed |
| V Transparency | ✅ status + ranking covered |
| VI Security | ✅ env secrets; watch comments |
| VII Document-Truth | ✅ prompts; enforce in changes |
| VIII Spec-Driven | ✅ Spec Kit connected |

## Next Commands

1. ~~`/speckit-tasks`~~ — done: see [tasks.md](./tasks.md) (T001–T045)  
2. `/speckit-implement` — start with **T005** (authorize) then **T007** (Gemini client)  

## Out of Scope for This Plan File

New product features not in the User Manual (unless PESO requests them).
