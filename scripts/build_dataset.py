#!/usr/bin/env python3
"""Build src/data/network.json from the official-source snapshots in scripts/sources/.

Run from the repo root:
    python scripts/build_dataset.py

Everything here is deterministic and offline: it reads only local snapshots that were
captured from official operator APIs/pages on 2026-12-28. No network calls are made.
"""
from __future__ import annotations

import base64
import collections
import heapq
import html
import json
import math
import os
import re
import sys
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "scripts", "sources")
OUT = os.path.join(ROOT, "src", "data", "network.json")

EFFECTIVE_DATE = "2026-12-28"
BOARD_WAIT_SEC = 300
LINE_CHANGE_WAIT_SEC = 300

# DMRC distance slabs (upper km bound, weekday, Sunday/holiday)
SLABS = [(2, 11, 11), (5, 21, 11), (12, 32, 21), (21, 43, 32), (32, 54, 43), (10**9, 64, 54)]
WEEKEND_BY_WEEKDAY = {11: 11, 21: 11, 32: 21, 43: 32, 54: 43, 64: 54}
WEEKDAY_ORDER = [11, 21, 32, 43, 54, 64]
OK_FARE_PAIRS = {(11, 11), (21, 11), (32, 21), (43, 32), (54, 43), (64, 54)}
# DMRC weekday fare -> (lower km, upper km)
FARE_BAND = {11: (0, 2), 21: (2, 5), 32: (5, 12), 43: (12, 21), 54: (21, 32), 64: (32, 10**9)}


def log(*args):
    print(*args, flush=True)


def load_json(name):
    with open(os.path.join(SRC, name), encoding="utf-8-sig") as f:
        return json.load(f)


def canon(a, b):
    return "|".join(sorted((a, b)))


# --------------------------------------------------------------------------------------
# 1. Station names, Hindi aliases and station registry
# --------------------------------------------------------------------------------------
ACRONYMS = {
    "AIIMS", "IIT", "ITO", "NHPC", "NSEZ", "IGI", "JLN", "ISBT", "MIA", "ESI", "NSIC",
    "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X",
}
NAME_OVERRIDES = {
    "NEW DELHI (Yellow & Airport Line)": "New Delhi",
    "YASHOBHOOMI DWARKA SECTOR  - 25": "Yashobhoomi Dwarka Sector 25",
    "DWARKA SECTOR - 21": "Dwarka Sector 21",
    "ROHINI SECTOR - 18, 19": "Rohini Sector 18, 19",
    "SHAHEED STHAL ( NEW BUS ADDA)": "Shaheed Sthal (New Bus Adda)",
    "AIRPORT (T-3)": "Airport (T-3)",
    "SANT SURDAS (SIHI)": "Sant Surdas (Sihi)",
    "RAJA NAHAR SINGH (BALLABHGARH)": "Raja Nahar Singh (Ballabhgarh)",
    "MUNDKA INDUSTRIAL AREA (MIA)": "Mundka Industrial Area (MIA)",
    "MANDAWALI - WEST VINOD NAGAR": "Mandawali-West Vinod Nagar",
    "R.K.PURAM": "R.K. Puram",
    "MAYUR VIHAR -I": "Mayur Vihar-I",
    "EAST VINOD NAGAR-MAYUR VIHAR -II": "East Vinod Nagar-Mayur Vihar-II",
    "DABRI MOR - JANAKPURI SOUTH": "Dabri Mor - Janakpuri South",
    "SARAI KALE KHAN - NIZAMUDDIN": "Sarai Kale Khan - Nizamuddin",
}


def clean_dmrc_name(raw):
    n = raw.strip()
    n = re.sub(r"\s*\(earlier [^)]*\)\)*", "", n, flags=re.I)
    n = re.sub(r"\s+", " ", n).strip()
    if n in NAME_OVERRIDES:
        return NAME_OVERRIDES[n]
    n = re.sub(r"\bSECTOR\s*-\s*", "Sector ", n, flags=re.I)
    n = re.sub(r"\bPHASE\s*-\s*", "Phase ", n, flags=re.I)
    n = re.sub(r"\s+-\s*(I{1,3}|IV|V)\b", r"-\1", n)
    words = []
    for w in n.split(" "):
        parts = w.split("-")
        out = []
        for part in parts:
            if part == "":
                out.append("")
            elif part.upper() in ACRONYMS:
                out.append(part.upper())
            elif re.fullmatch(r"[A-Z]\.[A-Z]\.?", part.upper()):
                out.append(part.upper())
            else:
                out.append(part.capitalize())
        words.append("-".join(out))
    return " ".join(words)


