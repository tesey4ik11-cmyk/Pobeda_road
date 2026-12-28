"""Export mapped and visually located courtyard features for the marked areas.

Usage: python tools/export-courtyards.py --osm PATH_TO_MAP.OSM
The satellite observations below are approximate measurements, not map imagery.
"""
import argparse
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points, unary_union

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--osm", required=True, type=Path)
args = parser.parse_args()
city = json.loads((ROOT / "data/city.json").read_text(encoding="utf-8"))
regions = [Polygon(p).buffer(0) for p in json.loads(
    (ROOT / "data/courtyard-regions.json").read_text(encoding="utf-8"))]
selected = unary_union(regions)
origin = city["origin"]
lon_scale = 111320 * math.cos(math.radians(origin["lat"]))
def world(lon, lat):
    return ((lon-origin["lon"])*lon_scale, (origin["lat"]-lat)*110540)
def rounded(points):
    return [[round(x, 2), round(z, 2)] for x,z in points]
def exterior(poly):
    return rounded(poly.exterior.coords[:-1])
def tags(el):
    return {t.attrib["k"]: t.attrib["v"] for t in el.findall("tag")}
tree = ET.parse(args.osm).getroot()
nodes = {n.attrib["id"]: world(float(n.attrib["lon"]), float(n.attrib["lat"]))
         for n in tree.findall("node")}
ways = {}
for way in tree.findall("way"):
    pts = [nodes[n.attrib["ref"]] for n in way.findall("nd") if n.attrib["ref"] in nodes]
    if len(pts) >= 2:
        ways[way.attrib["id"]] = (tags(way), pts)

def lines(geom):
    if geom.is_empty: return []
    if geom.geom_type == "LineString": return [geom] if geom.length >= .8 else []
    if hasattr(geom, "geoms"): return [s for g in geom.geoms for s in lines(g)]
    return []
paths = []
for t, pts in ways.values():
    if t.get("highway") in ("footway","path","service","pedestrian"):
        line = LineString(pts)
        if line.intersects(selected.buffer(35)):
            paths.append((line, 2.0 if t["highway"] != "service" else 4.0))
gate_nodes = [Point(nodes[n.attrib["id"]]) for n in tree.findall("node")
              if tags(n).get("barrier") in ("gate","kissing_gate")]
campus_ids = ("248874328", "248895293", "248895292")
campuses = []
for id_ in campus_ids:
    t, pts = ways[id_]
    shape = Polygon(pts).buffer(0)
    if shape.geom_type != "Polygon" or shape.area < 1000:
        raise ValueError(f"Invalid campus {id_}")
    campuses.append({"id":id_, "name":t.get("name",""), "shape":shape,
                    "mapped":t.get("barrier")=="fence"})
campus_union = unary_union([c["shape"] for c in campuses])
scope = selected.buffer(12).union(campus_union.buffer(3))

fences = []
for campus in campuses:
    ring = LineString(campus["shape"].exterior.coords)
    # Openings follow mapped paths crossing the boundary. If no crossing is
    # mapped, leave one accessible gap at the nearest path within 25 metres.
    openings = []
    for path, width in paths:
        if ring.intersects(path):
            openings.append(path.buffer(width/2+.65, cap_style=2))
    for p in gate_nodes:
        if ring.distance(p) < 1.8: openings.append(p.buffer(2.2))
    if not openings and paths:
        path, width = min(paths, key=lambda a:ring.distance(a[0]))
        if ring.distance(path) < 25:
            p = nearest_points(ring,path)[0]
            openings.append(p.buffer(2.4))
    cut = ring.difference(unary_union(openings)) if openings else ring
    for run in lines(cut):
        fences.append({"p":rounded(run.coords), "kind":"fence", "site":campus["id"],
                       "basis":"osm" if campus["mapped"] else "site-boundary-estimate"})

for id_, (t, pts) in ways.items():
    kind = t.get("barrier")
    if id_ in campus_ids or kind not in ("fence","wall","hedge","railing"): continue
    line = LineString(pts)
    if not line.intersects(scope): continue
    # Keep whole mapped runs where possible so fences end at real endpoints.
    if line.length > 650: line = line.intersection(scope)
    cuts = [p.buffer(2.0) for p in gate_nodes if line.distance(p) < 1.5]
    if cuts: line = line.difference(unary_union(cuts))
    for run in lines(line):
        fences.append({"p":rounded(run.coords),"kind":kind,"osm":id_,"basis":"osm"})

