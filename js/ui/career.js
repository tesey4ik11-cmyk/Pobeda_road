import {JOBS,STORY,SHOP,ACTIONS} from '../content/career.js?v=2026-12-29-31';

const rub=n=>new Intl.NumberFormat('ru-RU').format(n)+' ₽';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
const button=(text,fn,primary=false)=>{const b=el('button',primary?'btn btn--gold':'btn btn--ghost',text);b.type='button';b.onclick=fn;return b;};
const carDrawing=`<svg viewBox="0 0 420 180" aria-hidden="true"><defs><linearGradient id="job-car" x2="0" y2="1"><stop stop-color="#9bc0d0"/><stop offset="1" stop-color="#416779"/></linearGradient></defs><path d="M30 116 48 88 122 78 160 40 270 40 321 80 375 90 396 117 390 136 30 136Z" fill="url(#job-car)" stroke="#c2d5dc" stroke-width="3"/><path d="m139 78 30-29h91l39 29z" fill="#253d4a" stroke="#b6c8cf" stroke-width="3"/><path d="M218 49v30M129 82v45m92-46v48m87-45v40M35 113h350" fill="none" stroke="#476373" stroke-width="3"/><g fill="#1c252c" stroke="#83919a" stroke-width="5"><circle cx="91" cy="133" r="23"/><circle cx="331" cy="133" r="23"/></g></svg>`;

