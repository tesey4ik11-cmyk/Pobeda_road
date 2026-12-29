import {OlyaHome} from './olya-home.js?v=2026-12-29-31';
import {Moto81Home} from './moto81-home.js?v=2026-12-29-31';
import {CityHome} from './city-home.js?v=2026-12-29-31';

export class Homes {
  constructor(game){
    this.active=null;
    this.olya=new OlyaHome(game);this.moto81=new Moto81Home(game);
    this.city=new CityHome(game);this.list=[this.olya,this.moto81,this.city];
    for(const home of this.list){
      const enter=home.enter.bind(home),leave=home.leave.bind(home);
      home.enter=(...args)=>{
        if(this.active)return;
        const result=enter(...args);
        if(home.inside){
          this.active=home;
          for(const other of this.list)if(other!==home&&other.marker)other.marker.visible=false;
        }
        return result;
      };
      home.leave=()=>{leave();if(this.active===home)this.active=null;};
    }
  }
  get start(){return this.olya.start;}
  get start81(){return this.moto81.start;}
  get inside(){return !!this.active;}
  get streetAngle(){return this.active?.streetAngle||0;}
  approach(active){if(!this.active)for(const home of this.list)home.approach(active&&!this.active);}
  atExit(){return this.active?.atExit()||false;}
  interact(){if(this.active?.interact)this.active.interact();else if(this.atExit())this.leave();}
  update(dt){this.active?.update(dt);}
  render(){this.active?.render();}
  leave(){this.active?.leave();}
}