# Satellite views, with the on-screen map centre at (850,360) in a 1280x720
# view. Roof and court locations are approximate and have been checked against
# the project building footprints. No satellite pixels are included in output.
views = {
    "raduga": (39.50920,57.86370,19),
    "tsvetik": (39.51314,57.86246,19),
    "teremok": (39.51563,57.86838,19),
    "centre": (39.51795,57.86855,19),
    "yard": (39.50940,57.86275,18),
    "district": (39.5180,57.8682,18),
    "yard2": (39.5110,57.8621,18),
}
def pixel(view, x, y):
    lon, lat, zoom = views[view]
    n = 256 * 2**zoom
    lon += (x-850)*360/n
    merc = math.log(math.tan(math.pi/4+math.radians(lat)/2)) - (y-360)*2*math.pi/n
    lat = math.degrees(2*math.atan(math.exp(merc))-math.pi/2)
    return world(lon,lat)

# Approximate centres, width, depth and rotation (radians) of visible shelters.
observations = [
    ("raduga","248895293",544,400,7.8,6.2,-.28),
    ("raduga","248895293",636,532,10.2,7.2,-.52),
    ("raduga","248895293",868,626,8.0,6.0,-.77),
    ("raduga","248895293",1205,460,7.8,7.0,.03),
    ("raduga","248895293",779,50,8.0,6.0,.55),
    ("tsvetik","248895292",779,386,4.4,8.2,0),
    ("tsvetik","248895292",724,460,5.0,8.0,0),
    ("tsvetik","248895292",720,573,5.0,10.8,0),
    ("tsvetik","248895292",847,570,5.2,10.0,0),
    ("tsvetik","248895292",951,566,4.3,10.5,0),
    ("tsvetik","248895292",1038,649,10.0,4.6,0),
    ("teremok","248874328",588,267,8.0,7.0,.55),
    ("teremok","248874328",493,396,9.0,7.5,.60),
    ("teremok","248874328",1159,478,5.5,6.0,.60),
    ("teremok","248874328",1053,607,7.5,6.5,.60),
    ("yard",None,675,345,4.8,4.0,.45),
    ("yard",None,638,396,5.4,4.5,-.60),
]
buildings = [Polygon(b["p"]).buffer(0) for b in city["buildings"]]
buildings = [b for b in buildings if b.intersects(scope.buffer(40))]
building_union = unary_union(buildings)
road_areas = []
for r in city["roads"]:
    if len(r.get("p",[])) < 2: continue
    line = LineString(r["p"])
    if line.intersects(scope.buffer(35)):
        road_areas.append(line.buffer(max(1, float(r.get("w") or 4)/2)))
road_union = unary_union(road_areas)
blocked = building_union.buffer(1).union(road_union.buffer(.35))
shelters, play_areas, occupied = [], [], []
for view, site, px, py, w, d, angle in observations:
    x,z = pixel(view,px,py)
    point = Point(x,z)
    ground = next((c["shape"] for c in campuses if c["id"]==site), None)
    if ground is not None and not ground.buffer(2).covers(point):
        print("Shelter outside mapped site:",view,px,py)
    if blocked.intersects(point.buffer(min(w,d)*.33)):
        print("Shelter close to a building or road:",view,px,py)
    shelters.append({"x":round(x,2),"z":round(z,2),"w":w,"d":d,
                     "angle":angle,"site":site,"basis":"satellite-estimate"})
    occupied.append(point.buffer(max(w,d)*.55+1))