# Aliases include older station names that people still search for.
STATION_ALIASES = {
    "HCC": ["HUDA City Centre", "Huda City Centre", "Gurugram"],
    "MVPO": ["Mayur Vihar Pocket 1", "Mayur Vihar Pocket-1"],
    "PTP": ["Pitampura"],
    "UDB": ["Udyog Bhawan"],
    "NIZM": ["Sarai Kale Khan", "Hazrat Nizamuddin", "Nizamuddin"],
    "IICC": ["Dwarka Sector 25", "Yashobhoomi"],
    "APOT": ["IGI Airport", "Airport T3", "Terminal 3"],
    "SFTN": ["Noida Sector 52", "Sector 52", "Sector 52 Noida"],
    "NBAA": ["New Bus Adda", "Ghaziabad"],
    "SPBI": ["Samaypur Badli"],
    "BIMR": ["Haiderpur Badli Mor"],
    "rrts-sarai-kale-khan": ["SKK", "Sarai Kale Khan RRTS"],
    "rrts-new-ashok-nagar": ["New Ashok Nagar RRTS"],
    "rrts-anand-vihar": ["Anand Vihar RRTS"],
    "rrts-ghaziabad": ["Ghaziabad RRTS"],
}

stations = {}       # id -> dict(name, hi, aliases, lines:[], idx:{}, order:int)


def add_station(sid, name, hi="", aliases=None, line_id=None, idx=None):
    if sid not in stations:
        stations[sid] = {
            "id": sid, "name": name, "hi": hi or "",
            "aliases": list(aliases or []), "lines": [], "idx": {},
            "_order": len(stations),
        }
    st = stations[sid]
    if line_id and line_id not in st["lines"]:
        st["lines"].append(line_id)
    if idx:
        st["idx"].update(idx)
    if aliases:
        for a in aliases:
            if a not in st["aliases"]:
                st["aliases"].append(a)
    return st


# --------------------------------------------------------------------------------------
# 2. Source data
# --------------------------------------------------------------------------------------
details = load_json("station-details.json")
hi_dmrc = {s["station_code"]: s["station_name"] for s in load_json("hi-station_list.json")}
line_meta = load_json("lines.json")
line_colors = {l["line_code"]: l["primary_color_code"] for l in line_meta}

dmrc_edge_times_raw = load_json("dmrc-edge-times.json")
# keyed by sorted pair
dmrc_edge_sec = {}
for k, v in dmrc_edge_times_raw.items():
    a, b = k.split("|")
    assert v.get("seconds") and not v.get("error"), f"bad edge time {k}: {v}"
    dmrc_edge_sec[canon(a, b)] = int(v["seconds"])

other_edge_times = load_json("other-edge-times.json")


def direct_edge_seconds(a, b):
    """Return the official one-hop ride time for an edge in other-edge-times.json.

    The DMRC route API occasionally draws some Rapid Metro directions as a 4-stop
    detour; we use the direction that is a genuine single hop (ride times are symmetric).
    """
    vals = []
    for x, y in ((a, b), (b, a)):
        v = other_edge_times.get(f"{x}|{y}")
        if v and v.get("nEdges") == 1 and v.get("seconds"):
            vals.append(int(v["seconds"]))
    assert vals, f"no single-hop time for {a}-{b}"
    return round(sum(vals) / len(vals))


# --------------------------------------------------------------------------------------
# 3. DMRC main lines (fares on one DMRC ticket, Lines 1-9)
# --------------------------------------------------------------------------------------
DMRC_LINE_SPECS = [
    # id, name, short, color, textColor, source line labels, manual edges
    ("red", "Red Line", "Red", line_colors["LN1"], "#ffffff", ["Line 1"], []),
    ("yellow", "Yellow Line", "Yellow", line_colors["LN2"], "#1c1917", ["Line 2"], []),
    ("blue", "Blue Line", "Blue", line_colors["LN3"], "#ffffff", ["Line 3", "Line 4"], []),
    ("green", "Green Line", "Green", line_colors["LN5"], "#ffffff", ["Line 5"], [("APMN", "SRSM")]),
    ("violet", "Violet Line", "Violet", line_colors["LN6"], "#ffffff", ["Line 6"], []),
    ("pink", "Pink Line", "Pink", line_colors["LN7"], "#5b123f", ["Line 7", "Line 7 Ext."], [("YMVR", "MUPR")]),
    ("magenta", "Magenta Line", "Magenta", line_colors["LN8"], "#ffffff", ["Line 8"], []),
    ("magenta-ext", "Magenta Line (extension)", "Magenta Ext.", line_colors["LN8EXTN"], "#ffffff", ["Line 8 Ext."], []),
    ("grey", "Grey Line", "Grey", line_colors["LN9"], "#ffffff", ["Line 9"], []),
]


def edges_for_source_label(label):
    es = set()
    for code, v in details.items():
        for item in v.get("prev_next_stations") or []:
            if label in item:
                for e in item[label]:
                    for key in ("prev_station", "next_station"):
                        s = e.get(key)
                        if s and s.get("station_code") in details:
                            es.add(tuple(sorted((code, s["station_code"]))))
    return es


