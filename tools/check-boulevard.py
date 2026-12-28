"""Street-level regression views. Coordinates are distances on the game street axis."""
from pathlib import Path
import base64, argparse
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser()
parser.add_argument('--url',default='http://127.0.0.1:8176/')
parser.add_argument('--out',default='qa/boulevard')
parser.add_argument('--before',action='store_true')
parser.add_argument('views',nargs='*')
args=parser.parse_args()
out=Path(args.out)
out.mkdir(parents=True,exist_ok=True)
views={
 'zodiac-road':[922,0,1.82,985,0,2.4],
 'arch':[1015,0,2.5,964,-2,2.7],
 'square':[968,0,1.72,973,30,3.8],
 'bypass':[999,35,2.2,999,-3,2.5],
 '58':[749,3,1.9,759,-16,5.8],
 '56':[820,-6,1.8,829,-26,4.4],
 'entry':[858,-5,1.8,844,-25,3],
 'pharmacy':[895,-4,1.7,897,-19,2],
 'magnit':[871,3,1.7,875,-18,2],
 'stop':[850,-2,1.7,875,-13,2.3],
 'mall':[847,1,1.75,865,26,3.6],
 '63':[819,3,1.8,834,50,10],
 '63a':[879,5,1.7,889,29,2.9],
 '63b':[765,2,1.7,772,27,2.5],
 'alley':[755,0,2.1,860,-1,3.4],
 'park':[894,0,1.8,954,0,2.9],
 'south':[696,0,2.25,768,1,3.8],
 'overview':[855,10,135,857,9,0],
 '63-front':[865,13,1.8,864,27,2.6],
 'coffee':[869,-8.1,1.8,869,-11.2,2.0]
}
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1080,'height':650},service_workers='block')
    page.add_init_script('window.requestAnimationFrame=()=>0')
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console', lambda m:errors.append(m.text[:360]) if m.type=='error' or (m.type=='warning' and 'не собран' in m.text) else None)
    page.goto(args.url,wait_until='domcontentloaded')
    page.wait_for_function('window.__TUETAEV__?.hud',polling=250,timeout=90000)
    stats=page.evaluate("""async()=>{
      const g=window.__TUETAEV__,w=g.world;
      g.startGame('m');
      const {makeStreetChain}=await import('./js/world/street-arc.js');
      const line=window.street=makeStreetChain(w.city.roads,/моторостроител/i);
      const issues=[],nearby=[];
      g.scene.traverse(obj=>{
        if(!obj.isInstancedMesh||!(obj.name.startsWith('moto-trees')||obj.parent?.parent?.name==='trees'||obj.parent?.name==='trees'))return;
        const m=obj.matrix.clone();
        for(let i=0;i<obj.count;i++){
          obj.getMatrixAt(i,m);
          const x=m.elements[12],z=m.elements[14],p=line.project(x,z);
          if(p.s<600||p.distance>40)continue;
          const item=[obj.name||'city',+p.s.toFixed(1),+(p.distance*p.side).toFixed(1)];
          if(p.s>=918&&p.s<1010)nearby.push(item.join(' '));
          if(w.terrain.roadIndex.hit(x,z,{margin:.2})||w.terrain.walkIndex.offsetAt(x,z,w.terrain.meshHeightAt(x,z))>0||p.s>608&&p.s<994&&p.distance<7.25)
            issues.push(item.join(' '));
        }
      });
      return {issues:[...new Set(issues)],nearby:[...new Set(nearby)]}
    }""")
    print(stats,flush=True)
    for name in args.views or views:
        img=page.evaluate("""([s,d,y,s2,d2,h])=>{
          const g=window.__TUETAEV__,w=g.world,c=g.player.camera;
          const [x,z]=street.lateral(s,d),[tx,tz]=street.lateral(s2,d2);
          g.player.spawn(x,z,Math.atan2(x-tx,z-tz));
          w.update(.016,g.player.position,g.player.camYaw);
          c.position.set(x,w.sampleHeight(x,z)+y,z); c.lookAt(tx,w.sampleHeight(tx,tz)+h,tz);
          g.pipeline.render(g.scene,c);
          return g.renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1]
        }""",views[name])
        (out/(name+'.jpg')).write_bytes(base64.b64decode(img))
    browser.close()
    assert not errors,errors
    if not args.before:assert not stats['issues'],stats['issues']