# Place a compact play group in the clear space next to each observed shelter.
# These apparatus positions are estimates. Reject roads, buildings and other groups.
for s in shelters:
    ground = next((c["shape"] for c in campuses if c["id"]==s["site"]), None)
    chosen = None
    for distance in (6.5,8,10,12,15):
        for i in range(16):
            a = s["angle"]+i*math.tau/16
            x,z = s["x"]+math.cos(a)*distance,s["z"]+math.sin(a)*distance
            p = Point(x,z); disk = p.buffer(3.9)
            if ground is not None and not ground.buffer(-1).covers(disk): continue
            if ground is None and not selected.buffer(15).covers(disk): continue
            if blocked.intersects(disk) or any(o.intersects(disk) for o in occupied): continue
            chosen = (x,z,a); break
        if chosen: break
    if chosen:
        x,z,a = chosen
        play_areas.append({"x":round(x,2),"z":round(z,2),"angle":round(a,4),
                           "site":s["site"],"basis":"estimated-near-visible-shelter"})
        occupied.append(Point(x,z).buffer(4.5))

surfaces = []
def surface(view, kind, pixels):
    p = Polygon([pixel(view,x,y) for x,y in pixels]).buffer(0)
    if p.geom_type=="Polygon" and not p.is_empty:
        surfaces.append({"kind":kind,"p":exterior(p),"basis":"satellite-estimate"})
surface("centre","sport",[(911,151),(1041,225),(989,301),(878,227)])
surface("centre","grass",[(748,342),(772,335),(923,408),(929,444),(910,466),(743,367)])
surface("yard","grass",[(548,284),(580,263),(731,323),(711,426),(675,446),(549,371)])

# Centre lines traced from visible paved approaches in the satellite views.
# Smooth corners, then cut away buildings and mapped roads before exporting.
def smooth(points):
    for _ in range(2):
        result=[points[0]]
        for a,b in zip(points,points[1:]):
            result.extend([(a[0]*.75+b[0]*.25,a[1]*.75+b[1]*.25),
                           (a[0]*.25+b[0]*.75,a[1]*.25+b[1]*.75)])
        points=result+[points[-1]]
    return points

def paved(view, points, width, site):
    line=LineString(smooth([pixel(view,x,y) for x,y in points]))
    campus=next((c["shape"] for c in campuses if c["id"]==site),selected.buffer(5))
    clear=building_union.buffer(width/2+.12).union(road_union.buffer(width/2+.12))
    line=line.intersection(campus.buffer(1)).difference(clear)
    for run in lines(line):
        for poly in polygons(run.buffer(width/2,cap_style=2,join_style=1)):
            surfaces.append({"kind":"path","p":exterior(poly),"site":site,
                             "basis":"satellite-estimate"})

def polygons(geom):
    if geom.is_empty: return []
    if geom.geom_type=="Polygon": return [geom] if not geom.interiors else []
    if hasattr(geom,"geoms"): return [p for g in geom.geoms for p in polygons(g)]
    return []

paved("raduga",[(704,186),(690,238),(682,315),(682,401),(687,474),(707,521),
                 (743,554),(790,574),(845,579),(911,574),(961,567),(993,544),
                 (1031,504),(1061,454),(1070,409),(1072,346),(1064,296),
                 (1042,251),(1000,213),(958,185),(920,164)],3.0,"248895293")
paved("raduga",[(704,186),(752,160),(796,145),(848,145),(900,143),(936,161)],2.8,"248895293")
paved("tsvetik",[(776,170),(900,170),(1010,181),(1060,202),(1085,237),(1091,302),
                  (1070,348),(1030,375),(987,397),(948,439),(928,477)],3.2,"248895292")
paved("tsvetik",[(607,304),(681,310),(770,316),(813,343),(822,393),(812,453),
                  (804,491),(775,515)],2.5,"248895292")
paved("teremok",[(649,427),(686,454),(730,484),(759,529),(800,591),(852,612),
                  (903,598),(955,567),(1005,515),(1030,466),(1026,417),
                  (993,369)],3.1,"248874328")

# Public footpaths through the marked residential blocks.
paved("district",[(517,578),(548,548),(576,509),(593,477),(612,448)],2.0,None)
paved("district",[(486,409),(526,439),(566,470),(593,477)],1.8,None)
paved("district",[(945,514),(973,541),(1001,570),(1040,599),(1081,616)],2.1,None)
paved("yard2",[(733,94),(743,120),(755,161),(749,198),(735,240),(712,278),(687,299)],2.5,None)
paved("yard2",[(755,161),(779,129),(806,94)],2.3,None)
paved("yard2",[(687,299),(720,321),(751,343),(780,358)],2.5,None)
paved("yard2",[(665,445),(702,460),(729,475),(763,475)],2.4,None)

