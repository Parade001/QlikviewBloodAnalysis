#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
FineReport 11.0 Local Debug MCP Server (Stdio JSON-RPC 2.0, zero third-party deps).

Tools exposed:
  1. fr_server_status       - Inspect FineReport 11 install, local Tomcat port 8075, deployed reportlets & preview URLs
  2. fr_validate_cpt        - Static XML/FR11-schema/overlap/security validation + real FR11 Java WorkBook.readStream check
  3. fr_deploy_cpts         - Sync workspace .cpt templates into FineReport 11 webroot/WEB-INF/reportlets/<folder>
  4. fr_inspect_cpt         - Fast static inspection of sheets, datasets, SQL queries, styles & parameter widgets
  5. fr_read_logs           - Tail FineReport 11 local logs (out.log, error.log, fanruan.log) with optional keyword filter
"""
from __future__ import annotations

import glob
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from datetime import datetime
from typing import Any

# Force UTF-8 stdio on Windows
if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
FINEREPORT_HOME = os.environ.get("FINEREPORT_HOME", r"C:\FineReport_11.0")
WORKSPACE_ROOT = os.environ.get("WORKSPACE_ROOT", os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..")))
DEFAULT_CPT_SRC_DIR = os.path.join(WORKSPACE_ROOT, "03_高级程序员", "帆软CPT报表工程包")
DEFAULT_SQL_DIR = os.path.join(WORKSPACE_ROOT, "02_DBA架构师", "SAP_HANA可执行数据库运行脚本包")
DEFAULT_SUBFOLDER = os.environ.get("FINEREPORT_REPORTLET_SUBFOLDER", "SM_FFI")
DEFAULT_PORT = int(os.environ.get("FINEREPORT_PORT", "8075"))


def _resolve_cpt_paths(target: str | None) -> list[str]:
    if not target or target.strip().lower() in ("all", "*"):
        return sorted(glob.glob(os.path.join(DEFAULT_CPT_SRC_DIR, "*.cpt")))
    t = target.strip()
    if os.path.isfile(t):
        return [os.path.abspath(t)]
    cand1 = os.path.join(DEFAULT_CPT_SRC_DIR, t)
    if os.path.isfile(cand1):
        return [os.path.abspath(cand1)]
    if not t.lower().endswith(".cpt"):
        cand2 = os.path.join(DEFAULT_CPT_SRC_DIR, t + ".cpt")
        if os.path.isfile(cand2):
            return [os.path.abspath(cand2)]
    cand3 = os.path.join(FINEREPORT_HOME, "webapps", "webroot", "WEB-INF", "reportlets", t)
    if os.path.isfile(cand3):
        return [os.path.abspath(cand3)]
    return [os.path.abspath(t)]


def _static_validate_cpt(path: str) -> dict[str, Any]:
    res: dict[str, Any] = {
        "file": os.path.basename(path),
        "path": path,
        "xml_ok": False,
        "errors": [],
        "warnings": [],
        "stats": {},
    }
    if not os.path.isfile(path):
        res["errors"].append(f"File not found: {path}")
        return res

    raw = open(path, "r", encoding="utf-8").read()
    try:
        root = ET.fromstring(raw.encode("utf-8"))
        res["xml_ok"] = True
    except ET.ParseError as e:
        res["errors"].append(f"XML ParseError: {e}")
        return res

    if root.tag != "WorkBook":
        res["errors"].append(f"Root tag must be <WorkBook>, got <{root.tag}>")

    # 1. Check FR11 fatal nested <RowHeight>/<ColumnWidth> anti-pattern
    sheets = root.findall("./Report")
    total_cells = 0
    for sh in sheets:
        sh_name = sh.attrib.get("name", "unnamed")
        rh = sh.find("./RowHeight")
        cw = sh.find("./ColumnWidth")
        if rh is not None and len(list(rh)) > 0:
            res["errors"].append(
                f"Sheet '{sh_name}': nested child tags inside <RowHeight> break FR11 XMLableReader (must be comma-separated CDATA list)."
            )
        if cw is not None and len(list(cw)) > 0:
            res["errors"].append(
                f"Sheet '{sh_name}': nested child tags inside <ColumnWidth> break FR11 XMLableReader (must be comma-separated CDATA list)."
            )

        # 2. Check 2D cell grid overlaps
        occupied: dict[tuple[int, int], str] = {}
        cells = sh.findall("./CellElementList/C")
        total_cells += len(cells)
        for c in cells:
            col = int(c.attrib.get("c", "0"))
            row = int(c.attrib.get("r", "0"))
            cs = int(c.attrib.get("cs", "1"))
            rs = int(c.attrib.get("rs", "1"))
            for rr in range(row, row + rs):
                for cc in range(col, col + cs):
                    if (rr, cc) in occupied:
                        res["errors"].append(
                            f"Sheet '{sh_name}': cell overlap at (r={rr}, c={cc}) between {occupied[(rr, cc)]} and (r={row},c={col},rs={rs},cs={cs})"
                        )
                    occupied[(rr, cc)] = f"(r={row},c={col},rs={rs},cs={cs})"

        # Check legacy Formula tag
        for o in sh.findall(".//O"):
            if o.attrib.get("t") == "Formula":
                res["warnings"].append(
                    f"Sheet '{sh_name}': legacy <O t='Formula'> detected; FR11 prefers <O t='XMLable' class='com.fr.base.Formula'>."
                )
                break

    # 2b. Check CoreDecimalFormat patterns & Style padding units (paddingLeft/Right are in PIXELS, not FU!)
    for st_el in root.findall(".//StyleList/Style"):
        for pk in ("paddingLeft", "paddingRight"):
            pv = st_el.attrib.get(pk)
            if pv is not None and pv.isdigit() and int(pv) > 200:
                res["errors"].append(
                    f"Style {pk}='{pv}' is abnormally large (>200px) — FineReport padding is in pixels, not FU!"
                )
        fmt_el = st_el.find("./Format")
        if fmt_el is not None and fmt_el.attrib.get("class") == "com.fr.base.CoreDecimalFormat":
            pat = (fmt_el.text or "").strip()
            if pat.count(";") > 1:
                res["errors"].append(
                    f"Invalid Java DecimalFormat pattern '{pat}': >1 ';' causes FR11 SynchronizedStyleList to abort ALL styles!"
                )

    # 3. Check ParameterUI widget overlaps & uppercase <WidgetValue>
    if "<WidgetValue>" in raw:
        res["warnings"].append("Uppercase <WidgetValue> detected; FR11 WParameterLayout uses lowercase <widgetValue>.")

    rects: list[tuple[str, int, int, int, int]] = []
    for bw in root.findall("./ReportParameterAttr/ParameterUI/Layout/Widget"):
        iw = bw.find("./InnerWidget")
        wn_el = iw.find("./WidgetName") if iw is not None else None
        wn = wn_el.attrib.get("name", "?") if wn_el is not None else "?"
        ba = bw.find("./BoundsAttr")
        if ba is not None:
            x, y, w, h = int(ba.attrib["x"]), int(ba.attrib["y"]), int(ba.attrib["width"]), int(ba.attrib["height"])
            for on, ox, oy, ow, oh in rects:
                if not (x + w <= ox or ox + ow <= x or y + h <= oy or oy + oh <= y):
                    res["errors"].append(f"ParameterUI widget overlap: {wn}({x},{y},{w},{h}) vs {on}({ox},{oy},{ow},{oh})")
            rects.append((wn, x, y, w, h))

    # 4. Security & SQL sanity checks
    if re.search(r"jdbc:sap://\d+\.", raw, re.I):
        res["errors"].append("Security violation: hardcoded HANA IP address found in .cpt")
    if re.search(r"SELECT\s+\$\{p_", raw, re.I) or re.search(r"GROUP\s+BY\s+\$\{p_", raw, re.I):
        res["errors"].append("SQL injection risk: raw ${p_...} interpolation in SELECT/GROUP BY")

    tds = root.findall("./TableDataMap/TableData")
    is_entry = os.path.basename(path).startswith("06_")
    if not is_entry and tds:
        for td in tds:
            tname = td.attrib.get("name", "")
            q = td.findtext("./Query") or ""
            if not tname.startswith("ds_dict_") and tname != "ds_user_perm":
                if "ADS.V_FR_AUTH_USER_SCOPE" not in q:
                    res["warnings"].append(f"Dataset '{tname}': missing ADS.V_FR_AUTH_USER_SCOPE row-level auth filter")

    res["stats"] = {
        "bytes": os.path.getsize(path),
        "sheets": len(sheets),
        "datasets": len(tds),
        "paramWidgets": len(rects),
        "cells": total_cells,
    }
    return res


def _prepare_isolated_webinf() -> str:
    env_webinf = os.path.join(tempfile.gettempdir(), "fr11_mcp_env", "WEB-INF")
    dst_finedb = os.path.join(env_webinf, "embed", "finedb")
    os.makedirs(dst_finedb, exist_ok=True)
    # Refresh snapshot only if db.script is missing so startup stays fast & never touches live db.lck
    if not os.path.isfile(os.path.join(dst_finedb, "db.script")):
        src_finedb = os.path.join(FINEREPORT_HOME, "webapps", "webroot", "WEB-INF", "embed", "finedb")
        for fn in ("db.properties", "db.script", "db.lobs"):
            sp = os.path.join(src_finedb, fn)
            if os.path.isfile(sp):
                shutil.copy2(sp, os.path.join(dst_finedb, fn))
        pp = os.path.join(dst_finedb, "db.properties")
        if os.path.isfile(pp):
            txt = open(pp, "r", encoding="utf-8", errors="replace").read().replace("modified=yes", "modified=no")
            open(pp, "w", encoding="utf-8").write(txt)
    # Clean any stale lck from previous crashed JVM
    lck = os.path.join(dst_finedb, "db.lck")
    if os.path.isfile(lck):
        try:
            os.remove(lck)
        except OSError:
            pass
    return env_webinf


def _run_fr11_engine_check(paths: list[str]) -> dict[str, Any]:
    java_exe = os.path.join(FINEREPORT_HOME, "jre", "bin", "java.exe")
    bin_dir = os.path.join(FINEREPORT_HOME, "bin")
    verify_js = os.path.join(SCRIPT_DIR, "verify_engine.js")
    fr11_cp_dir = os.path.join(SCRIPT_DIR, "fr11_cp")

    if not os.path.isfile(java_exe):
        return {"ran": False, "error": f"FineReport 11 JRE not found at {java_exe}"}

    scratch_webinf = _prepare_isolated_webinf()
    manifest_file = os.path.join(tempfile.gettempdir(), "fr11_mcp_env", "verify_manifest.txt")
    with open(manifest_file, "w", encoding="utf-8") as mf:
        mf.write("\n".join(paths) + "\n")

    cp = ";".join([
        fr11_cp_dir,
        r"..\jre\lib\*",
        r"..\.install4j\*",
        r"..\lib\*",
        r"..\server\lib\*",
        r"..\webapps\webroot\WEB-INF\lib\*",
        r"..\webapps\webroot\WEB-INF\customLib\*",
        r"..\webapps\webroot\WEB-INF\classes",
    ])
    cmd = [
        java_exe,
        "-Dfile.encoding=UTF-8",
        "-Xms256m",
        "-Xmx1024m",
        "-cp",
        cp,
        "jdk.nashorn.tools.Shell",
        verify_js,
        "--",
        scratch_webinf,
        manifest_file,
    ]
    proc = subprocess.run(
        cmd,
        cwd=bin_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=90,
    )
    results: list[dict[str, Any]] = []
    fatal: dict[str, Any] | None = None
    style_errors: list[str] = []
    for line in (proc.stdout + "\n" + proc.stderr).splitlines():
        if "[StyleList] read style list failed" in line:
            style_errors.append(line.strip())
        elif line.startswith("__FR_RESULT__:"):
            try:
                results.append(json.loads(line[len("__FR_RESULT__:"):]))
            except json.JSONDecodeError:
                results.append({"raw": line})
        elif line.startswith("__FR_FATAL__:"):
            try:
                fatal = json.loads(line[len("__FR_FATAL__:"):])
            except json.JSONDecodeError:
                fatal = {"raw": line}
    return {
        "ran": True,
        "exit_code": proc.returncode if not style_errors else 1,
        "style_errors": style_errors,
        "results": results,
        "fatal": fatal,
    }


def tool_fr_server_status(args: dict[str, Any]) -> dict[str, Any]:
    port = int(args.get("port", DEFAULT_PORT))
    subfolder = str(args.get("subfolder", DEFAULT_SUBFOLDER)).strip("/\\")
    bin_dir = os.path.join(FINEREPORT_HOME, "bin")
    reportlets_dir = os.path.join(FINEREPORT_HOME, "webapps", "webroot", "WEB-INF", "reportlets")
    target_dir = os.path.join(reportlets_dir, subfolder) if subfolder else reportlets_dir

    # Check if local FineReport Tomcat port is accepting TCP connections
    port_open = False
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=1.0):
            port_open = True
    except OSError:
        port_open = False

    deployed: list[dict[str, Any]] = []
    if os.path.isdir(target_dir):
        for p in sorted(glob.glob(os.path.join(target_dir, "*.cpt"))):
            bn = os.path.basename(p)
            rel = f"{subfolder}/{bn}" if subfolder else bn
            deployed.append({
                "file": bn,
                "path": p,
                "bytes": os.path.getsize(p),
                "modified": datetime.fromtimestamp(os.path.getmtime(p)).isoformat(timespec="seconds"),
                "preview_url": f"http://localhost:{port}/webroot/decision/view/report?viewlet={rel}",
            })

    return {
        "finereport_home": FINEREPORT_HOME,
        "installed": os.path.isdir(bin_dir),
        "jre_exists": os.path.isfile(os.path.join(FINEREPORT_HOME, "jre", "bin", "java.exe")),
        "designer_bat": os.path.join(bin_dir, "designer.bat"),
        "local_server_port": port,
        "local_server_listening": port_open,
        "reportlets_target_dir": target_dir,
        "deployed_count": len(deployed),
        "deployed_cpts": deployed,
        "workspace_cpt_dir": DEFAULT_CPT_SRC_DIR,
    }


def tool_fr_validate_cpt(args: dict[str, Any]) -> dict[str, Any]:
    target = args.get("target", "all")
    run_engine = bool(args.get("run_engine", True))
    paths = _resolve_cpt_paths(target)
    static_results = [_static_validate_cpt(p) for p in paths]
    out: dict[str, Any] = {
        "checked_count": len(paths),
        "static_all_passed": all(r["xml_ok"] and len(r["errors"]) == 0 for r in static_results),
        "static_results": static_results,
    }
    if run_engine and paths:
        engine_res = _run_fr11_engine_check(paths)
        out["fr11_engine_check"] = engine_res
        out["engine_all_passed"] = (
            engine_res.get("ran", False)
            and engine_res.get("exit_code") == 0
            and len(engine_res.get("results", [])) == len(paths)
            and all(item.get("ok") for item in engine_res.get("results", []))
        )
    return out


def tool_fr_deploy_cpts(args: dict[str, Any]) -> dict[str, Any]:
    target = args.get("target", "all")
    subfolder = str(args.get("subfolder", DEFAULT_SUBFOLDER)).strip("/\\")
    paths = _resolve_cpt_paths(target)
    dst_dir = os.path.join(FINEREPORT_HOME, "webapps", "webroot", "WEB-INF", "reportlets", subfolder)
    os.makedirs(dst_dir, exist_ok=True)

    synced: list[dict[str, Any]] = []
    for src in paths:
        if not os.path.isfile(src):
            synced.append({"source": src, "ok": False, "error": "Source file not found"})
            continue
        bn = os.path.basename(src)
        dst = os.path.join(dst_dir, bn)
        shutil.copy2(src, dst)
        synced.append({
            "file": bn,
            "ok": True,
            "source": src,
            "destination": dst,
            "bytes": os.path.getsize(dst),
            "preview_url": f"http://localhost:{DEFAULT_PORT}/webroot/decision/view/report?viewlet={subfolder}/{bn}",
        })
    return {
        "destination_dir": dst_dir,
        "synced_count": sum(1 for x in synced if x.get("ok")),
        "items": synced,
    }


def tool_fr_inspect_cpt(args: dict[str, Any]) -> dict[str, Any]:
    target = args.get("target")
    include_sql = bool(args.get("include_sql", False))
    paths = _resolve_cpt_paths(target)
    if not paths or not os.path.isfile(paths[0]):
        return {"error": f"CPT not found: {target}"}
    path = paths[0]
    root = ET.parse(path).getroot()

    datasets = []
    for td in root.findall("./TableDataMap/TableData"):
        item: dict[str, Any] = {
            "name": td.attrib.get("name"),
            "class": td.attrib.get("class"),
            "connection": td.findtext("./Connection/DatabaseName"),
            "params": [p.find("./Attributes").attrib.get("name") for p in td.findall("./Parameters/Parameter") if p.find("./Attributes") is not None],
        }
        if include_sql:
            item["query"] = (td.findtext("./Query") or "").strip()
        datasets.append(item)

    sheets = []
    for sh in root.findall("./Report"):
        cells = sh.findall("./CellElementList/C")
        max_r = max((int(c.attrib.get("r", "0")) + int(c.attrib.get("rs", "1")) for c in cells), default=0)
        max_c = max((int(c.attrib.get("c", "0")) + int(c.attrib.get("cs", "1")) for c in cells), default=0)
        sheets.append({
            "name": sh.attrib.get("name"),
            "rows": max_r,
            "cols": max_c,
            "cell_count": len(cells),
            "has_row_height_cdata": bool((sh.findtext("./RowHeight") or "").strip()),
            "has_col_width_cdata": bool((sh.findtext("./ColumnWidth") or "").strip()),
        })

    widgets = []
    for bw in root.findall("./ReportParameterAttr/ParameterUI/Layout/Widget"):
        iw = bw.find("./InnerWidget")
        wn = iw.find("./WidgetName").attrib.get("name") if iw is not None and iw.find("./WidgetName") is not None else "?"
        ba = bw.find("./BoundsAttr")
        widgets.append({
            "name": wn,
            "class": iw.attrib.get("class") if iw is not None else None,
            "bounds": dict(ba.attrib) if ba is not None else {},
        })

    return {
        "file": os.path.basename(path),
        "path": path,
        "bytes": os.path.getsize(path),
        "style_count": len(root.findall("./ReportAttrSet/StyleList/Style")) + len(root.findall("./StyleList/Style")),
        "sheets": sheets,
        "datasets": datasets,
        "parameter_widgets": widgets,
    }


def tool_fr_read_logs(args: dict[str, Any]) -> dict[str, Any]:
    log_name = str(args.get("log", "error")).lower()
    lines_n = max(1, min(int(args.get("lines", 80)), 500))
    keyword = str(args.get("keyword", "")).strip()

    candidates = {
        "error": os.path.join(FINEREPORT_HOME, "bin", "error.log"),
        "out": os.path.join(FINEREPORT_HOME, "bin", "out.log"),
        "fanruan": os.path.join(FINEREPORT_HOME, "logs", "fanruan.log"),
    }
    log_path = candidates.get(log_name)
    if not log_path:
        return {"error": f"Unknown log '{log_name}'. Choose one of: error, out, fanruan."}
    if not os.path.isfile(log_path):
        return {"log": log_name, "path": log_path, "exists": False, "content": ""}

    all_lines = open(log_path, "r", encoding="utf-8", errors="replace").read().splitlines()
    if keyword:
        all_lines = [ln for ln in all_lines if keyword.lower() in ln.lower()]
    tail = all_lines[-lines_n:]
    return {
        "log": log_name,
        "path": log_path,
        "exists": True,
        "total_matched_lines": len(all_lines),
        "returned_lines": len(tail),
        "content": "\n".join(tail),
    }


TOOLS: list[dict[str, Any]] = [
    {
        "name": "fr_server_status",
        "description": "Check local FineReport 11.0 installation, Tomcat port 8075 status, deployed SM_FFI .cpt reportlets, and preview URLs.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "port": {"type": "integer", "description": "Local FineReport Tomcat port (default 8075)."},
                "subfolder": {"type": "string", "description": "Reportlets subfolder to inspect (default SM_FFI)."},
            },
        },
    },
    {
        "name": "fr_validate_cpt",
        "description": "Validate one or all .cpt templates using BOTH static FR11 XML/grid/overlap/security checks AND real FineReport 11.0 Java WorkBook.readStream deserialization.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "'all' (default), a .cpt filename like '01_Sales_Dashboard.cpt', or an absolute path."},
                "run_engine": {"type": "boolean", "description": "Whether to run real FineReport 11.0 Java engine WorkBook.readStream check (default true)."},
            },
        },
    },
    {
        "name": "fr_deploy_cpts",
        "description": "Sync workspace .cpt templates from 03_高级程序员/帆软CPT报表工程包 into C:\\FineReport_11.0\\webapps\\webroot\\WEB-INF\\reportlets\\<subfolder>.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "'all' (default), a .cpt filename, or an absolute path."},
                "subfolder": {"type": "string", "description": "Target subfolder under reportlets (default SM_FFI)."},
            },
        },
    },
    {
        "name": "fr_inspect_cpt",
        "description": "Inspect a .cpt template structure statically: sheets, dimensions, datasets, parameters, and parameter UI widgets.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "target": {"type": "string", "description": "Filename (e.g. '04_Invoice_Search.cpt') or absolute path."},
                "include_sql": {"type": "boolean", "description": "Include full SQL query strings for each dataset (default false)."},
            },
            "required": ["target"],
        },
    },
    {
        "name": "fr_read_logs",
        "description": "Read tail lines from local FineReport 11 logs (error, out, fanruan) with optional keyword filtering.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "log": {"type": "string", "enum": ["error", "out", "fanruan"], "description": "Which log file to read (default error)."},
                "lines": {"type": "integer", "description": "Number of tail lines to return (default 80, max 500)."},
                "keyword": {"type": "string", "description": "Optional case-insensitive filter keyword."},
            },
        },
    },
]

TOOL_HANDLERS = {
    "fr_server_status": tool_fr_server_status,
    "fr_validate_cpt": tool_fr_validate_cpt,
    "fr_deploy_cpts": tool_fr_deploy_cpts,
    "fr_inspect_cpt": tool_fr_inspect_cpt,
    "fr_read_logs": tool_fr_read_logs,
}


def _send(obj: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(obj, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def _handle_request(req: dict[str, Any]) -> dict[str, Any] | None:
    req_id = req.get("id")
    method = req.get("method", "")
    params = req.get("params") or {}

    if method == "notifications/initialized":
        return None
    if method == "ping":
        return {"jsonrpc": "2.0", "id": req_id, "result": {}}
    if method == "initialize":
        proto = params.get("protocolVersion") or "2024-11-05"
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": proto,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "finereport-local-debug", "version": "1.0.0"},
            },
        }
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": req_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        tname = params.get("name")
        targs = params.get("arguments") or {}
        handler = TOOL_HANDLERS.get(tname)
        if not handler:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps({"error": f"Unknown tool: {tname}"})}],
                    "isError": True,
                },
            }
        try:
            data = handler(targs)
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps(data, ensure_ascii=False, indent=2)}],
                    "isError": False,
                },
            }
        except Exception as exc:
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "result": {
                    "content": [{"type": "text", "text": json.dumps({"error": str(exc)}, ensure_ascii=False)}],
                    "isError": True,
                },
            }

    if req_id is None:
        return None
    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError as e:
            _send({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": f"Parse error: {e}"}})
            continue
        resp = _handle_request(req)
        if resp is not None:
            _send(resp)


if __name__ == "__main__":
    main()
