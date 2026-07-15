#!/usr/bin/env python3
"""T-085 — un-squash the bunny mascot by cropping the sprite sheet's dead padding.

ROOT CAUSE of the squashed/flattened bunny (play-test v0.9.5, images 3+4): the
generated sheet `assets/bunny/bunny-spritesheet.png` is 1536x1024 = six 256x1024
frames, but each frame's drawn rabbit only occupies the central ~470 px of the
1024 px height — roughly the top and bottom quarters of every frame are fully
transparent padding. The CSS renders one frame per holder with
`background-size:600% 100%`, which stretches the whole 256x1024 frame (native
aspect 0.25) to fill a near-square holder box (~0.86). That vertical squeeze is
the squash. Fix = remove the transparent vertical padding uniformly so the
frame's box matches the rabbit's real proportions; the CSS holder boxes are then
set to the cropped frame aspect (see .bunny holders in src/index.src.html).

This is a pure Pillow PIXEL post-process (like T-083's enhance-cards.py) — NOT
image generation: no network, no API keys, no Codex. It only crops fully
transparent rows off the top and bottom (then re-centres the drawn content on a
fixed-height canvas); every drawn pixel and the 6x1 frame layout (full width
kept, so the 20/40/60/80/100 background-position math is untouched) is preserved.

FIXED OUTPUT HEIGHT: the pass always emits FRAMES*Fw × FINAL_H, so the manifest
`size` and the CSS `aspect-ratio` are reproduced by any regeneration — the crop
is not a source of drift.

REGENERATION-COMPATIBLE + IDEMPOTENT (why crop IN PLACE, not from a backup):
spec/06-assets.md's asset workflow is "delete a PNG to regenerate it". So the
pass must act on WHATEVER sheet is on disk, and never resurrect a stale copy. It
therefore:
  * crops the CURRENT `assets/bunny/bunny-spritesheet.png` in place, then
  * stamps a `bhq-bunny-crop` tEXt marker and SKIPS if that marker is already
    present — so a second run is a no-op, but a freshly *regenerated* (unmarked)
    sheet is cropped anew instead of being overwritten by an old backup.
Because the crop is driven by the sheet's own alpha bounding box, a regenerated
sheet whose padding differs yields a different height. `gen-asset-manifest.mjs`
hardcodes the size and `validate-assets.mjs` asserts file==manifest, so any such
drift fails LOUDLY (prompting a manifest size + CSS `aspect-ratio` update) rather
than silently distorting.
"""
import sys
from pathlib import Path
from PIL import Image
from PIL.PngImagePlugin import PngInfo

REPO = Path(__file__).resolve().parent.parent
SHEET = REPO / "assets" / "bunny" / "bunny-spritesheet.png"
MARKER_KEY = "bhq-bunny-crop"
MARKER_VAL = "v1"
PLACEHOLDER_KEY = "bhq-placeholder"  # release guard (T-028 DONE-gate): never erase it
FRAMES = 6
# The pass ALWAYS emits a sheet FRAMES*Fw wide × FINAL_H tall, so the declared
# manifest size (gen-asset-manifest.mjs) and the CSS `aspect-ratio` (Fw:FINAL_H)
# are reproduced by any regeneration — spec/06 "delete a PNG to regenerate it"
# works without hand-editing sources, as long as a regen's drawn content is not
# taller than FINAL_H (a taller regen fails loudly, prompting a deliberate bump).
FINAL_H = 494


def has_marker(text):
    return text.get(MARKER_KEY) == MARKER_VAL


def main():
    # Optional path arg lets the test suite exercise the pass on fixtures; the
    # production invocation (no arg) operates on the real sheet.
    sheet = Path(sys.argv[1]) if len(sys.argv) > 1 else SHEET
    src = Image.open(sheet)
    src.load()
    # Capture the tEXt chunks NOW: `convert("RGBA")` returns a fresh image WITHOUT
    # `.text`, so reading metadata after the convert would silently see nothing.
    orig_text = dict(getattr(src, "text", {}))

    # Idempotency + regen-safety: an already-cropped sheet carries the marker.
    # Re-running (or a fresh clone that only has the cropped sheet) is a no-op;
    # a regenerated, unmarked sheet falls through and is cropped fresh.
    if has_marker(orig_text):
        print("crop-bunny-sheet: sheet already cropped (marker present) — no-op.")
        return 0

    # NEVER crop a placeholder sheet: it is a temporary neutral fill awaiting
    # regeneration, and rewriting it would drop its `bhq-placeholder` marker —
    # which is exactly the release guard T-028's DONE-gate greps for. Leave it
    # untouched; once it is regenerated into real (unmarked) art, this pass crops it.
    if PLACEHOLDER_KEY in orig_text:
        print(f"crop-bunny-sheet: sheet is a {PLACEHOLDER_KEY} placeholder — left "
              "untouched (regenerate it first, then re-run).")
        return 0

    rgba = src.convert("RGBA")
    W, H = rgba.size
    if W % FRAMES != 0:
        print(f"crop-bunny-sheet: sheet width {W} not divisible by {FRAMES}", file=sys.stderr)
        return 1

    # Tight vertical content band = alpha bounding box over the WHOLE sheet (all
    # frames share the same padding). Keep the full width so the 6x1 frame grid —
    # and the CSS background-position percentages — stay exactly as they are.
    alpha_bbox = rgba.getchannel("A").getbbox()
    if alpha_bbox is None:
        print("crop-bunny-sheet: sheet is fully transparent?!", file=sys.stderr)
        return 1
    _, top, _, bottom = alpha_bbox
    content = rgba.crop((0, top, W, bottom))
    ch = content.size[1]
    if ch > FINAL_H:
        print(f"crop-bunny-sheet: drawn content is {ch}px tall but FINAL_H is {FINAL_H}px — "
              f"a regenerated sheet outgrew the declared frame; bump FINAL_H here AND the "
              f"manifest size + CSS aspect-ratio, then re-run.", file=sys.stderr)
        return 1

    # Compose onto a FIXED-height transparent canvas, vertically centred, so the
    # output is ALWAYS W×FINAL_H regardless of how much padding the input carried.
    out = Image.new("RGBA", (W, FINAL_H), (0, 0, 0, 0))
    out.paste(content, (0, (FINAL_H - ch) // 2))

    meta = PngInfo()
    # Carry over EVERY pre-existing tEXt chunk (provider/QA tags such as
    # `bhq-art=real`) captured before the convert, then stamp our crop marker.
    for k, v in orig_text.items():
        if k != MARKER_KEY:
            meta.add_text(k, v)
    meta.add_text(MARKER_KEY, MARKER_VAL)
    out.save(sheet, pnginfo=meta)

    fw, fh = W // FRAMES, out.size[1]
    print(f"crop-bunny-sheet: {W}x{H} -> {out.size[0]}x{out.size[1]} "
          f"(frame {fw}x{fh}, aspect {fw / fh:.4f}); content rows [{top},{bottom}) "
          f"centred in a {FINAL_H}px canvas; carried tEXt {sorted(orig_text)}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
