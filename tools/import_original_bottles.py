#!/usr/bin/env python3
"""Import original collection bottles from the lab workbook into app state."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import tempfile
from datetime import date, datetime
from pathlib import Path

from openpyxl import load_workbook


ROOT = Path(__file__).resolve().parents[1]
STATE_FILE = ROOT / "data" / "state.json"

HEADER_MAP = {
    "条形码": "barcode",
    "采集号": "collectionNo",
    "采集人": "collector",
    "采集日期": "collectionDate",
    "采集时段": "collectionTime",
    "采集方法": "method",
    "国家": "country",
    "省市": "province",
    "区县": "county",
    "地点": "locality",
    "小标签地点": "labelLocality",
    "生境": "habitat",
    "起点海拔": "elevationStart",
    "终点海拔": "elevationEnd",
    "经度东经E": "longitudeStart",
    "纬度北纬N": "latitudeStart",
    "终点经度E": "longitudeEnd",
    "终点纬度N": "latitudeEnd",
    "保藏状态": "preservationStatus",
    "保藏地点": "preservationLocation",
    "保藏方式": "preservationMethod",
    "标本属性": "specimenAttribute",
    "录入员": "dataEntryBy",
    "录入日期": "dataEntryDate",
    "个体数量": "quantity",
    "蚤蝇挑选人": "phoridaeSorter",
    "鼓翅蝇挑选人": "ulidiidaeSorter",
    "蚤蝇挑选日期": "phoridaeSortDate",
    "鼓翅蝇挑时间": "ulidiidaeSortDate",
    "有瓣蝇": "calyptrataeStatus",
    "状态": "sourceStatus",
}


def text_value(value) -> str:
    if value is None:
        return ""
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, date):
        return value.isoformat()
    return str(value).strip()


def number_value(value):
    if value in (None, ""):
        return None
    if isinstance(value, (int, float)):
        return value
    try:
        return float(str(value).strip())
    except ValueError:
        return text_value(value)


def atomic_write(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(
        prefix="state-import-", suffix=".json", dir=path.parent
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


def import_workbook(workbook_path: Path) -> list[dict]:
    workbook = load_workbook(workbook_path, read_only=True, data_only=True)
    sheet = workbook["Sheet1"]
    rows = list(sheet.iter_rows(values_only=True))
    if not rows:
        raise ValueError("Sheet1 为空")

    headers = list(rows[0])
    header_indexes = {header: index for index, header in enumerate(headers)}
    imported_at = datetime.now().astimezone().isoformat(timespec="seconds")
    original_bottles = []

    for source_row, row in enumerate(rows[1:], start=2):
        def get(header: str):
            index = header_indexes.get(header)
            if index is None or index >= len(row):
                return None
            return row[index]

        barcode = text_value(get("条形码"))
        collection_no = text_value(get("采集号"))
        if not barcode and not collection_no:
            continue

        bottle_no = barcode or collection_no
        record = {key: None for key in HEADER_MAP.values()}
        for header, key in HEADER_MAP.items():
            value = get(header)
            if key in {
                "elevationStart",
                "elevationEnd",
                "longitudeStart",
                "latitudeStart",
                "longitudeEnd",
                "latitudeEnd",
                "quantity",
            }:
                record[key] = number_value(value)
            else:
                record[key] = text_value(value)

        missing_collection_data = not any(
            [
                record.get("collector"),
                record.get("collectionDate"),
                record.get("locality"),
                record.get("province"),
            ]
        )
        status = "待补录" if missing_collection_data else "原瓶"
        record.update(
            {
                "id": f"original-{bottle_no}",
                "recordType": "originalBottle",
                "bottleNo": bottle_no,
                "originalBottle": bottle_no,
                "barcode": bottle_no,
                "status": status,
                "cabinet": "",
                "shelf": "",
                "box": "",
                "slot": "",
                "sourceFile": workbook_path.name,
                "sourceSheet": "Sheet1",
                "sourceRow": source_row,
                "sourceRaw": {
                    header: text_value(row[index])
                    for index, header in enumerate(headers)
                    if index < len(row) and row[index] not in (None, "")
                },
                "createdAt": imported_at,
                "updatedAt": imported_at,
                "history": [
                    {
                        "at": imported_at,
                        "type": "imported",
                        "message": f"从 {workbook_path.name} 导入",
                    }
                ],
            }
        )
        original_bottles.append(record)

    duplicates = {
        value
        for value in {record["bottleNo"] for record in original_bottles}
        if sum(
            1 for item in original_bottles if item["bottleNo"] == value
        )
        > 1
    }
    if duplicates:
        raise ValueError(f"原瓶号重复: {sorted(duplicates)[:10]}")
    return original_bottles


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("workbook", type=Path)
    args = parser.parse_args()
    workbook_path = args.workbook.resolve()
    if not workbook_path.exists():
        raise FileNotFoundError(workbook_path)

    if STATE_FILE.exists():
        backup = STATE_FILE.with_name("state.before-original-import.json")
        shutil.copy2(STATE_FILE, backup)
        with STATE_FILE.open("r", encoding="utf-8") as handle:
            state = json.load(handle)
    else:
        state = {"meta": {}, "records": [], "activity": []}

    originals = import_workbook(workbook_path)
    state["originalBottles"] = originals
    state["records"] = [
        record
        for record in state.get("records", [])
        if not record.get("isSample")
    ]
    state.setdefault("activity", [])
    now = datetime.now().astimezone().isoformat(timespec="seconds")
    state["activity"].insert(
        0,
        {
            "id": f"import-originals-{now}",
            "type": "imported",
            "message": f"导入 {len(originals)} 个原始采集瓶",
            "at": now,
            "recordId": "",
        },
    )
    state["activity"] = state["activity"][:300]
    state.setdefault("meta", {}).update(
        {
            "version": 3,
            "originalBottleCount": len(originals),
            "sourceWorkbook": workbook_path.name,
            "sourceImportedAt": now,
            "updatedAt": now,
        }
    )
    atomic_write(STATE_FILE, state)
    print(
        json.dumps(
            {
                "imported": len(originals),
                "complete": sum(1 for record in originals if record["status"] == "原瓶"),
                "needsData": sum(
                    1 for record in originals if record["status"] == "待补录"
                ),
                "stateFile": str(STATE_FILE),
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