lines_out = []
dmrc_edges_with_tag = {}   # (a,b) sorted -> (seconds, factor_key)
dmrc_line_stations = collections.defaultdict(set)

for lid, name, short, color, text_color, labels, manual_edges in DMRC_LINE_SPECS:
    edge_map = {}
    for label in labels:
        factor_key = label.replace("Line ", "L").replace(" ", "")
        for a, b in edges_for_source_label(label):
            key = tuple(sorted((a, b)))
            assert canon(a, b) in dmrc_edge_sec, f"missing DMRC edge time {key}"
            if key not in edge_map:
                edge_map[key] = (dmrc_edge_sec[canon(a, b)], factor_key)
    for a, b in manual_edges:
        key = tuple(sorted((a, b)))
        assert canon(a, b) in dmrc_edge_sec, f"missing manual edge time {key}"
        assert key not in edge_map, f"manual edge already present {key}"
        # Manual endpoints are on the base line label (Line 7 / Line 5).
        factor_key = labels[0].replace("Line ", "L").replace(" ", "")
        edge_map[key] = (dmrc_edge_sec[canon(a, b)], factor_key)
    for key, (sec, factor_key) in edge_map.items():
        old = dmrc_edges_with_tag.get(key)
        if old is not None:
            assert old[0] == sec, f"DMRC edge time mismatch for {key}: {old} vs {sec}"
        dmrc_edges_with_tag[key] = (sec, factor_key)
    for a, b in edge_map:
        dmrc_line_stations[lid].add(a)
        dmrc_line_stations[lid].add(b)
    edges_payload = [[a, b, sec] for (a, b), (sec, _) in sorted(edge_map.items())]
    lines_out.append({
        "id": lid, "name": name, "shortName": short, "operator": "dmrc",
        "fareSystem": "dmrc", "color": color, "textColor": text_color, "edges": edges_payload,
    })
    for sid in sorted(dmrc_line_stations[lid]):
        add_station(sid, clean_dmrc_name(details[sid]["station_name"]),
                    hi=hi_dmrc.get(sid, ""), aliases=STATION_ALIASES.get(sid), line_id=lid)

DMRC_CODES = sorted({c for cs in dmrc_line_stations.values() for c in cs})
assert len(DMRC_CODES) == 239, f"expected 239 DMRC main stations, got {len(DMRC_CODES)}"
assert len(dmrc_edges_with_tag) == 255, f"expected 255 DMRC edges, got {len(dmrc_edges_with_tag)}"
for i, sid in enumerate(DMRC_CODES):
    stations[sid]["idx"]["dmrc"] = i


# --------------------------------------------------------------------------------------
# 4. Airport Express (separate ticket)
# --------------------------------------------------------------------------------------
AIRPORT_ORDER = ["NDI", "SJSU", "DKV", "DACY", "APOT", "DSTO", "IICC"]
# Official DMRC Airport Express QR single-journey matrix (₹), same on all days.
AIRPORT_FARES = [
    [11, 21, 43, 54, 64, 64, 75],
    [21, 11, 21, 32, 54, 64, 75],
    [43, 21, 11, 21, 32, 54, 64],
    [54, 32, 21, 11, 21, 32, 43],
    [64, 54, 32, 21, 11, 21, 32],
    [64, 64, 54, 32, 21, 11, 21],
    [75, 75, 64, 43, 32, 21, 11],
]
airport_edges = []
for i, sid in enumerate(AIRPORT_ORDER):
    add_station(sid, clean_dmrc_name(details[sid]["station_name"]),
                hi=hi_dmrc.get(sid, ""), aliases=STATION_ALIASES.get(sid),
                line_id="airport", idx={"airport": i})
for a, b in zip(AIRPORT_ORDER, AIRPORT_ORDER[1:]):
    airport_edges.append([a, b, direct_edge_seconds(a, b)])
lines_out.append({
    "id": "airport", "name": "Airport Express", "shortName": "Airport Express",
    "operator": "airport", "fareSystem": "airport", "color": "#f46808", "textColor": "#ffffff",
    "edges": airport_edges,
})
assert all(AIRPORT_FARES[i][j] == AIRPORT_FARES[j][i] for i in range(7) for j in range(7))


# --------------------------------------------------------------------------------------
# 5. Rapid Metro Gurugram (separate ticket)
# --------------------------------------------------------------------------------------
RAPID_ORDER = ["DL3", "MAL", "GAT", "BEL", "DL2", "SKRP", "PH1", "SUL", "S53", "AIT", "S55"]
for i, sid in enumerate(RAPID_ORDER):
    add_station(sid, clean_dmrc_name(details[sid]["station_name"]),
                hi=hi_dmrc.get(sid, ""), aliases=STATION_ALIASES.get(sid),
                line_id="rapid", idx={"rapid": i})
