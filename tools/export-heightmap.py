#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
export-heightmap.py — экспорт рельефа Тутаева из terrain/terrain_height.png в data/heightmap.json

Запуск:  python tools/export-heightmap.py
Зависимости: Pillow.

Географические границы и диапазон высот берутся из terrain_generator.gd
(константы west_lon / east_lon / south_lat / north_lat / min_height / max_height).
Высоты: height_png → [min_height .. max_height] м, как в TerrainGenerator.get_height_from_geo().
"""

import gzip
import io
import json
import os
import re
import sys

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    sys.stderr.write("Нужен Pillow: pip install pillow\n")
    sys.exit(1)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DATA_DIR = os.path.join(ROOT, "data")

SRC_DIR = os.environ.get(
    "TUTAEV_SRC",
    os.path.abspath(os.path.join(ROOT, "..", "..", "project_tutaev_game", "ulyana-tutaev-game")),
)
PNG_PATH = os.path.join(SRC_DIR, "terrain", "terrain_height.png")
TERRAIN_GD = os.path.join(SRC_DIR, "terrain_generator.gd")

# Значения по умолчанию — ровно как в terrain_generator.gd (используются, если файл не найден).
DEFAULTS = {
    "west_lon": 39.4764,
    "east_lon": 39.5867,
    "south_lat": 57.8333333333,
    "north_lat": 57.8967,
    "min_height": 92.0,
    "max_height": 166.0,
    "terrain_offset_east_m": 20.0,
    "terrain_offset_south_m": 35.0,
}

MAX_SIDE = 512


def parse_terrain_gd(path):
    """Вытаскивает константы из terrain_generator.gd (static var name = value)."""
    vals = dict(DEFAULTS)
    found = {}
    if not os.path.isfile(path):
        return vals, found
    with open(path, "r", encoding="utf-8", errors="replace") as fh:
        text = fh.read()
    for key in ("west_lon", "east_lon", "south_lat", "north_lat",
                "min_height", "max_height",
                "terrain_offset_east_m", "terrain_offset_south_m"):
        m = re.search(r"static\s+var\s+%s\s*=\s*([-0-9.eE]+)" % re.escape(key), text)
        if m:
            try:
                vals[key] = float(m.group(1))
                found[key] = vals[key]
            except ValueError:
                pass
    return vals, found


def main():
    if not os.path.isfile(PNG_PATH):
        sys.stderr.write("Не найден heightmap PNG: %s\n" % PNG_PATH)
        sys.exit(1)

    cfg, parsed = parse_terrain_gd(TERRAIN_GD)

    img = Image.open(PNG_PATH)
    mode = img.mode
    # Godot читает get_pixel(x, y).r, т.е. КРАСНЫЙ канал, а не яркость.
    if mode in ("RGBA", "RGB", "LA", "L"):
        band = img.getchannel("R") if mode in ("RGBA", "RGB") else img
    else:
        band = img.convert("L")

    w, h = band.size
    src_w, src_h = w, h
    if w > MAX_SIDE or h > MAX_SIDE:
        # уменьшение вдвое/вчетверо, пока не влезет в 512
        factor = 2
        while (w // factor > MAX_SIDE) or (h // factor > MAX_SIDE):
            factor *= 2
            if factor > 64:
                break
        nw = max(1, w // factor)
        nh = max(1, h // factor)
        band = band.resize((nw, nh), Image.BILINEAR)
        w, h = nw, nh

    lo, hi = cfg["min_height"], cfg["max_height"]
    px = list(band.get_flattened_data()) if hasattr(band, "get_flattened_data") else list(band.getdata())

    heights = []
    vmin, vmax = 255, 0
    vsum = 0
    for v in px:
        heights.append(int(round((lo + (v / 255.0) * (hi - lo)) * 10)))  # дециметры
        if v < vmin:
            vmin = v
        if v > vmax:
            vmax = v
        vsum += v

    assert len(heights) == w * h, "длина heights != W*H"

    out = {
        "width": w,
        "height": h,
        # по соглашению файла: lat0/lon0 — северо-западный угол, lat1/lon1 — юго-восточный,
        # строка 0 массива heights соответствует lat0 (север), столбцы идут с запада на восток.
        "lat0": cfg["north_lat"],
        "lon0": cfg["west_lon"],
        "lat1": cfg["south_lat"],
        "lon1": cfg["east_lon"],
        "samplingOffset": {"x": -cfg["terrain_offset_east_m"], "z": -cfg["terrain_offset_south_m"]},
        "heights": heights,
    }

    payload = json.dumps(out, separators=(",", ":"), ensure_ascii=False)
    os.makedirs(DATA_DIR, exist_ok=True)
    out_path = os.path.join(DATA_DIR, "heightmap.json")
    with open(out_path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(payload)

    raw_bytes = len(payload.encode("utf-8"))
    gz_bytes = len(gzip.compress(payload.encode("utf-8"), 9))

    hmin = min(heights) / 10.0
    hmax = max(heights) / 10.0
    hmean = (sum(heights) / len(heights)) / 10.0

    # ---- раздел отчёта -------------------------------------------------
    scale_x = 111320.0 * __import__("math").cos(__import__("math").radians(cfg["north_lat"]))
    width_m = (cfg["east_lon"] - cfg["west_lon"]) * scale_x
    height_m = (cfg["north_lat"] - cfg["south_lat"]) * 110540.0

    rep = []
    rep.append("")
    rep.append("| параметр | значение |")
    rep.append("| --- | --- |")
    rep.append("| PNG-источник | `terrain/terrain_height.png`, %d×%d, mode %s, канал R |" % (src_w, src_h, mode))
    rep.append("| сетка в JSON | %d×%d (уменьшение: %s) |" % (w, h, "нет" if (w, h) == (src_w, src_h) else "есть"))
    rep.append("| lat0 / lon0 (СЗ) | %s / %s |" % (out["lat0"], out["lon0"]))
    rep.append("| lat1 / lon1 (ЮВ) | %s / %s |" % (out["lat1"], out["lon1"]))
    rep.append("| размер области | %.0f × %.0f м |" % (width_m, height_m))
    rep.append("| шаг сетки | %.1f м по X, %.1f м по Y |" % (width_m / max(1, w), height_m / max(1, h)))
    rep.append("| высоты, м | min %.1f / mean %.1f / max %.1f |" % (hmin, hmean, hmax))
    rep.append("| единицы heights | дециметры (м × 10), целые |")
    rep.append("| размер файла | %d байт raw, %d байт gzip |" % (raw_bytes, gz_bytes))
    rep.append("")
    rep.append("**`heights` — дециметры: диапазон %d…%d = %.1f…%.1f м над уровнем моря** "
               "(значения абсолютные, не «сырые» 0…255 и не сантиметры; для получения метров делите на 10)." % (
                   min(heights), max(heights), hmin, hmax))
    rep.append("")
    rep.append("`heights` — длина W×H, построчно, **строка 0 = север (lat0)**, столбцы с запада на восток.")
    rep.append("Высота: `h = min_height + (R/255)·(max_height − min_height)`, где R — красный канал PNG — ровно как `TerrainGenerator.get_height_from_geo()`.")
    if parsed:
        rep.append("")
        rep.append("Границы и диапазон высот прочитаны из `terrain_generator.gd`: " +
                   ", ".join("%s=%s" % (k, parsed[k]) for k in parsed) + ".")
    else:
        rep.append("")
        rep.append("**Внимание:** `terrain_generator.gd` не найден, использованы значения по умолчанию (те же константы).")
    rep.append("")
    rep.append("Допущения:")
    rep.append("")
    rep.append("1. `lat0/lon0` — северо-западный угол DEM, `lat1/lon1` — юго-восточный. Поле `samplingOffset` хранит смещение запроса из Godot. Браузер применяет его при чтении высоты. Значения из `terrain_generator.gd` составляют %.0f м по востоку и %.0f м по югу. Запрос смещается на +%.0f м к северу и −%.0f м к востоку." % (
        cfg["terrain_offset_east_m"], cfg["terrain_offset_south_m"],
        cfg["terrain_offset_south_m"], cfg["terrain_offset_east_m"]))
    rep.append("2. Пиксельная сетка не изотропна: %.0f×%.0f м на %d×%d px (так же, как в Godot-проекте); при рендере нужно растягивать по обеим осям независимо." % (width_m, height_m, w, h))
    rep.append("3. Водные поверхности в `city.json` лежат выше/ниже рельефа независимо — сам DEM уже включает впадину Волги (в Godot под водой дополнительно вычиталось 2 м).")
    rep.append("")

    block = "\n".join(rep)

    report_path = os.path.join(DATA_DIR, "export-report.md")
    begin = "<!-- heightmap:begin -->"
    end = "<!-- heightmap:end -->"
    if os.path.isfile(report_path):
        with open(report_path, "r", encoding="utf-8") as fh:
            text = fh.read()
    else:
        text = "# Отчёт об экспорте геоданных — tutaev-walk\n\n## heightmap.json\n\n%s\n%s\n%s\n" % (begin, end, "")

    if begin in text and end in text:
        pre, rest = text.split(begin, 1)
        _, post = rest.split(end, 1)
        text = pre + begin + block + end + post
    else:
        text += "\n## heightmap.json\n\n" + begin + "\n" + block + "\n" + end + "\n"

    with open(report_path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write(text)

    print("=== export-heightmap.py ===")
    print("PNG: %dx%d mode=%s -> grid %dx%d" % (src_w, src_h, mode, w, h))
    print("lat0/lon0 = %s / %s ; lat1/lon1 = %s / %s" % (out["lat0"], out["lon0"], out["lat1"], out["lon1"]))
    print("heights: %d значений, %.1f..%.1f м (mean %.1f)" % (len(heights), hmin, hmax, hmean))
    print("heightmap.json: %d B raw, %d B gzip" % (raw_bytes, gz_bytes))
    if not (0 <= hmin <= 300 and 0 <= hmax <= 300):
        print("ВНИМАНИЕ: высоты вне разумного диапазона 0..300 м")
    return 0


if __name__ == "__main__":
    sys.exit(main())
