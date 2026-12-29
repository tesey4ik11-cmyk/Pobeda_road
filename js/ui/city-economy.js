import {CARS,PAINTS,TUNING,MEALS,CLUB_PRICE,VENUES} from '../content/economy.js?v=2026-12-29-31';

const rub=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
const btn=(text,fn,disabled=false)=>{const b=el('button','btn btn--ghost',text);b.type='button';b.disabled=disabled;b.onclick=fn;return b;};
const card=(title,text,meta)=>{const c=el('article','career-card');c.append(el('h3','',title),el('p','',text));
  if(meta)c.append(el('small','career-meta',meta));return c;};

export class CityEconomyUI {
  constructor(game){this.game=game;}
  get economy(){return this.game.economy;}
  render(body,tab){
    const g=this.game,e=this.economy,d=e.data;
    if(tab==='city'){
      if(d.listingSeed==null){d.listingSeed=Math.floor(Math.random()*0x7fffffff);g.save();}
      const listing=d.property?g.economyPlaces.property(d.property.id):g.economyPlaces.listing(d.listingSeed);
      const home=card(d.property?'Моя квартира':'Квартира',listing?listing.address:'Подходящее здание не найдено',
        d.property?'Собственность':listing?rub(listing.price):'');
      if(listing){
        if(d.property){home.append(btn('Показать дом',()=>g.routeToPlace('property')));
          for(const [id,name] of [['warm','Тёплый интерьер'],['cool','Современный интерьер'],['classic','Классический интерьер']])
            home.append(btn(`${name} · ${rub(3000)}`,()=>{if(e.decorate(id))g.careerUI.render();},d.decor===id||e.balance<3000));
        }else{
          home.append(btn('Купить квартиру',()=>{if(e.buyProperty(listing)){
            g.economyPlaces.showProperty(d.property.id);g.careerUI.render();g.hud.toast('Квартира куплена');
          }},e.balance<listing.price));
          home.append(btn('Другое предложение',()=>{d.listingSeed=(d.listingSeed+1)%2147483647;g.save();g.careerUI.render();}));
        }
      }
      body.append(home);
      for(const [id,v] of Object.entries(VENUES)){
        const c=card(v.name,v.description,id==='club'?`Вход ${rub(CLUB_PRICE)}`:null);
        c.append(btn('Показать путь',()=>g.routeToPlace(id)));body.append(c);
      }
    }else if(tab==='garage'){
      if(!d.garage.length)body.append(el('p','','В гараже пока нет машин. Каталог доступен в автосалоне.'));
      for(const car of d.garage){
        const spec=CARS.find(c=>c.id===car.id),c=card(spec.name,car.kit?'Обвес установлен':'Стандартный кузов');
        c.append(btn('Вызвать машину',()=>g.callOwned(car.id)));body.append(c);
      }
      body.append(btn('Путь до автосалона',()=>g.routeToPlace('dealer')));
    }
  }
  venue(body,kind){
    const g=this.game,e=this.economy;body.replaceChildren();
    if(kind==='dealer'){
      for(const car of CARS){
        const owned=!!e.car(car.id),c=card(car.name,'Личная машина с отдельной моделью кузова.',rub(car.price));
        c.append(btn(owned?'В гараже':'Купить',()=>{if(e.buyCar(car.id,'dealer'))g.showVenue('dealer');},owned||e.balance<car.price));body.append(c);
      }
    }else if(kind==='tuning'){
      if(!e.data.garage.length)body.append(el('p','','Сначала купите машину в автосалоне.'));
      for(const car of e.data.garage){
        const c=card(CARS.find(s=>s.id===car.id).name,car.kit?'Обвес установлен':'Можно установить обвес и покрасить кузов.');
        c.append(btn(`Установить обвес · ${rub(TUNING.kit)}`,()=>{if(e.tune(car.id,'kit',null,'tuning'))g.showVenue('tuning');},car.kit||e.balance<TUNING.kit));
        for(const p of PAINTS)c.append(btn(`${p.name} · ${rub(TUNING.paint)}`,()=>{if(e.tune(car.id,'paint',p.id,'tuning'))g.showVenue('tuning');},car.paint===p.id||e.balance<TUNING.paint));
        body.append(c);
      }
    }else if(kind==='cafe'){
      for(const meal of MEALS){const c=card(meal.name,`Бонус к скорости пешком на ${meal.seconds} секунд.`,rub(meal.price));
        c.append(btn('Заказать',()=>{if(e.eat(meal.id,'cafe')){g.hud.toast('Заказ получен');g.showVenue('cafe');}},e.balance<meal.price));body.append(c);}
    }
  }
}
