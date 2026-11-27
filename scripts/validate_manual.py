#!/usr/bin/env python3
"""
Structural and cross-reference validator for Projects/field-manual.

Checks:
1. Every notes/*.md contains the required sections.
2. Every notes/*.md is indexed in README.md, _sidebar.md, and SKILL.md.
3. Every relative .md link inside notes/*.md resolves to an existing file.
4. (--check-llms) llms.txt and llms-full.txt match build_llms_txt.py output.
"""

import argparse
import os
import re
import sys

from build_llms_txt import build_llms_full_txt, build_llms_txt

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NOTES_DIR = os.path.join(ROOT, "notes")

REQUIRED_SECTION_KEYWORDS = [
    ("Problem", ("problem",)),
    ("Environment", ("environment",)),
    ("What Was Observed", ("what was observed",)),
    ("What Helped", ("what helped",)),
    ("Limits", ("limits",)),
    ("Related Field Notes", ("related field notes",)),
    ("Sources & Credit", ("sources & credit",)),
]

MD_LINK_RE = re.compile(r"\[[^\]]*\]\(([^)]+)\)")


def read_text(path: str) -> str:
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def validate_note(note_path: str) -> list[str]:
    errors: list[str] = []
    rel_note = os.path.relpath(note_path, ROOT).replace("\\", "/")
    content = read_text(note_path)
    lines = content.splitlines()

    if not any(line.startswith("# ") for line in lines):
        errors.append(f"{rel_note}: Missing top-level '# Title' heading")

    h2_headings = [line[3:].strip().lower() for line in lines if line.startswith("## ")]
    for label, keywords in REQUIRED_SECTION_KEYWORDS:
        if not any(any(kw in h for kw in keywords) for h in h2_headings):
            errors.append(f"{rel_note}: Missing required '## {label}' section")

    in_fence = False
    note_dir = os.path.dirname(note_path)
    for line_no, line in enumerate(lines, start=1):
        stripped = line.lstrip()
        if stripped.startswith("```"):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        for match in MD_LINK_RE.finditer(line):
            target = match.group(1).strip().split()[0]
            if target.startswith(("http://", "https://", "mailto:", "#")):
                continue
            target_path = target.split("#", 1)[0]
            if not target_path.endswith(".md"):
                continue
            resolved = os.path.normpath(
                os.path.join(ROOT, target_path.lstrip("/"))
                if target_path.startswith("/")
                else os.path.join(note_dir, target_path)
            )
            if not os.path.isfile(resolved):
                errors.append(f"{rel_note}:{line_no}: Broken relative link -> {target}")

    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate field-manual structure and indexes.")
    parser.add_argument(
        "--check-llms",
        action="store_true",
        help="Verify llms.txt and llms-full.txt match build_llms_txt.py output.",
    )
    args = parser.parse_args()

    errors: list[str] = []
    notes = sorted(f for f in os.listdir(NOTES_DIR) if f.endswith(".md"))

    index_files = {
        "README.md": read_text(os.path.join(ROOT, "README.md")),
        "_sidebar.md": read_text(os.path.join(ROOT, "_sidebar.md")),
        "SKILL.md": read_text(os.path.join(ROOT, "SKILL.md")),
    }

    for note in notes:
        note_path = os.path.join(NOTES_DIR, note)
        errors.extend(validate_note(note_path))
        rel_ref = f"notes/{note}"
        for idx_name, idx_text in index_files.items():
            if rel_ref not in idx_text:
                errors.append(f"{idx_name}: Missing index entry for {rel_ref}")

    if args.check_llms:
        expected_llms = build_llms_txt()
        expected_full = build_llms_full_txt()
        llms_path = os.path.join(ROOT, "llms.txt")
        full_path = os.path.join(ROOT, "llms-full.txt")
        if not os.path.isfile(llms_path) or read_text(llms_path) != expected_llms:
            errors.append("llms.txt: Out of date; run 'python scripts/build_llms_txt.py'")
        if not os.path.isfile(full_path) or read_text(full_path) != expected_full:
            errors.append("llms-full.txt: Out of date; run 'python scripts/build_llms_txt.py'")

    if errors:
        print("Field manual validation failed:", file=sys.stderr)
        for err in errors:
            print(f"  - {err}", file=sys.stderr)
        return 1

    print(f"OK: Validated {len(notes)} field notes, indexes, and relative links.")
    if args.check_llms:
        print("OK: llms.txt and llms-full.txt are up to date.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
