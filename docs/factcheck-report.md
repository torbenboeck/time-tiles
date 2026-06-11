# Fact-check report — event catalog

Binding workflow: `spec/06-assets.md`. Before generating any card image, the generating agent
(Codex) verifies the event's year, titles and scene against the historical record.

- **Discrepancy found:** add a row below with status `OPEN`, skip the asset. A follow-up task
  corrects `data/events/*.json`, re-runs `node scripts/gen-asset-manifest.mjs`, sets the row to
  `RESOLVED`, and re-queues the image.
- **Verified OK:** append the event id to the verified list at the bottom.

The asset pipeline is only complete when this file has **zero OPEN rows**
(verification criterion #7).

## Discrepancies

| Event id | Field | Catalog value | Correct value + evidence | Status |
|---|---|---|---|---|

## Verified events

_(append ids here as they pass fact-check, comma-separated)_
