#!/usr/bin/env python3
# enhance-cards.py — T-083 (a): raise figure/ground contrast on the STANDARD card art.
#
# Why: the fully-arted build read "brown-on-brown" at tile size (verification.md #9 FAIL) —
# the sepia engravings are tonally FLAT, so the illustration is hard to make out at 6x6 on a
# phone. Torben's decision (2026-07-15) is a pure PIXEL post-process ("recipe C" — a hand-tinted
# engraving look) over the 244 standard cards ONLY (the kids pool is already colourful — leave it
# untouched). This is NOT image generation: no network, no API keys, no Codex — just Pillow ops
# over bytes that already passed the T-065 motiv-QA. Motifs are unchanged, so no motiv-QA rerun.
#
# Invariants honoured:
#   * STANDARD pool only (assets/card-masters/standard/*.png, the 1024px masters).
#     Kids art is never touched.
#   * Originals are preserved under a GITIGNORED backup (repo-root .card-originals/standard/),
#     OUTSIDE assets/ so deploy.mjs never ships them. The enhancement is always derived FROM the
#     pristine backup, so the pass is REPEATABLE/idempotent — re-running never double-enhances.
#   * PNG dimensions are preserved (validate-assets checks size against the manifest).
#   * The bhq-* tEXt chunks are copied verbatim onto the re-saved PNG (bhq-art=real etc.).
#   * Every output stays a DISTINCT image (T-065 dup-hash gate) — asserted at the end.
#
# Usage:
#   python scripts/enhance-cards.py            # enhance from backups (idempotent)
#   python scripts/enhance-cards.py --reset    # restore the pristine originals, then re-enhance
#   python scripts/enhance-cards.py --recipe B # apply recipe B instead of the default C
#
# Recipe numbers are the validated starting point from the A/B/C contact sheet (2026-07-15);
# tune only if a board-level check demands it.
import argparse
import hashlib
import os
import shutil
import sys
from PIL import Image, ImageEnhance, ImageFilter, ImageOps, PngImagePlugin

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Operates on the 1024px PNG MASTERS (T-094 moved them out of assets/cards/, which now
# holds the shipped 512px WebP). Enhance the masters here, then re-run pack-cards.py.
CARDS = os.path.join(ROOT, "assets", "card-masters", "standard")
BACKUP = os.path.join(ROOT, ".card-originals", "standard")


def mul_channels(img, mult):
    """Multiply each RGB channel by mult[c] (clamped to 255) via per-band LUTs."""
    bands = img.split()
    out = []
    for band, m in zip(bands, mult):
        lut = [min(255, int(round(i * m))) for i in range(256)]
        out.append(band.point(lut))
    return Image.merge("RGB", out)


def tone_split(img, highlights=(1.06, 1.00, 0.88), shadows=(0.92, 0.96, 1.05)):
    """Luminance-mapped warm/cool split: bright areas warm (boost R, cut B),
    dark areas cool (cut R, boost B). Per-pixel multiplier lerps shadow->highlight
    by luminance, so figure and ground separate by TONE, not just brightness."""
    warm = mul_channels(img, highlights)
    cool = mul_channels(img, shadows)
    luma = img.convert("L")  # composite mask: white(255) -> warm, black(0) -> cool
    return Image.composite(warm, cool, luma)


def recipe_B(img):
    img = ImageOps.autocontrast(img, cutoff=1)
    # Large-radius unsharp = LOCAL contrast (figure/ground), not edge sharpening.
    img = img.filter(ImageFilter.UnsharpMask(radius=18, percent=60, threshold=0))
    img = ImageEnhance.Color(img).enhance(1.25)
    img = ImageEnhance.Contrast(img).enhance(1.08)
    return img


def recipe_C(img):
    # C = B, then push chroma and apply the hand-tinted warm/cool tone split.
    img = recipe_B(img)
    img = ImageEnhance.Color(img).enhance(1.6)
    img = tone_split(img)
    return img


RECIPES = {"B": recipe_B, "C": recipe_C}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--recipe", choices=list(RECIPES), default="C")
    ap.add_argument("--reset", action="store_true",
                    help="re-copy pristine originals into the backup before enhancing")
    args = ap.parse_args()
    enhance = RECIPES[args.recipe]

    if not os.path.isdir(CARDS):
        print(f"enhance-cards: no standard card dir at {CARDS}", file=sys.stderr)
        sys.exit(1)
    os.makedirs(BACKUP, exist_ok=True)

    names = sorted(f for f in os.listdir(CARDS) if f.endswith(".png"))
    hashes = {}
    done, skipped = 0, 0
    for name in names:
        card = os.path.join(CARDS, name)
        orig = os.path.join(BACKUP, name)
        if not os.path.exists(orig) and not args.reset:
            # No pristine backup for this card. The committed cards are already
            # enhanced (they carry bhq-enhanced), so on a fresh clone — where the
            # gitignored backup is absent — treat an already-enhanced card as NOT
            # pristine and skip it, rather than stacking the effect a second time.
            cur = Image.open(card)
            if "bhq-enhanced" in (dict(cur.text) if hasattr(cur, "text") else {}):
                print(f"  skip {name}: already enhanced and no pristine backup "
                      f"(restore originals then --reset to re-derive)")
                skipped += 1
                continue
            shutil.copy2(card, orig)  # pristine, first run: stash as the backup original
        elif args.reset or not os.path.exists(orig):
            shutil.copy2(card, orig)
        # Always derive from the pristine backup so re-runs never stack the effect.
        src = Image.open(orig)
        text = dict(src.text) if hasattr(src, "text") else {}
        text.pop("bhq-enhanced", None)  # a backup should be pristine; drop any stray tag
        w, h = src.size
        out = enhance(src.convert("RGB"))
        assert out.size == (w, h), f"dimension drift on {name}: {out.size} != {(w, h)}"
        meta = PngImagePlugin.PngInfo()
        for k, v in text.items():
            meta.add_text(k, v)  # preserve bhq-* chunks verbatim (validate-assets reads them)
        meta.add_text("bhq-enhanced", args.recipe)  # marks the card as processed (re-run guard)
        out.save(card, "PNG", pnginfo=meta)
        hashes.setdefault(hashlib.md5(open(card, "rb").read()).hexdigest(), []).append(name)
        done += 1

    dups = {h: v for h, v in hashes.items() if len(v) > 1}
    print(f"enhance-cards: recipe {args.recipe} applied to {done} standard cards "
          f"({skipped} skipped); {len(hashes)} distinct hashes.")
    if dups:
        print("FAIL duplicate image hashes (T-065 dup-hash gate):", file=sys.stderr)
        for h, v in dups.items():
            print("  " + ", ".join(v), file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