rapid_edges = [[a, b, direct_edge_seconds(a, b)] for a, b in zip(RAPID_ORDER, RAPID_ORDER[1:])]
lines_out.append({
    "id": "rapid", "name": "Rapid Metro", "shortName": "Rapid Metro",
    "operator": "rapid", "fareSystem": "rapid", "color": "#015b97", "textColor": "#ffffff",
    "edges": rapid_edges,
})

rapid_raw = {canon(*k.split("|")): v for k, v in load_json("rapid-fare-pairs.json").items()}
rapid_matrix = [[0] * 11 for _ in range(11)]
for i in range(11):
    for j in range(i + 1, 11):
        key = canon(RAPID_ORDER[i], RAPID_ORDER[j])
        v = rapid_raw.get(key)
        assert v and not v.get("error") and v.get("wd") and v.get("we") is not None, f"missing rapid fare {key}"
        assert v["wd"] == v["we"], f"rapid day-type fare differs {key}: {v}"
        rapid_matrix[i][j] = rapid_matrix[j][i] = int(v["wd"])


# --------------------------------------------------------------------------------------
# 6. DMRC main fare matrix (239 stations)
# --------------------------------------------------------------------------------------
raw_pairs = load_json("dmrc-fare-pairs.json")
min_interchange = load_json("dmrc-anomaly-mininterchange.json")
extra_fares = load_json("dmrc-extra-fares.json")

clean = {}  # canonical key -> (weekday, weekend) from DMRC-only official routes


def accept_clean(k, wd, we, lines=None):
    if (wd, we) not in OK_FARE_PAIRS:
        return False
    if lines and any(l in ("Orange Line", "RMGL", "FOB") for l in lines):
        return False
    clean[k] = (int(wd), int(we))
    return True


for k, v in raw_pairs.items():
    accept_clean(canon(*k.split("|")), v[0], v[1])
for k, v in min_interchange.items():
    accept_clean(canon(*k.split("|")), v.get("wd"), v.get("we"), v.get("lines") or [])
for k, v in extra_fares.items():
    accept_clean(canon(*k.split("|")), v.get("wd"), v.get("we"), v.get("lines") or [])

# Three short Blue/Green line hops are returned as ₹0 by the official API; the adjacent
# station fares and network distance make the slab unambiguous.
MANUAL_REGULAR_REPAIRS = {
    canon("KB", "RKAM"): (21, 11),
    canon("PN", "RKAM"): (21, 11),
    canon("NNOI", "NRSN"): (11, 11),
}
for k, v in MANUAL_REGULAR_REPAIRS.items():
    assert k not in clean, f"manual repair not needed: {k}"
    clean[k] = v

SPECIAL_STATIONS = {"MVPO", "NDI", "DSTO"}

# ---- calibrated network distances (used only as a tie-breaker for slab boundaries) ----
latlon = {c: (float(details[c]["latitude"]), float(details[c]["longitude"])) for c in DMRC_CODES}
FACTORS = load_json("dmrc-line-factors.json")["factors"]


def haversine_km(a, b):
    lat1, lon1 = latlon[a]
    lat2, lon2 = latlon[b]
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    h = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


coord_adj = collections.defaultdict(list)
for (a, b), (_sec, factor_key) in dmrc_edges_with_tag.items():
    w = haversine_km(a, b) * FACTORS.get(factor_key, 1.04)
    coord_adj[a].append((b, w))
    coord_adj[b].append((a, w))


def coord_dijkstra(src):
    dist = {src: 0.0}
    pq = [(0.0, src)]
    while pq:
        du, u = heapq.heappop(pq)
        if du > dist.get(u, 1e18):
            continue
        for v, w in coord_adj[u]:
            nd = du + w
            if nd < dist.get(v, 1e18):
                dist[v] = nd
                heapq.heappush(pq, (nd, v))
    return dist


def slab_for_km(km):
    for hi, wd, _we in SLABS:
        if km <= hi:
            return wd
    return 64


