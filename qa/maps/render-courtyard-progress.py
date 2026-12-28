"""Render a project-data map of the marked areas and courtyard additions."""
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from shapely.geometry import Polygon

root=Path(__file__).resolve().parents[2]
city=json.loads((root/"data/city.json").read_text(encoding="utf-8"))
data=json.loads((root/"data/courtyard-details.json").read_text(encoding="utf-8"))
S=2
W,H=1800,1380
left,top,right,bottom=35,125,1235,1320
mapw,maph=right-left,bottom-top
regions=data["regions"]
sites=data["campuses"]
pts=[p for ring in regions+[s["p"] for s in sites] for p in ring]
x0=min(p[0] for p in pts)-35; x1=max(p[0] for p in pts)+35
z0=min(p[1] for p in pts)-35; z1=max(p[1] for p in pts)+35
k=min(mapw/(x1-x0),maph/(z1-z0))
ox=(mapw-(x1-x0)*k)/2-x0*k; oz=(maph-(z1-z0)*k)/2-z0*k
def xy(p): return (round((ox+p[0]*k)*S),round((oz+p[1]*k)*S))
def screen(p):
    a,b=xy(p)
    return (a+left*S,b+top*S)
def rect(box): return tuple(round(v*S) for v in box)
fontdir=Path("C:/Windows/Fonts")
regular=fontdir/"segoeui.ttf"; bold=fontdir/"segoeuib.ttf"
if not regular.exists():
    regular=Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
    bold=Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf")
def font(size,b=False): return ImageFont.truetype(str(bold if b else regular),round(size*S))
def text(d,p,t,size=24,color="#24373c",b=False,anchor="lt"):
    d.text((round(p[0]*S),round(p[1]*S)),t,font=font(size,b),fill=color,anchor=anchor)
def circle(d,p,r,fill,outline=None,width=1):
    x,y=p
    d.ellipse((x-r*S,y-r*S,x+r*S,y+r*S),fill=fill,outline=outline,width=round(width*S))

page=Image.new("RGB",(W*S,H*S),"#f4f3ee")
d=ImageDraw.Draw(page)
text(d,(38,24),"Тутаев · дворы и отмеченные кварталы",43,b=True)
text(d,(40,81),"Карта изменений в игре  /  по исходной разметке и спутниковым видам",23,"#52646a")
layer=Image.new("RGB",(mapw*S,maph*S),"#e9e9df")
m=ImageDraw.Draw(layer)
for g in city["greenery"]:
    if len(g.get("p",[]))>=3: m.polygon([xy(p) for p in g["p"]],fill="#d1dfbd")
for w in city["water"]:
    if len(w.get("p",[]))>=3: m.polygon([xy(p) for p in w["p"]],fill="#acd4de")
for r in city["roads"]:
    if len(r.get("p",[]))<2: continue
    p=[xy(q) for q in r["p"]]; width=max(2,round(float(r.get("w") or 4)*k*S))
    m.line(p,fill="#c9c8bd",width=width+2*S,joint="curve")
    m.line(p,fill="#fbf8ef",width=width,joint="curve")
for b in city["buildings"]:
    if len(b.get("p",[]))>=3: m.polygon([xy(p) for p in b["p"]],fill="#b9b5a9",outline="#aaa798")
for x,z,*_ in city["trees"]:
    a,b=xy((x,z))
    if 0<=a<mapw*S and 0<=b<maph*S:
        m.ellipse((a-2*S,b-2*S,a+2*S,b+2*S),fill="#8ca875")
overlay=Image.new("RGBA",layer.size)
o=ImageDraw.Draw(overlay)
for ring in regions:
    o.polygon([xy(p) for p in ring],fill=(190,70,56,35),outline=(172,62,47,255),width=3*S)
layer=Image.alpha_composite(layer.convert("RGBA"),overlay)
m=ImageDraw.Draw(layer)
for s in data["surfaces"]:
    if s["kind"] in ("path","sport"):
        m.polygon([xy(p) for p in s["p"]],fill="#ba8759" if s["kind"]=="path" else "#a84e40")
