#!/usr/bin/env python3
"""Local collection manager for bottle-level insect specimen tracking."""

from __future__ import annotations

import argparse
import json
import os
import socket
import tempfile
import threading
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT / "public"
DATA_DIR = ROOT / "data"
STATE_FILE = DATA_DIR / "state.json"
STATE_LOCK = threading.Lock()
MAX_BODY_BYTES = 24 * 1024 * 1024


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def sample_record(
    *,
    record_id: str,
    bottle_no: str,
    original_bottle: str,
    parent_bottle: str,
    group: str,
    family: str,
    family_latin: str,
    genus: str = "",
    species: str = "",
    rank: str,
    det_status: str,
    cabinet: str,
    shelf: str,
    box: str,
    slot: str,
) -> dict:
    timestamp = utc_now()
    return {
        "id": record_id,
        "bottleNo": bottle_no,
        "originalBottle": original_bottle,
        "parentBottle": parent_bottle,
        "group": group,
        "family": family,
        "familyLatin": family_latin,
        "subfamily": "",
        "subfamilyLatin": "",
        "genus": genus,
        "subgenus": "",
        "speciesGroup": "",
        "species": species,
        "rank": rank,
        "detStatus": det_status,
        "determiner": "示例记录",
        "detDate": "2026-12-11",
        "collectionDate": "2025-05-29",
        "locality": "福建 · 武夷山",
        "collector": "示例记录",
        "method": "扫网",
        "habitat": "林缘",
        "bottleType": "单头",
        "quantity": 1,
        "dnaId": "",
        "cabinet": cabinet,
        "shelf": shelf,
        "box": box,
        "slot": slot,
        "notes": "示例数据，可在设置中清除。",
        "isSample": True,
        "createdAt": timestamp,
        "updatedAt": timestamp,
        "history": [
            {
                "at": timestamp,
                "type": "created",
                "message": "创建示例瓶记录",
            }
        ],
    }


def default_state() -> dict:
    records = [
        sample_record(
            record_id="sample-calliphora-vicina",
            bottle_no="25-529-CAL01-CALL",
            original_bottle="20250529",
            parent_bottle="25-529-CAL01",
            group="CAL",
            family="丽蝇科",
            family_latin="Calliphoridae",
            genus="Calliphora",
            species="vicina",
            rank="种",
            det_status="已确认",
            cabinet="A柜",
            shelf="2层",
            box="1盒",
            slot="03位",
        ),
        sample_record(
            record_id="sample-calliphora-sp02",
            bottle_no="25-529-CAL01-CALL-02",
            original_bottle="20250529",
            parent_bottle="25-529-CAL01-CALL",
            group="CAL",
            family="丽蝇科",
            family_latin="Calliphoridae",
            genus="Calliphora",
            species="sp. 02",
            rank="形态种",
            det_status="暂定",
            cabinet="A柜",
            shelf="2层",
            box="1盒",
            slot="04位",
        ),
        sample_record(
            record_id="sample-sarcophaga-sp01",
            bottle_no="25-529-CAL01-SARC-01",
            original_bottle="20250529",
            parent_bottle="25-529-CAL01",
            group="CAL",
            family="麻蝇科",
            family_latin="Sarcophagidae",
            genus="Sarcophaga",
            species="sp. 01",
            rank="形态种",
            det_status="待复核",
            cabinet="B柜",
            shelf="1层",
            box="2盒",
            slot="07位",
        ),
        sample_record(
            record_id="sample-phoridae-01",
            bottle_no="26-630-PHO-01",
            original_bottle="20260630",
            parent_bottle="26-630",
            group="PHO",
            family="蚤蝇科",
            family_latin="Phoridae",
            rank="科",
            det_status="待鉴定",
            cabinet="B柜",
            shelf="1层",
            box="3盒",
            slot="12位",
        ),
        sample_record(
            record_id="sample-musca-sp01",
            bottle_no="26-630-CAL-01",
            original_bottle="20260630",
            parent_bottle="26-630",
            group="CAL",
            family="蝇科",
            family_latin="Muscidae",
            genus="Musca",
            species="sp. 01",
            rank="形态种",
            det_status="暂定",
            cabinet="C柜",
            shelf="1层",
            box="1盒",
            slot="05位",
        ),
    ]
    return {
        "meta": {
            "version": 2,
            "name": "沈阳大学生命科学与工程学院双翅目标本库",
            "updatedAt": utc_now(),
        },
        "records": records,
        "originalBottles": [],
        "activity": [
            {
                "id": f"sample-activity-{index}",
                "type": "created",
                "message": f"创建示例瓶 {record['bottleNo']}",
                "at": record["createdAt"],
                "recordId": record["id"],
            }
            for index, record in enumerate(records, start=1)
        ],
    }


