#!/usr/bin/env python3
"""Build the app's Diptera species catalog from the latest checklist."""

from __future__ import annotations

import argparse
import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from openpyxl import load_workbook


GROUP_FAMILIES = {
    "CAL": [
        ("Muscidae", "MUSC"),
        ("Anthomyiidae", "ANTH"),
        ("Fanniidae", "FANN"),
        ("Scathophagidae", "SCAT"),
        ("Calliphoridae", "CALL"),
        ("Sarcophagidae", "SARC"),
        ("Tachinidae", "TACH"),
        ("Rhinophoridae", "RHIN"),
        ("Oestridae", "OEST"),
        ("Hippoboscidae", "HIPP"),
        ("Nycteribiidae", "NYCT"),
        ("Streblidae", "STRE"),
    ],
    "PHO": [
        ("Phoridae", "PHO"),
    ],
    # Sepsidae is the lab's 鼓翅蝇科.
    "ULI": [
        ("Sepsidae", "SEPS"),
    ],
}


def text(value) -> str:
    return str(value or "").strip()


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("workbook", type=Path)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path(__file__).resolve().parents[1]
        / "public"
        / "taxonomy-catalog.json",
    )
    args = parser.parse_args()

    workbook_path = args.workbook.resolve()
    if not workbook_path.exists():
        raise FileNotFoundError(workbook_path)

    family_to_group = {
        family_latin: group
        for group, entries in GROUP_FAMILIES.items()
        for family_latin, _ in entries
    }
    family_code = {
        family_latin: code
        for entries in GROUP_FAMILIES.values()
        for family_latin, code in entries
    }
    grouped: dict[str, dict[str, dict[str, dict]]] = {
        group: {family_latin: {} for family_latin, _ in entries}
        for group, entries in GROUP_FAMILIES.items()
    }
    family_chinese: dict[str, str] = {}

    workbook = load_workbook(workbook_path, read_only=True, data_only=True)
    sheet = workbook.active
    headers = [text(value) for value in next(sheet.iter_rows(min_row=1, max_row=1, values_only=True))]
    header_index = {name: index for index, name in enumerate(headers)}
    required = [
        "物种拉丁名",
        "物种中文名",
        "科拉丁名",
        "科中文名",
        "属拉丁名",
        "属中文名",
    ]
    missing_headers = [name for name in required if name not in header_index]
    if missing_headers:
        raise ValueError(f"缺少字段: {missing_headers}")

    for row in sheet.iter_rows(min_row=2, values_only=True):
        def get(header: str) -> str:
            index = header_index[header]
            return text(row[index]) if index < len(row) else ""

        family_latin = get("科拉丁名")
        group = family_to_group.get(family_latin)
        if not group:
            continue
        species_latin = get("物种拉丁名")
        species_chinese = get("物种中文名")
        genus_latin = get("属拉丁名")
        genus_chinese = get("属中文名")
        if not species_latin or not genus_latin:
            raise ValueError(f"物种名或属名称为空: {row}")
        parts = species_latin.split(maxsplit=1)
        if len(parts) != 2 or parts[0] != genus_latin:
            raise ValueError(
                f"物种拉丁名与属名不匹配: {species_latin} / {genus_latin}"
            )
        epithet = parts[1]
        family_chinese[family_latin] = get("科中文名")
        genera = grouped[group][family_latin]
        genus = genera.setdefault(
            genus_latin,
            {
                "latin": genus_latin,
                "chinese": genus_chinese,
                "species": [],
            },
        )
        if genus_chinese and not genus["chinese"]:
            genus["chinese"] = genus_chinese
        if genus_chinese and genus["chinese"] != genus_chinese:
            raise ValueError(
                f"同一属存在不同中文名: {genus_latin} "
                f"{genus['chinese']} / {genus_chinese}"
            )
        genus["species"].append(
            {
                "latin": species_latin,
                "epithet": epithet,
                "chinese": species_chinese,
            }
        )

    group_names = {
        "CAL": "有瓣蝇类",
        "PHO": "蚤蝇科",
        "ULI": "鼓翅蝇类",
    }
    output_groups = {}
    total_species = 0
    total_genera = 0
    total_families = 0
    for group, family_specs in GROUP_FAMILIES.items():
        families = []
        for family_latin, code in family_specs:
            genera = list(grouped[group][family_latin].values())
            for genus in genera:
                genus["species"].sort(key=lambda item: item["latin"])
            genera.sort(key=lambda item: item["latin"])
            species_count = sum(len(genus["species"]) for genus in genera)
            families.append(
                {
                    "latin": family_latin,
                    "chinese": family_chinese[family_latin],
                    "code": code,
                    "genera": genera,
                }
            )
            total_genera += len(genera)
            total_species += species_count
        total_families += len(families)
        output_groups[group] = {
            "name": group_names[group],
            "families": families,
        }

    if total_species != 4828:
        raise ValueError(f"预期 4828 个物种，实际 {total_species}")

    payload = {
        "version": 1,
        "source": workbook_path.name,
        "sourceModifiedAt": datetime.fromtimestamp(
            workbook_path.stat().st_mtime
        ).isoformat(timespec="seconds"),
        "counts": {
            "groups": len(output_groups),
            "families": total_families,
            "genera": total_genera,
            "species": total_species,
        },
        "groups": output_groups,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8",
    )
    print(
        json.dumps(
            {
                "output": str(args.output),
                "bytes": args.output.stat().st_size,
                **payload["counts"],
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
