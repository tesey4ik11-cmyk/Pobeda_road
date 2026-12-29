import {CARS,PAINTS,TUNING,MEALS,CLUB_PRICE} from '../content/economy.js?v=2026-12-29-31';

const amount=n=>Number.isSafeInteger(n)&&n>=0?n:0;
export const initialEconomy=()=>({garage:[],property:null,listingSeed:null,mealUntil:0,clubVisits:0,decor:'warm'});
export function restoreEconomy(raw){
  const e=initialEconomy();if(!raw||typeof raw!=='object')return e;
  if(Number.isSafeInteger(raw.listingSeed)&&raw.listingSeed>=0)e.listingSeed=raw.listingSeed;
  if(Array.isArray(raw.garage))for(const g of raw.garage){
    if(!g||!CARS.some(c=>c.id===g.id)||e.garage.some(c=>c.id===g.id))continue;
    e.garage.push({id:g.id,paint:PAINTS.some(p=>p.id===g.paint)?g.paint:null,kit:g.kit===true});
  }
  if(raw.property&&typeof raw.property.id==='string'&&amount(raw.property.price)>0)
    e.property={id:raw.property.id.slice(0,200),price:amount(raw.property.price),style:amount(raw.property.style)%3};
  e.mealUntil=amount(raw.mealUntil);e.clubVisits=amount(raw.clubVisits);
  e.decor=['warm','cool','classic'].includes(raw.decor)?raw.decor:'warm';return e;
}
export class Economy {
  constructor(state,onChange=()=>{}){this.state=state;this.onChange=onChange;}
  get data(){return this.state.economy;}
  get balance(){return this.state.career.money;}
  pay(price){if(!Number.isSafeInteger(price)||price<0||this.balance<price)return false;this.state.career.money-=price;return true;}
  car(id){return this.data.garage.find(g=>g.id===id)||null;}
  buyCar(id,at){
    const car=CARS.find(c=>c.id===id);
    if(at!=='dealer'||!car||this.car(id)||!this.pay(car.price))return false;
    this.data.garage.push({id,paint:null,kit:false});this.onChange();return true;
  }
  tune(id,kind,paint,at){
    const car=this.car(id);if(at!=='tuning'||!car)return false;
    if(kind==='kit'){
      if(car.kit||!this.pay(TUNING.kit))return false;car.kit=true;
    }else if(kind==='paint'){
      if(!PAINTS.some(p=>p.id===paint)||car.paint===paint||!this.pay(TUNING.paint))return false;car.paint=paint;
    }else return false;
    this.onChange();return true;
  }
  buyProperty(listing){
    if(this.data.property||!listing||!this.pay(listing.price))return false;
    this.data.property={id:listing.id,price:listing.price,style:listing.style};this.onChange();return true;
  }
  eat(id,at){
    const meal=MEALS.find(m=>m.id===id);if(at!=='cafe'||!meal||!this.pay(meal.price))return false;
    this.data.mealUntil=Math.ceil(this.state.playTime+meal.seconds);this.onChange();return true;
  }
  enterClub(at){
    if(at!=='club'||!this.pay(CLUB_PRICE))return false;this.data.clubVisits++;this.onChange();return true;
  }
  decorate(style){
    if(!this.data.property||!['warm','cool','classic'].includes(style)||this.data.decor===style||!this.pay(3000))return false;
    this.data.decor=style;this.onChange();return true;
  }
}