for f in data["fences"]:
    m.line([xy(p) for p in f["p"]],fill="#397055",width=2*S,joint="curve")
for t in data.get("trees",[]):
    a,b=xy((t["x"],t["z"])); m.ellipse((a-3*S,b-3*S,a+3*S,b+3*S),fill="#5d884c")
for s in data["shelters"]:
    a,b=xy((s["x"],s["z"]))
    m.rectangle((a-3*S,b-3*S,a+3*S,b+3*S),fill="#286e92",outline="white",width=S)
for p in data["playAreas"]:
    circle(m,xy((p["x"],p["z"])),3,"#d49030","white",1)
page.paste(layer.convert("RGB"),(left*S,top*S))
d=ImageDraw.Draw(page)
d.rectangle(rect((left,top,right,bottom)),outline="#b6beb7",width=2*S)

# Numbered callouts are offset when neighbouring areas are close together.
used=[]
labels=[(str(i+1),Polygon(r).representative_point(),"#a33d31") for i,r in enumerate(regions)]
labels += [(chr(65+i),Polygon(s["p"]).representative_point(),"#25634b") for i,s in enumerate(sites)]
for label,p,color in labels:
    a,b=screen((p.x,p.y)); a/=S; b/=S
    candidates=[(a,b)]+[(a+math.cos(t*math.pi/4)*r,b+math.sin(t*math.pi/4)*r)
                          for r in (28,45,65,90) for t in range(8)]
    q=next(((x,y) for x,y in candidates if left+18<x<right-18 and top+18<y<bottom-18
            and all(math.hypot(x-u,y-v)>38 for u,v in used)),(a,b))
    used.append(q)
    if math.hypot(q[0]-a,q[1]-b)>3:
        d.line((round(a*S),round(b*S),round(q[0]*S),round(q[1]*S)),fill=color,width=2*S)
    circle(d,(q[0]*S,q[1]*S),15,color,"white",2)
    text(d,q,label,19,"white",True,"mm")

sx=1270
text(d,(sx,144),"Условные обозначения",30,b=True)
legend=[("#a33d31","Отмеченные районы"),("#397055","Ограждения"),
        ("#ba8759","Дорожки"),("#286e92","Навесы"),
        ("#d49030","Игровое оборудование"),("#5d884c","Добавленные деревья")]
for i,(c,label) in enumerate(legend):
    y=205+i*46
    circle(d,(round((sx+12)*S),round((y+10)*S)),8,c)
    text(d,(sx+34,y-2),label,23)
text(d,(sx,515),"Детские сады",30,b=True)
for i,s in enumerate(sites):
    y=572+i*83
    circle(d,((sx+12)*S,(y+12)*S),14,"#25634b")
    text(d,(sx+12,y+12),chr(65+i),17,"white",True,"mm")
    name=s["name"].replace("Детский сад ","").replace('"',"")
    text(d,(sx+36,y),name,22,b=True)
    text(d,(sx+36,y+31),"Забор по карте" if s["fenceBasis"]=="osm" else "Забор по границе участка",18,"#576960")
text(d,(sx,850),"Что изменено",30,b=True)
for i,t in enumerate([f'{len(data["buildings"])} зданий с деталями',f'{len(data["shelters"])} навесов',
                       f'{len(data["playAreas"])} игровых групп',f'{len(data.get("trees",[]))} деревьев']):
    text(d,(sx,906+i*42),t,23)
text(d,(sx,1105),"Положение площадок, навесов",20,"#52646a")
text(d,(sx,1133),"и части оград приблизительно.",20,"#52646a")
text(d,(sx,1192),"Границы районов перенесены",20,"#52646a")
text(d,(sx,1220),"с вашей разметки.",20,"#52646a")
text(d,(40,1340),"Основа карты © участники OpenStreetMap · Данные проекта · Масштабная схема",19,"#52646a")
page.resize((W,H),Image.Resampling.LANCZOS).save(root/"qa/maps/courtyard-progress.png")