def impute_station(x, neighbors, audit):
    """Infer DMRC fares for station x from its DMRC neighbours' clean official fares.

    neighbors: [(neighbor_id, edge_km)]. For each other station B the true distance to x is
    min over neighbors N of (distance(B, N) + edge(N, x)). The official fare for (B, N)
    bounds distance(B, N) to a slab. If those bounds leave exactly one slab for (B, x), the
    fare is exact; otherwise we choose the slab nearest the calibrated network distance and
    record it in the audit for transparency.
    """
    dist_from_x = None
    inferred = {}
    audit_x = audit.setdefault(x, {"intervalExact": 0, "estimated": 0, "estimatedPairs": []})
    for b in DMRC_CODES:
        if b == x:
            continue
        key = canon(x, b)
        if key in clean:
            # Keep official DMRC-only fares that the API returned correctly.
            continue
        cons = []
        for n, e in neighbors:
            if b == n:
                f = (11, 11)
            else:
                f = clean.get(canon(n, b))
            if f is None:
                continue
            lo, hi = FARE_BAND[f[0]]
            cons.append((lo + e, hi + e))
        if not cons:
            raise RuntimeError(f"no constraint for {key}")
        lower = min(c[0] for c in cons)
        upper = min(c[1] for c in cons)
        # Slabs overlapping the half-open distance interval (lower, upper].
        candidates = sorted({wd for (s_hi, wd, _we) in SLABS
                             if s_hi > lower + 1e-9 and FARE_BAND[wd][0] < upper - 1e-9})
        if not candidates:
            raise RuntimeError(f"no candidate slab for {key}: ({lower}, {upper})")
        if dist_from_x is None:
            dist_from_x = coord_dijkstra(x)
        est_km = dist_from_x[b]
        est_fare = slab_for_km(est_km)
        if len(candidates) == 1:
            chosen = candidates[0]
            audit_x["intervalExact"] += 1
        else:
            if est_fare in candidates:
                chosen = est_fare
            else:
                chosen = min(candidates, key=lambda f: abs(f - est_fare))
            audit_x["estimated"] += 1
            audit_x["estimatedPairs"].append({
                "station": b, "km": round(lower, 2), "kmUpper": None if upper >= 10**8 else round(upper, 2),
                "candidates": candidates, "chosen": chosen, "coordKm": round(est_km, 2),
            })
        inferred[key] = (chosen, WEEKEND_BY_WEEKDAY[chosen])
    return inferred


def neighbor_edge_km(x, n):
    key = tuple(sorted((x, n)))
    _sec, factor_key = dmrc_edges_with_tag[key]
    return haversine_km(x, n) * FACTORS.get(factor_key, 1.04)


audit = {}
# MVPO is a degree-2 station on Pink Line between MVP1 and TKPR.
mvpo_neighbors = [("MVP1", neighbor_edge_km("MVPO", "MVP1")), ("TKPR", neighbor_edge_km("MVPO", "TKPR"))]
clean.update(impute_station("MVPO", mvpo_neighbors, audit))
# NDI is a degree-2 DMRC station on Yellow Line between CWBR and RCK.
ndi_neighbors = [("CWBR", neighbor_edge_km("NDI", "CWBR")), ("RCK", neighbor_edge_km("NDI", "RCK"))]
clean.update(impute_station("NDI", ndi_neighbors, audit))
# DSTO is a leaf on Blue Line next to DSET (its other neighbour IICC is on the separate
# Airport Express fare system).
dsto_neighbors = [("DSET", neighbor_edge_km("DSTO", "DSET"))]
clean.update(impute_station("DSTO", dsto_neighbors, audit))

# ---- validate completeness ----
pair_keys = []
missing = []
for i, a in enumerate(DMRC_CODES):
    for b in DMRC_CODES[i + 1:]:
        k = canon(a, b)
        if k not in clean:
            missing.append(k)
        pair_keys.append(k)
assert not missing, f"missing DMRC fares: {missing[:20]} ({len(missing)})"
assert len(pair_keys) == 239 * 238 // 2

# Sanity checks for repaired/derived fares that can be reasoned about directly.
for k, expected in {
    canon("KB", "RKAM"): (21, 11), canon("PN", "RKAM"): (21, 11), canon("NNOI", "NRSN"): (11, 11),
    canon("DDSC", "NDI"): (43, 32), canon("DSTO", "NDI"): (64, 54), canon("DDSC", "DSTO"): (54, 43),
    canon("AIIMS", "DSTO"): (64, 54), canon("CTST", "DSTO"): (64, 54), canon("AJG", "DSTO"): (64, 54),
    canon("CHTP", "DSTO"): (64, 54),
}.items():
    got = clean[k]
    assert got == expected, f"unexpected repaired fare {k}: {got} != {expected}"
for b, expected in {
    "MVP1": (11, 11), "TKPR": (11, 11), "NDI": None, "DSTO": None, "RCK": None,
}.items():
    if expected:
        assert clean[canon("MVPO", b)] == expected, f"MVPO-{b}: {clean[canon('MVPO', b)]}"

# Encode the upper triangle (row = higher index) as one byte per pair: 0..5 weekday fare index.
triangle = bytearray()
for j, b in enumerate(DMRC_CODES):
    for i in range(j):
        a = DMRC_CODES[i]
        wd, we = clean[canon(a, b)]
        assert we == WEEKEND_BY_WEEKDAY[wd], f"weekend mismatch {a}-{b}: {(wd, we)}"
        triangle.append(WEEKDAY_ORDER.index(wd))
    triangle.append(0)  # diagonal (same station, never charged)
assert len(triangle) == 239 * 240 // 2
dmrc_fare_data = base64.b64encode(bytes(triangle)).decode("ascii")


