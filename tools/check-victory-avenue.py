"""Capture game views and check the avenue's generated objects."""
import argparse
import base64
from pathlib import Path
from playwright.sync_api import sync_playwright

parser=argparse.ArgumentParser()
parser.add_argument('--url',default='http://127.0.0.1:8176/')
parser.add_argument('--out',default='qa/avenue/game')
args=parser.parse_args()
out=Path(args.out)
out.mkdir(parents=True,exist_ok=True)

with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-unsafe-swiftshader'])
    page=browser.new_page(viewport={'width':1080,'height':650},service_workers='block')
    page.add_init_script('window.requestAnimationFrame=()=>0')
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('console',lambda m: errors.append(m.text[:400]) if m.type=='error' else None)
    page.goto(args.url,wait_until='domcontentloaded')
    page.wait_for_function('window.__TUETAEV__?.hud',polling=250,timeout=120000)
    page.evaluate("window.__TUETAEV__.startGame('m')")
    stats=page.evaluate("""()=>{
      const {world:w}=window.__TUETAEV__,a=w.trafficLights;
      let panels=a.userData.fencePanels,signals=a.userData.signalCount,bad=0;
      a.traverse(o=>{
        if(!o.isInstancedMesh||!o.name.startsWith('Стойки ограды'))return;
        const m=o.matrix.clone();
        for(let i=0;i<o.count;i++){
          o.getMatrixAt(i,m);
          if(w.terrain.roadIndex.hit(m.elements[12],m.elements[14],{drivable:true}))bad++;
        }
      });
      return {panels,signals,postsOnRoad:bad,powerSupports:w.powerNetwork.userData.supportCount};
    }""")
    print(stats,flush=True)
    assert stats['panels']>100 and stats['signals']>=4 and stats['postsOnRoad']==0,stats
    assert stats['powerSupports']>=10,stats
    for label,view in {
        'median':[-881,493,2.1,-945,453,2.8],
        'signals':[-927,464,2.2,-957,444,4.0],
        'rosa':[-422,788,2.0,-405,775,2.5],
        'tereshkova':[-580,689,2.0,-564,679,2.7],
        'shops':[-902,379,2.0,-858,373,2.4],
        'mural':[-751,573,2.1,-853,561,12.5],
        'power':[-420,760,2.1,-445,715,15],
        'school':[-805,815,2.0,-804,780,6.0],
    }.items():
        img=page.evaluate("""([x,z,h,tx,tz,th])=>{
          const a=window.__TUETAEV__,w=a.world,c=a.player.camera;
          a.player.spawn(x,z,Math.atan2(x-tx,z-tz));
          w.update(.016,a.player.position,0);
          c.position.set(x,w.sampleHeight(x,z)+h,z);c.lookAt(tx,w.sampleHeight(tx,tz)+th,tz);
          a.pipeline.render(a.scene,c);
          return a.renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
        }""",view)
        (out/(label+'.jpg')).write_bytes(base64.b64decode(img))
    for index in range(7):
        img=page.evaluate("""async(index)=>{
          const a=window.__TUETAEV__,T=await import('./assets/vendor/three.module.min.js?v=2026-12-08-3');
          const {playerCar}=await import('./js/world/vehicles.js?v=2026-12-28-25');
          const s=new T.Scene();s.background=new T.Color(0xacc7dd);
          s.add(new T.HemisphereLight(0xfff4dd,0x776b5e,2.1));
          const sun=new T.DirectionalLight(0xfff1de,2.5);sun.position.set(6,10,7);s.add(sun);
          const ground=new T.Mesh(new T.PlaneGeometry(100,100),new T.MeshStandardMaterial({color:0x77756d,roughness:.95}));
          ground.rotation.x=-Math.PI/2;s.add(ground);
          const car=playerCar(index);s.add(car.root);
          const c=new T.PerspectiveCamera(39,1080/650,.1,100);
          c.position.set(5,2.1,-7);c.lookAt(0,.82,0);
          a.renderer.render(s,c);
          return a.renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
        }""",index)
        (out/('car-'+str(index)+'.jpg')).write_bytes(base64.b64decode(img))
    browser.close()
    assert not errors,errors
