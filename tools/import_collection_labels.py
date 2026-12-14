#!/usr/bin/env python3
"""Import exact collection-label text from supplied DOCX files."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import tempfile
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from docx import Document


ROOT = Path(__file__).resolve().parents[1]
STATE_FILE = ROOT / "data" / "state.json"
BOTTLE_PATTERN = re.compile(r"^SN(\d{8})")


def atomic_write(path: Path, payload: dict) -> None:
    fd, temp_name = tempfile.mkstemp(
        prefix="state-label-import-", suffix=".json", dir=path.parent
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(temp_name, path)
    except Exception:
        try:
            os.unlink(temp_name)
        except OSError:
            pass
        raise


def extract_labels(workbook_paths: list[Path]) -> dict[str, list[dict]]:
    labels: dict[str, list[dict]] = defaultdict(list)
    for docx_path in workbook_paths:
        document = Document(docx_path)
        for table_index, table in enumerate(document.tables):
            seen: set[str] = set()
            for row_index, row in enumerate(table.rows):
                for column_index, cell in enumerate(row.cells):
                    raw = cell.text.strip("\r\n")
                    if not raw or raw in seen:
                        continue
                    seen.add(raw)
                    lines = [line.rstrip() for line in raw.split("\n")]
                    match = BOTTLE_PATTERN.match(lines[0].strip())
                    if not match:
                        continue
                    bottle_no = match.group(1)
                    entry = {
                        "lines": lines,
                        "raw": raw,
                        "sourceFile": docx_path.name,
                        "sourceTable": table_index,
                        "sourceRow": row_index,
                        "sourceColumn": column_index,
                    }
                    if not any(
                        existing["raw"] == raw for existing in labels[bottle_no]
                    ):
                        labels[bottle_no].append(entry)
    return labels


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("docx", nargs="+", type=Path)
    args = parser.parse_args()
    docx_paths = [path.resolve() for path in args.docx]
    for path in docx_paths:
        if not path.exists():
            raise FileNotFoundError(path)

    labels = extract_labels(docx_paths)
    with STATE_FILE.open("r", encoding="utf-8") as handle:
        state = json.load(handle)

    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup = STATE_FILE.with_name(f"state.before-label-import-{timestamp}.json")
    shutil.copy2(STATE_FILE, backup)

    imported_at = datetime.now().astimezone().isoformat(timespec="seconds")
    matched = 0
    variants = 0
    for record in state.get("originalBottles", []):
        bottle_no = str(record.get("bottleNo") or "")
        entries = labels.get(bottle_no)
        if not entries:
            continue
        matched += 1
        variants += len(entries)
        primary = entries[0]
        record["collectionLabel"] = {
            **primary,
            "importedAt": imported_at,
        }
        record["collectionLabelVariants"] = entries

    state.setdefault("meta", {}).update(
        {
            "collectionLabelImportedAt": imported_at,
            "collectionLabelCount": matched,
            "updatedAt": imported_at,
        }
    )
    state.setdefault("activity", []).insert(
        0,
        {
            "id": f"label-import-{timestamp}",
            "type": "imported",
            "message": f"导入 {matched} 个原始瓶的采集签文本",
            "at": imported_at,
            "recordId": "",
        },
    )
    state["activity"] = state["activity"][:300]
    atomic_write(STATE_FILE, state)

    print(
        json.dumps(
            {
                "labelBottles": len(labels),
                "matchedExistingBottles": matched,
                "labelVariantsPreserved": variants,
                "backup": str(backup),
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