# Equipment positions are estimated near the visible shelters. Keep them clear
# of the traced paths and each other, even when the map has no playground nodes.
path_union=unary_union([Polygon(s["p"]) for s in surfaces if s["kind"]=="path"])
occupied=[Point(s["x"],s["z"]).buffer(max(s["w"],s["d"])*.55+.6) for s in shelters]
relocated=[]
for p in play_areas:
    ground=next((c["shape"] for c in campuses if c["id"]==p["site"]),selected.buffer(15))
    chosen=None
    for radius in (0,1.5,3,4.5,6,8,10,12):
        for i in range(16 if radius else 1):
            a=p["angle"]+i*math.tau/16
            x,z=p["x"]+math.cos(a)*radius,p["z"]+math.sin(a)*radius
            disk=Point(x,z).buffer(3.9)
            if not ground.buffer(-1).covers(disk) or blocked.intersects(disk): continue
            if path_union.intersects(disk) or any(o.intersects(disk) for o in occupied): continue
            chosen=(x,z); break
        if chosen: break
    if chosen:
        x,z=chosen
        relocated.append({**p,"x":round(x,2),"z":round(z,2)})
        occupied.append(Point(x,z).buffer(4.5))
play_areas=relocated

# Visible tree crowns in the same satellite views. Sizes are approximate.
tree_pixels={
    "raduga":[(620,118),(650,165),(603,251),(585,305),(573,358),(598,430),
              (548,471),(600,500),(674,516),(706,576),(753,628),(823,660),
              (918,640),(1007,626),(1090,571),(1120,515),(1134,435),(1135,366),
              (1132,285),(1110,216),(1051,162),(986,128),(939,103),(802,111),
              (760,118),(718,142)],
    "tsvetik":[(560,330),(580,374),(579,420),(574,475),(595,530),(627,560),
               (665,520),(680,480),(671,415),(735,519),(769,506),(798,537),
               (803,606),(763,647),(685,630),(620,625),(949,627),(991,590),
               (1039,617),(1069,548),(1053,485),(1019,455),(1057,388),
               (1080,330),(1069,270),(1038,225),(1000,120),(940,110)],
    "teremok":[(555,163),(609,167),(648,185),(689,186),(740,172),(791,163),
               (851,174),(900,188),(950,215),(1005,240),(1060,291),(1093,340),
               (1120,390),(1157,430),(1160,485),(1124,540),(1079,584),
               (1037,625),(977,643),(909,657),(845,650),(778,626),(710,583),
               (656,552),(596,498),(551,445),(546,374),(583,321),(631,279)]
}
tree_sites=[]
existing=[Point(t[0],t[1]) for t in city["trees"]]
for view, pixels in tree_pixels.items():
    for i,(px,py) in enumerate(pixels):
        x,z=pixel(view,px,py); point=Point(x,z)
        if not scope.covers(point) or building_union.buffer(3.2).covers(point): continue
        if road_union.buffer(.5).covers(point) or path_union.buffer(.6).covers(point): continue
        if any(o.buffer(1).covers(point) for o in occupied): continue
        if any(point.distance(q)<3.5 for q in existing): continue
        existing.append(point)
        tree_sites.append({"x":round(x,2),"z":round(z,2),"scale":round(1.3+(i%5)*.16,2),
                           "basis":"satellite-estimate"})

def painted(view, points, width=.12):
    coords=[pixel(view,x,y) for x,y in points]
    segments=[coords] if coords[0]!=coords[-1] else [[a,b] for a,b in zip(coords,coords[1:])]
    clear=building_union.buffer(width).union(road_union.buffer(width))
    for segment in segments:
        for run in lines(LineString(segment).difference(clear)):
            for poly in polygons(run.buffer(width/2,cap_style=2,join_style=1)):
                surfaces.append({"kind":"marking","p":exterior(poly),"basis":"satellite-estimate"})

