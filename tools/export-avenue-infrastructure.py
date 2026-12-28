"""Export mapped fences, power supports and spans around 50-летия Победы."""

import argparse
import json
import math
import os
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OSM = Path(os.environ.get("TUTAEV_SRC", ROOT.parent.parent / "project_tutaev_game/ulyana-tutaev-game")) / "map.osm"


def segment_distance(p, a, b):
    dx, dz = b[0] - a[0], b[1] - a[1]
    t = max(0, min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz or 1)))
    return math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--osm", type=Path, default=DEFAULT_OSM)
    args = parser.parse_args()
    city = json.loads((ROOT / "data/city.json").read_text(encoding="utf-8"))
    origin = city["origin"]
    longitude_scale = 111320 * math.cos(math.radians(origin["lat"]))
    segments = [(a, b) for r in city["roads"] if "50-летия Победы" in r.get("l", "")
                for a, b in zip(r["p"], r["p"][1:])]

    def road_distance(p):
        return min(segment_distance(p, a, b) for a, b in segments)

    def point(node):
        return ((float(node["lon"]) - origin["lon"]) * longitude_scale,
                (origin["lat"] - float(node["lat"])) * 110540)

    def rounded(p):
        return [round(v, 2) for v in p]

    def tags(element):
        return {t.get("k"): t.get("v") for t in element.findall("tag")}

    root = ET.parse(args.osm).getroot()
    nodes = {n.get("id"): (point(n.attrib), tags(n)) for n in root.findall("node")}
    fences, spans, supports = [], [], {}
    for way in root.findall("way"):
        tag = tags(way)
        refs = [n.get("ref") for n in way.findall("nd") if n.get("ref") in nodes]
        if tag.get("barrier") == "fence" and len(refs) >= 2:
            pts = [nodes[r][0] for r in refs]
            length = sum(math.dist(a, b) for a, b in zip(pts, pts[1:]))
            if length > 25 and all(road_distance(p) < 15 for p in pts):
                fences.append({"id": way.get("id"), "p": list(map(rounded, pts))})
        if tag.get("power") not in ("line", "minor_line"):
            continue
        refs = [r for r in refs if nodes[r][1].get("power") in ("tower", "pole")]
        try:
            voltage = int(tag.get("voltage", "0").split(";")[0])
        except ValueError:
            continue
        if voltage not in (35000, 110000):
            continue
        for i, (a, b) in enumerate(zip(refs, refs[1:])):
            pa, pb = nodes[a][0], nodes[b][0]
            middle = tuple((x + y) / 2 for x, y in zip(pa, pb))
            if math.dist(pa, pb) > 500 or min(map(road_distance, (pa, pb, middle))) > 105:
                continue
            spans.append({"a": a, "b": b, "voltage": voltage})
            for index in (i, i + 1):
                ref = refs[index]
                p, info = nodes[ref]
                before = nodes[refs[max(0, index - 1)]][0]
                after = nodes[refs[min(len(refs) - 1, index + 1)]][0]
                length = math.dist(before, after) or 1
                supports[ref] = {
                    "id": ref, "p": rounded(p),
                    "kind": "concrete" if info.get("material") == "concrete" or info.get("power") == "pole" else "lattice",
                    "voltage": voltage,
                    "axis": rounded(((after[0] - before[0]) / length, (after[1] - before[1]) / length)),
                }
    signals = [{"id": ref, "p": rounded(p)} for ref, (p, info) in nodes.items()
               if info.get("highway") == "traffic_signals" and road_distance(p) < 12]
    data = {
        "source": "OpenStreetMap contributors, local map.osm",
        "fences": fences, "signals": signals, "supports": list(supports.values()), "spans": spans,
    }
    output = ROOT / "data/avenue-infrastructure.json"
    output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{output}: {len(fences)} fences, {len(supports)} supports, {len(spans)} spans")


if __name__ == "__main__":
    main()