# --------------------------------------------------------------------------------------
# 7. Noida Aqua Line (NMRC)
# --------------------------------------------------------------------------------------
AQUA_STATIONS = [
    ("AQ-S51", "Noida Sector 51", "नोएडा सेक्टर 51", ["Sector 51", "Sector 51 Noida"]),
    ("AQ-S50", "Noida Sector 50", "नोएडा सेक्टर 50", ["Sector 50"]),
    ("AQ-S76", "Noida Sector 76", "नोएडा सेक्टर 76", ["Sector 76"]),
    ("AQ-S101", "Noida Sector 101", "नोएडा सेक्टर 101", ["Sector 101"]),
    ("AQ-S81", "Noida Sector 81", "नोएडा सेक्टर 81", ["Sector 81"]),
    ("AQ-NSEZ", "NSEZ", "एनएसईजेड", ["NSEZ Noida"]),
    ("AQ-S83", "Noida Sector 83", "नोएडा सेक्टर 83", ["Sector 83"]),
    ("AQ-S137", "Noida Sector 137", "नोएडा सेक्टर 137", ["Sector 137"]),
    ("AQ-S142", "Noida Sector 142", "नोएडा सेक्टर 142", ["Sector 142"]),
    ("AQ-S143", "Noida Sector 143", "नोएडा सेक्टर 143", ["Sector 143"]),
    ("AQ-S144", "Noida Sector 144", "नोएडा सेक्टर 144", ["Sector 144"]),
    ("AQ-S145", "Noida Sector 145", "नोएडा सेक्टर 145", ["Sector 145"]),
    ("AQ-S146", "Noida Sector 146", "नोएडा सेक्टर 146", ["Sector 146"]),
    ("AQ-S147", "Noida Sector 147", "नोएडा सेक्टर 147", ["Sector 147"]),
    ("AQ-S148", "Noida Sector 148", "नोएडा सेक्टर 148", ["Sector 148"]),
    ("AQ-KP2", "Knowledge Park II", "नॉलेज पार्क II", ["Knowledge Park 2"]),
    ("AQ-PARI", "Pari Chowk", "परी चौक", ["Greater Noida Pari Chowk"]),
    ("AQ-ALPHA1", "Alpha 1", "अल्फा 1", ["Alpha-1"]),
    ("AQ-DELTA1", "Delta 1", "डेल्टा 1", ["Delta-1"]),
    ("AQ-GNIDA", "GNIDA Office", "जीएनआईडीए ऑफिस", ["GNIDA"]),
    ("AQ-DEPOT", "Depot Station", "डिपो स्टेशन", ["Greater Noida Depot"]),
]

# Parse official last-train timings table to derive per-edge run times.
with open(os.path.join(SRC, "nmrc-timings.html"), encoding="utf-8", errors="ignore") as f:
    timings_html = f.read()


def html_text(cell):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", cell))).strip()


timing_rows = []
for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", timings_html, flags=re.S | re.I):
    cells = [html_text(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, flags=re.S | re.I)]
    if len(cells) >= 7 and (re.match(r"^\d{1,2}:\d{2}", cells[5] or "")
                            or re.match(r"^\d{1,2}:\d{2}", cells[6] or "")):
        timing_rows.append(cells)
timing_rows = timing_rows[:21]
assert len(timing_rows) == 21, f"unexpected Aqua timing rows: {len(timing_rows)}"


def parse_clock(s):
    parts = [int(x) for x in s.split(":")]
    if len(parts) == 2:
        parts.append(0)
    return parts[0] * 3600 + parts[1] * 60 + parts[2]


def increasing_seconds(times):
    out = []
    offset = 0
    prev = None
    for t in times:
        v = t + offset
        if prev is not None and v < prev:
            offset += 86400
            v = t + offset
        out.append(v)
        prev = v
    return out


# The last-train table has no arrival time at each direction's terminal, so each
# direction supplies 19 of the 20 edges; the missing terminal edge uses the other direction.
aqua_depot_raw = [None if r[5].strip() in ("-", "–", "") else parse_clock(r[5]) for r in timing_rows]
aqua_depot_times = increasing_seconds(aqua_depot_raw[:20])  # indices 0..19 (index 20 = Depot, "-")
aqua_51_times_raw = [None if r[6].strip() in ("-", "–", "") else parse_clock(r[6]) for r in timing_rows]
# Rows 1..20 have a last train towards Sector 51; row 0 is the terminating station itself.
aqua_51_times = [None] + increasing_seconds(aqua_51_times_raw[1:])
fwd = [aqua_depot_times[i + 1] - aqua_depot_times[i] for i in range(19)] + [None]
bwd = []
for i in range(20):
    if aqua_51_times[i] is not None and aqua_51_times[i + 1] is not None:
        diff = aqua_51_times[i] - aqua_51_times[i + 1]
        if diff < 0:
            # times cross midnight between the two entries; add a day
            diff += 86400
        bwd.append(diff)
    else:
        bwd.append(None)