# Painted running lanes and the outlined court visible beside the two buildings.
for lane in range(4):
    left,right=835+lane*3,873-lane*3
    cy,ry=291,20-lane*2.6
    arc=[(left,237),(left,cy)]
    arc += [((left+right)/2-(right-left)/2*math.cos(t*math.pi/16),
             cy+ry*math.sin(t*math.pi/16)) for t in range(1,17)]
    arc.append((right,237))
    painted("raduga",arc,.10)
for y in (246,254,262):
    painted("raduga",[(835,y),(873,y)],.10)
painted("tsvetik",[(581,152),(660,152),(660,190),(581,190),(581,152)],.12)
painted("tsvetik",[(620,152),(620,190)],.10)

# Match original OSM building features to the game footprints. Use actual
# entrance nodes where present. Existing address profiles take precedence in game.
osm_buildings = []
for id_, (t, pts) in ways.items():
    if "building" not in t or len(pts)<4 or pts[0]!=pts[-1]: continue
    poly = Polygon(pts).buffer(0)
    if poly.geom_type=="Polygon" and poly.area>12 and poly.intersects(scope):
        osm_buildings.append((id_,t,poly))
entrances = [nodes[n.attrib["id"]] for n in tree.findall("node")
             if tags(n).get("entrance") in ("yes","main","staircase","service")]
profiles = {}
for index,b in enumerate(city["buildings"]):
    poly=Polygon(b["p"]).buffer(0)
    if poly.is_empty or not poly.intersects(scope) or poly.area<30: continue
    profile={"detail":True,"shop":False}
    for campus in campuses:
        if poly.intersection(campus["shape"]).area / poly.area > .65:
            profile.update({"shop":False,"school":True})
            break
    best = None
    for id_,t,q in osm_buildings:
        if not poly.intersects(q): continue
        overlap=poly.intersection(q).area
        score=overlap/(poly.area+q.area-overlap)
        if best is None or score>best[0]: best=(score,id_,t)
    if best is None or best[0]<.65:
        profiles[str(index)]=profile
        continue
    _,id_,t=best
    edge_counts={}
    points=b["p"]
    for e in entrances:
        p=Point(e)
        if poly.boundary.distance(p)>1.4: continue
        distances=[LineString([a,points[(i+1)%len(points)]]).distance(p)
                   for i,a in enumerate(points)]
        edge=min(range(len(distances)),key=distances.__getitem__)
        edge_counts[str(edge)]=edge_counts.get(str(edge),0)+1
    profile["osm"]=id_
    if "shop" in t or t.get("building") in ("retail","commercial"):
        profile["shop"]=True
    if edge_counts: profile["entryEdges"]=edge_counts
    for osm_key,prop in (("building:colour","wall"),("roof:colour","roof")):
        value=t.get(osm_key,"")
        if len(value)==7 and value.startswith("#"):
            try: int(value[1:],16); profile[prop]=value
            except ValueError: pass
    mat={"wood":"wood","brick":"brick","concrete":"panel","panels":"panel",
         "plaster":"plaster","metal":"metal"}.get(t.get("building:material"))
    if mat: profile["material"]=mat
    if t.get("building") in ("kindergarten","school") or id_ in campus_ids:
        profile.update({"shop":False,"school":True})
    profiles[str(index)]=profile

output={
    "sources": [
        "OpenStreetMap contributors, local project map.osm, ODbL 1.0",
        "Yandex Maps satellite view, inspected 2026-12-28; positions are approximate"
    ],
    "regions":[exterior(p) for p in regions],
    "campuses":[{"id":c["id"],"name":c["name"],"p":exterior(c["shape"]),
                 "fenceBasis":"osm" if c["mapped"] else "site-boundary-estimate"} for c in campuses],
    "fences":fences,"shelters":shelters,"playAreas":play_areas,
    "surfaces":surfaces,"trees":tree_sites,"buildings":profiles,
}
(ROOT/"data/courtyard-details.json").write_text(
    json.dumps(output,ensure_ascii=False,indent=2),encoding="utf-8")
print("Courtyard features:",{k:len(output[k]) for k in ("campuses","fences","shelters","playAreas","surfaces","buildings")})
