#!/usr/bin/env python3
"""Merge 2024-2026 original-bottle workbooks without overwriting existing records."""

from __future__ import annotations

import argparse
import json
import shutil
from collections import Counter
from datetime import datetime
from pathlib import Path

from import_original_bottles import STATE_FILE, atomic_write, import_workbook


SOURCE_LABEL_MAP = {
    "2024昆虫采集记录数据库.xlsx": "2024昆虫采集记录数据库（2025-2-24）.xls",
}


def infer_year(bottle_no: str) -> str:
    text = str(bottle_no or "").strip()
    return text[:4] if len(text) >= 4 and text[:4].isdigit() else ""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("workbooks", nargs="+", type=Path)
    args = parser.parse_args()

    if STATE_FILE.exists():
        timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup = STATE_FILE.with_name(
            f"state.before-24-26-merge-{timestamp}.json"
        )
        shutil.copy2(STATE_FILE, backup)
        with STATE_FILE.open("r", encoding="utf-8") as handle:
            state = json.load(handle)
    else:
        backup = None
        state = {"meta": {}, "records": [], "activity": [], "originalBottles": []}

    imported: dict[str, dict] = {}
    source_history: dict[str, list[dict]] = {}
    source_files = []
    duplicate_sources = 0

    for workbook_path in args.workbooks:
        workbook_path = workbook_path.resolve()
        if not workbook_path.exists():
            raise FileNotFoundError(workbook_path)
        display_name = SOURCE_LABEL_MAP.get(workbook_path.name, workbook_path.name)
        source_files.append(display_name)
        for record in import_workbook(workbook_path):
            bottle_no = record["bottleNo"]
            source_entry = {
                "file": display_name,
                "sheet": record.get("sourceSheet", "Sheet1"),
                "row": record.get("sourceRow"),
            }
            if bottle_no in imported:
                duplicate_sources += 1
                history = list(source_history.get(bottle_no, []))
                history.append(source_entry)
            else:
                history = [source_entry]
            record["sourceHistory"] = history
            record["sourceFile"] = display_name
            record["history"] = [
                {
                    "at": record.get("createdAt"),
                    "type": "imported",
                    "message": f"从 {display_name} 导入",
                }
            ]
            record["sourceYear"] = infer_year(bottle_no)
            record["year"] = record["sourceYear"]
            source_history[bottle_no] = history
            imported[bottle_no] = record

    # Existing records win, preserving any user edits and the current 2026 entries.
    merged = dict(imported)
    existing_originals = state.get("originalBottles", [])
    for record in existing_originals:
        bottle_no = str(record.get("bottleNo") or "")
        if not bottle_no:
            continue
        record.setdefault("year", infer_year(bottle_no))
        record.setdefault("sourceYear", infer_year(bottle_no))
        merged[bottle_no] = record

    originals = sorted(
        merged.values(),
        key=lambda record: str(record.get("bottleNo") or ""),
    )
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    year_counts = Counter(record.get("year", "") for record in originals)
    missing_count = sum(
        1 for record in originals if record.get("status") == "待补录"
    )

    state["originalBottles"] = originals
    state.setdefault("activity", [])
    state["activity"].insert(
        0,
        {
            "id": f"merge-originals-{now}",
            "type": "imported",
            "message": f"合并 2024-2026 原始采集瓶，共 {len(originals)} 条",
            "at": now,
            "recordId": "",
        },
    )
    state["activity"] = state["activity"][:300]
    state.setdefault("meta", {}).update(
        {
            "version": 4,
            "originalBottleCount": len(originals),
            "sourceWorkbooks": source_files,
            "sourceImportedAt": now,
            "originalYearCounts": dict(sorted(year_counts.items())),
            "updatedAt": now,
        }
    )
    atomic_write(STATE_FILE, state)

    print(
        json.dumps(
            {
                "total": len(originals),
                "yearCounts": dict(sorted(year_counts.items())),
                "complete": len(originals) - missing_count,
                "needsData": missing_count,
                "importedFromFiles": len(imported),
                "duplicateSourcesResolved": duplicate_sources,
                "existingRecordsPreserved": len(existing_originals),
                "childRecordsPreserved": len(state.get("records", [])),
                "backup": str(backup) if backup else None,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