assert all(x is None or 60 <= x <= 300 for x in fwd), f"implausible Aqua forward run times: {fwd}"
assert all(x is None or 60 <= x <= 300 for x in bwd), f"implausible Aqua backward run times: {bwd}"
aqua_edges = []
for i, (sid, name, hi, aliases) in enumerate(AQUA_STATIONS):
    add_station(sid, name, hi=hi, aliases=aliases, line_id="aqua", idx={"aqua": i})
for i in range(20):
    secs = [x for x in (fwd[i], bwd[i]) if x is not None]
    assert secs, f"no Aqua run time for edge {i}"
    aqua_edges.append([AQUA_STATIONS[i][0], AQUA_STATIONS[i + 1][0], round(sum(secs) / len(secs))])

AQUA_SLABS = [[1, 10, 10], [2, 15, 10], [6, 20, 15], [9, 30, 20], [16, 40, 30], [10**9, 50, 40]]
lines_out.append({
    "id": "aqua", "name": "Noida Aqua Line", "shortName": "Aqua Line",
    "operator": "aqua", "fareSystem": "aqua", "color": "#008c95", "textColor": "#ffffff",
    "edges": aqua_edges,
})


# --------------------------------------------------------------------------------------
# 8. Namo Bharat RRTS (NCRTC) — standard class, separate ticket
# --------------------------------------------------------------------------------------
namo = load_json("namo-allpairs.json")
namo_hi = {s["order"]: s["name"] for s in load_json("namo-stations-hi.json")}
RRTS_IDS = [
    "rrts-sarai-kale-khan", "rrts-new-ashok-nagar", "rrts-anand-vihar", "rrts-sahibabad",
    "rrts-ghaziabad", "rrts-guldhar", "rrts-duhai", "rrts-duhai-depot", "rrts-murad-nagar",
    "rrts-modi-nagar-south", "rrts-modi-nagar-north", "rrts-meerut-south", "rrts-partapur",
    "rrts-rithani", "rrts-shatabdi-nagar", "rrts-brahampuri", "rrts-meerut-central",
    "rrts-bhaisali", "rrts-begumpul", "rrts-mes-colony", "rrts-daurli", "rrts-meerut-north",
    "rrts-modipuram",
]
rrts_stations = sorted(namo["stations"], key=lambda s: s["order"])
assert len(rrts_stations) == 23
for i, s in enumerate(rrts_stations):
    hi_name = re.sub(r"\s+", " ", namo_hi.get(s["order"], "")).strip()
    add_station(RRTS_IDS[i], s["name"], hi=hi_name, aliases=STATION_ALIASES.get(RRTS_IDS[i]),
                line_id="rrts", idx={"rrts": i})

rrts_edges = []
for i in range(22):
    a = rrts_stations[i]
    b = rrts_stations[i + 1]
    times = []
    for x, y in ((a["id"], b["id"]), (b["id"], a["id"])):
        p = namo["pairs"][f"{x}-{y}"]
        times.append(int(p["info"]["time"]["value"]))
    assert abs(times[0] - times[1]) <= 2, f"RRTS edge time asymmetry {a['name']}->{b['name']}: {times}"
    rrts_edges.append([RRTS_IDS[i], RRTS_IDS[i + 1], round(sum(times) / len(times))])

rrts_matrix = [[0] * 23 for _ in range(23)]
for i in range(23):
    for j in range(23):
        if i == j:
            continue
        a = rrts_stations[i]["id"]
        b = rrts_stations[j]["id"]
        p = namo["pairs"][f"{a}-{b}"]
        fare = p["fare"].get("standard")
        assert fare is not None and "error" not in p.get("fare", {}), f"missing RRTS standard fare {a}->{b}"
        rrts_matrix[i][j] = int(round(fare))
for i in range(23):
    for j in range(23):
        assert rrts_matrix[i][j] == rrts_matrix[j][i], f"RRTS fare asymmetry {i},{j}"
lines_out.append({
    "id": "rrts", "name": "Namo Bharat (RRTS)", "shortName": "Namo Bharat",
    "operator": "rrts", "fareSystem": "rrts", "color": "#0b3d91", "textColor": "#ffffff",
    "edges": rrts_edges,
})


# --------------------------------------------------------------------------------------
# 9. Walking interchanges (outside fare gates)
# --------------------------------------------------------------------------------------
walk_raw = [
    ("DDSC", "DKV", 900, "official", "Dhaula Kuan FOB walkway"),
    ("SFTN", "AQ-S51", 300, "estimated", "Sector 52 <-> Aqua Sector 51 walkway"),
    ("NIZM", "rrts-sarai-kale-khan", 300, "estimated", "Sarai Kale Khan interchange walk"),
    ("NAGR", "rrts-new-ashok-nagar", 300, "estimated", "New Ashok Nagar interchange walk"),
    ("AVIT", "rrts-anand-vihar", 300, "estimated", "Anand Vihar interchange walk"),
]
walk_edges = []
for a, b, sec, kind, label in walk_raw:
    assert a in stations and b in stations, f"walk edge endpoint missing: {a}-{b}"
    walk_edges.append({"from": a, "to": b, "seconds": sec, "kind": kind, "label": label})