def read_state() -> dict:
    with STATE_LOCK:
        if not STATE_FILE.exists():
            state = default_state()
            write_state_unlocked(state)
            return state
        with STATE_FILE.open("r", encoding="utf-8") as handle:
            return json.load(handle)


def write_state_unlocked(state: dict) -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    fd, temp_name = tempfile.mkstemp(
        prefix="state-", suffix=".json", dir=DATA_DIR
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            json.dump(state, handle, ensure_ascii=False, indent=2)
            handle.write("\n")
        os.replace(temp_name, STATE_FILE)
    except Exception:
        try:
            os.unlink(temp_name)
        except OSError:
            pass
        raise


def write_state(state: dict) -> None:
    with STATE_LOCK:
        write_state_unlocked(state)


class AppHandler(SimpleHTTPRequestHandler):
    server_version = "SpecimenLocator/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(PUBLIC_DIR), **kwargs)

    def do_GET(self) -> None:
        path = urlparse(self.path).path
        if path == "/api/health":
            self.send_json({"ok": True, "time": utc_now()})
            return
        if path == "/api/state":
            try:
                self.send_json(read_state())
            except Exception as exc:
                self.send_json(
                    {"error": f"读取数据失败: {exc}"},
                    status=HTTPStatus.INTERNAL_SERVER_ERROR,
                )
            return
        if path.startswith("/api/"):
            self.send_json({"error": "接口不存在"}, status=HTTPStatus.NOT_FOUND)
            return
        super().do_GET()

    def do_PUT(self) -> None:
        path = urlparse(self.path).path
        if path != "/api/state":
            self.send_json({"error": "接口不存在"}, status=HTTPStatus.NOT_FOUND)
            return
        try:
            body = self.read_body()
            state = json.loads(body.decode("utf-8"))
            if not isinstance(state, dict):
                raise ValueError("数据根节点必须是对象")
            if not isinstance(state.get("records"), list):
                raise ValueError("缺少 records 数组")
            state.setdefault("meta", {})
            state["meta"]["updatedAt"] = utc_now()
            state.setdefault("activity", [])
            write_state(state)
            self.send_json({"ok": True, "updatedAt": state["meta"]["updatedAt"]})
        except json.JSONDecodeError:
            self.send_json(
                {"error": "JSON 格式错误"},
                status=HTTPStatus.BAD_REQUEST,
            )
        except ValueError as exc:
            self.send_json(
                {"error": str(exc)},
                status=HTTPStatus.BAD_REQUEST,
            )
        except Exception as exc:
            self.send_json(
                {"error": f"保存失败: {exc}"},
                status=HTTPStatus.INTERNAL_SERVER_ERROR,
            )

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self.send_header("Allow", "GET, PUT, OPTIONS")
        self.end_headers()

    def read_body(self) -> bytes:
        length_text = self.headers.get("Content-Length", "0")
        try:
            length = int(length_text)
        except ValueError as exc:
            raise ValueError("无效的 Content-Length") from exc
        if length < 0 or length > MAX_BODY_BYTES:
            raise ValueError("请求体过大")
        return self.rfile.read(length)

    def send_json(self, payload: dict, status: HTTPStatus = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, fmt: str, *args) -> None:
        print(f"[{self.log_date_time_string()}] {fmt % args}")


def local_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
            sock.connect(("8.8.8.8", 80))
            return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"


def main() -> None:
    parser = argparse.ArgumentParser(description="Run specimen locator server")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--host", default="0.0.0.0")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    read_state()

    server = ThreadingHTTPServer((args.host, args.port), AppHandler)
    print("沈阳大学生命科学与工程学院双翅目标本库已启动")
    print(f"本机: http://127.0.0.1:{args.port}")
    if args.host == "0.0.0.0":
        print(f"局域网: http://{local_ip()}:{args.port}")
    print("按 Ctrl+C 停止。")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n正在停止。")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