export class CareerUI {
  constructor({career,screens,callbacks}){
    Object.assign(this,{career,screens,callbacks});this.body=document.getElementById('career-body');
    this.title=document.getElementById('career-title');this.tab='story';this.view='board';
    document.getElementById('career-close').onclick=()=>this.close();
  }
  close(){this.screens.close('modal-career');this.view='board';}
  open(tab=this.tab){this.tab=tab;this.view='board';this.render();this.screens.open('modal-career');}
  card(title,description,meta){
    const c=el('article','career-card');c.append(el('h3','',title),el('p','',description));
    if(meta)c.append(el('small','career-meta',meta));return c;
  }
  render(){
    this.view='board';this.title.textContent='Работа и сюжет';this.body.replaceChildren();
    const c=this.career,d=c.data,header=el('div','career-summary');
    header.append(el('strong','career-money',rub(d.money)),el('span','',`История ${d.chapter} из ${STORY.length}`));this.body.append(header);
    if(c.active){
      const a=c.active,j=JOBS[a.job],place=c.place,card=this.card(a.mode==='story'?STORY[d.chapter].title:j.name,
        `${ACTIONS[c.stage.action]} · ${place.name}`,`Этап ${a.stage+1} из ${j.stages.length}`);
      const actions=el('div','career-buttons');
      actions.append(button('Показать путь',()=>this.callbacks.route(),true));
      if(j.vehicle)actions.append(button('Получить служебную машину',()=>this.callbacks.call(j.vehicle)));
      actions.append(button('Отменить заказ',()=>this.confirmCancel()));card.append(actions);this.body.append(card);
    }
    const tabs=el('nav','career-tabs');
    for(const [id,label] of [['story','Сюжет'],['work','Работы'],['shop','Магазин'],['city','Город'],['garage','Гараж']]){
      const b=button(label,()=>this.open(id),this.tab===id);b.setAttribute('aria-pressed',String(this.tab===id));tabs.append(b);
    }
    this.body.append(tabs);
    if(this.tab==='story'){
      for(let i=0;i<STORY.length;i++){
        const s=STORY[i],done=i<d.chapter,current=i===d.chapter;
        const card=this.card(`${i+1}. ${s.title}`,current||done?s.brief:'Откроется после предыдущей главы.',
          done?'Выполнено':current?`Награда за сюжет +${rub(s.reward)}`:'Закрыто');
        if(current&&!c.active)card.append(button('Начать главу',()=>this.callbacks.start(s.job,'story'),true));
        this.body.append(card);
      }
    }else if(this.tab==='work'){
      for(const [id,j] of Object.entries(JOBS)){
        const card=this.card(j.name,j.description,`${rub(j.pay)} · бонус до ${rub(j.bonus)} · выполнено ${d.completed[id]||0}`);
        if(!c.active)card.append(button('Взять заказ',()=>this.callbacks.start(id,'work'),true));this.body.append(card);
      }
    }else if(this.tab==='shop'){
      for(const item of SHOP){
        const owned=c.owns(item.id),card=this.card(item.name,item.description,rub(item.price));
        const b=button(owned?'Куплено':'Купить',()=>this.callbacks.buy(item.id),true);
        b.disabled=owned||d.money<item.price;card.append(b);this.body.append(card);
      }
    }else this.cityUI?.render(this.body,this.tab);
  }
  venue(kind){
    this.view='venue';this.title.textContent={dealer:'Автосалон',tuning:'Мастерская тюнинга',cafe:'Кафе'}[kind];
    this.cityUI?.venue(this.body,kind);this.screens.open('modal-career');
  }
  confirmCancel(){
    this.view='confirm';this.title.textContent='Отменить заказ?';this.body.replaceChildren(el('p','','Прогресс этого заказа будет потерян. Деньги за незавершённую работу не начисляются.'));
    this.body.append(button('Продолжить работу',()=>this.open()),button('Отменить заказ',()=>this.callbacks.cancel(),true));
  }
  minigame(){
    const a=this.career.active;if(!a||!a.cells)return;
    this.view='game';this.title.textContent=JOBS[a.job].name;this.body.replaceChildren();
    const instructions={wash:'Нажмите на грязные участки кузова.',lawn:'Нажимайте на участки газона или ведите по ним пальцем.',fire:'Отметьте участки учебного очага, чтобы завершить вызов.'};
    this.body.append(el('p','',instructions[a.job]));
    const board=el('div','career-game '+a.job),progress=el('p','career-meta');
    if(a.job==='wash')board.innerHTML=carDrawing;
    const coords=[[23,61],[45,35],[67,52],[53,67],[81,65]];
    const refresh=()=>{
      const active=this.career.active;if(!active||active!==a)return;
      progress.textContent=`Готово ${a.cleaned.length} из ${a.cells}`;
      for(const b of board.querySelectorAll('[data-cell]')){
        const clean=a.cleaned.includes(Number(b.dataset.cell));b.classList.toggle('clean',clean);
        b.disabled=clean;b.setAttribute('aria-pressed',String(clean));
      }
    };
    for(let i=0;i<a.cells;i++){
      const b=el('button','career-cell',a.job==='lawn'?'▥':a.job==='fire'?'●':'•');
      b.type='button';b.dataset.cell=i;b.setAttribute('aria-label',`Участок ${i+1}`);
      if(a.job==='wash'){b.style.left=coords[i][0]+'%';b.style.top=coords[i][1]+'%';}
      b.onclick=()=>{this.callbacks.clean(i);refresh();};board.append(b);
    }
    if(a.job==='lawn'){
      board.addEventListener('pointermove',e=>{
        if(!e.buttons)return;const b=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-cell]');
        if(b&&board.contains(b)&&!b.disabled)b.click();
      });
    }
    this.body.append(board,progress);refresh();this.screens.open('modal-career');
  }
  result(result){
    this.view='result';this.title.textContent='Заказ выполнен';this.body.replaceChildren();
    this.body.append(el('h3','',result.title),el('p','',result.story||'Заказ закрыт. Можно выбрать следующую работу.'),
      el('strong','career-money',`+${rub(result.amount)}`));
    if(result.bonus||result.equipment)this.body.append(el('p','career-meta',`Бонус за время ${rub(result.bonus)} · за оборудование ${rub(result.equipment)}`));
    this.body.append(button('Продолжить',()=>this.close(),true));this.screens.open('modal-career');
  }
}