# --------------------------------------------------------------------------------------
# 10. Assemble and write
# --------------------------------------------------------------------------------------
stations_out = []
for st in stations.values():
    stations_out.append({
        "id": st["id"], "name": st["name"], "hi": st["hi"], "aliases": st["aliases"],
        "lines": st["lines"], "idx": st["idx"],
    })

meta = {
    "name": "MetroRoute Delhi NCR",
    "effectiveDate": EFFECTIVE_DATE,
    "currency": "INR",
    "boardWaitSec": BOARD_WAIT_SEC,
    "lineChangeWaitSec": LINE_CHANGE_WAIT_SEC,
    "dmrcWeekdayFares": [11, 21, 32, 43, 54, 64],
    "dmrcWeekendFares": [11, 11, 21, 32, 43, 54],
    "sources": [
        {"name": "Delhi Metro Rail Corporation (DMRC)", "url": "https://www.delhimetrorail.com/fare",
         "note": "Fare slabs, Airport Express QR single-journey fares, station network and route run times."},
        {"name": "Noida Metro Rail Corporation (NMRC)", "url": "https://nmrcnoida.com",
         "note": "Aqua Line fare table and first/last train timings."},
        {"name": "NCRTC — Namo Bharat RRTS", "url": "https://namobharat.ncrtc.in",
         "note": "23 stations, standard-class fares and journey times between every station pair."},
    ],
    "notes": [
        "Standard adult single-journey fares only; passes, concessions and premium RRTS fares are not included.",
        "DMRC, Airport Express, Rapid Metro, Noida Aqua Line and Namo Bharat RRTS are separate tickets.",
        "Travel times are estimates: official in-train run times + 5 min average wait per boarding + walk times; they exclude security/access time.",
        "DMRC fares for MVPO (Shree Ram Mayur Vihar Mandir), DSTO (Dwarka Sector 21) and NDI (New Delhi) were derived from adjacent official fares where the DMRC API returned mixed/zero fares.",
        "Walk times except the official 15-min Dhaula Kuan FOB are planner estimates.",
        "Fares and network checked 2026-12-28. Always confirm with the operator before travelling.",
    ],
    "imputationAudit": {
        x: {"exactFromInterval": v["intervalExact"], "estimatedAtBoundary": v["estimated"],
            "estimatedPairs": v["estimatedPairs"]}
        for x, v in audit.items()
    },
}

payload = {
    "meta": meta,
    "lines": lines_out,
    "walkEdges": walk_edges,
    "stations": stations_out,
    "fares": {
        "dmrc": {"size": 239, "encoding": "base64-triangle-weekday-index", "data": dmrc_fare_data},
        "airport": {"size": 7, "matrix": AIRPORT_FARES},
        "rapid": {"size": 11, "matrix": rapid_matrix},
        "rrts": {"size": 23, "matrix": rrts_matrix},
        "aqua": {"slabs": AQUA_SLABS},
    },
}

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    f.write("\n")

# ---- report ----
log(f"Wrote {os.path.relpath(OUT, ROOT)} ({os.path.getsize(OUT):,} bytes)")
log(f"stations: {len(stations_out)}  lines: {len(lines_out)}  walks: {len(walk_edges)}")
log(f"DMRC matrix: {len(DMRC_CODES)} stations, {len(pair_keys)} pairs, exact official {len(pair_keys) - sum(v['estimated'] for v in audit.values())}, boundary-estimated {sum(v['estimated'] for v in audit.values())}")
for x, v in audit.items():
    log(f"  {x} ({stations[x]['name']}): interval-exact {v['intervalExact']}, estimated {v['estimated']}")
    for p in v["estimatedPairs"][:8]:
        log(f"     ~ {stations[p['station']]['name']}: candidates {p['candidates']} -> ₹{p['chosen']} (bounds {p['km']}..{p['kmUpper']} km, coord {p['coordKm']} km)")
log("Aqua derived edge seconds (fwd / bwd):")
for i, (a, b, sec) in enumerate(aqua_edges):
    log(f"  {AQUA_STATIONS[i][1]} -> {AQUA_STATIONS[i+1][1]}: fwd {fwd[i]}s bwd {bwd[i]}s -> {sec}s")
log("Lines:")
for l in lines_out:
    log(f"  {l['id']:12} {l['name']:28} edges={len(l['edges']):3}  sumRide={sum(e[2] for e in l['edges'])}s")
log("Walk edges:")
for w in walk_edges:
    log(f"  {stations[w['from']]['name']} <-> {stations[w['to']]['name']}: {w['seconds']}s ({w['kind']})")
