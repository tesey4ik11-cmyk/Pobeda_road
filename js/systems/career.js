import {JOBS,STORY,SHOP,PLACES} from '../content/career.js?v=2026-12-29-31';

const integer=(n,fallback=0)=>Number.isSafeInteger(n)&&n>=0?n:fallback;
const knownJob=id=>Object.hasOwn(JOBS,id);
export const initialCareer=()=>({money:0,chapter:0,owned:[],active:null,completed:Object.fromEntries(Object.keys(JOBS).map(id=>[id,0]))});

export function restoreCareer(raw){
  const c=initialCareer();if(!raw||typeof raw!=='object')return c;
  c.money=integer(raw.money);c.chapter=Math.min(STORY.length,integer(raw.chapter));
  c.owned=Array.isArray(raw.owned)?[...new Set(raw.owned.filter(id=>SHOP.some(s=>s.id===id&&!s.consumable)))]:[];
  for(const id of Object.keys(JOBS))c.completed[id]=integer(raw.completed?.[id]);
  const a=raw.active;
  if(a&&knownJob(a.job)&&['story','work'].includes(a.mode)&&Number.isFinite(a.startedAt)&&a.startedAt>=0){
    const stage=integer(a.stage),validStory=a.mode!=='story'||(c.chapter<STORY.length&&STORY[c.chapter].job===a.job);
    if(stage<JOBS[a.job].stages.length&&validStory){
      const allowed=a.job==='wash'?[3,5]:a.job==='lawn'?[8,16]:a.job==='fire'?[3]:[0];
      const cells=allowed.includes(a.cells)?a.cells:allowed[allowed.length-1];
      c.active={job:a.job,mode:a.mode,stage,startedAt:a.startedAt,cells,
        cleaned:Array.isArray(a.cleaned)?[...new Set(a.cleaned.filter(i=>Number.isInteger(i)&&i>=0&&i<cells))]:[]};
    }
  }
  return c;
}

export class Career {
  constructor(state,onChange=()=>{}){this.state=state;this.onChange=onChange;}
  get data(){return this.state.career;}
  get active(){return this.data.active;}
  get chapter(){return STORY[this.data.chapter]||null;}
  get stage(){return this.active?JOBS[this.active.job].stages[this.active.stage]:null;}
  get place(){return this.stage?PLACES[this.stage.place]:null;}
  owns(id){return this.data.owned.includes(id);}
  start(job,mode='work',now=0){
    if(this.active||!knownJob(job)||!['work','story'].includes(mode)||(mode==='story'&&this.chapter?.job!==job))return false;
    const cells=job==='wash'?(this.owns('wash-kit')?3:5):job==='lawn'?(this.owns('mow-kit')?8:16):job==='fire'?3:0;
    this.data.active={job,mode,stage:0,startedAt:Math.max(0,now),cells,cleaned:[]};
    this.onChange({type:'start'});return true;
  }
  cancel(){if(!this.active)return false;this.data.active=null;this.onChange({type:'cancel'});return true;}
  clean(index,now=0){
    const a=this.active;if(!a||!a.cells||!Number.isInteger(index)||index<0||index>=a.cells||a.cleaned.includes(index))return false;
    a.cleaned.push(index);
    if(a.cleaned.length===a.cells)this.advance(now);
    else this.onChange({type:'progress'});
    return true;
  }
  advance(now=0){
    const a=this.active;if(!a)return null;
    if(a.cells&&a.cleaned.length<a.cells)return null;
    if(a.stage+1<JOBS[a.job].stages.length){a.stage++;this.onChange({type:'stage'});return {type:'stage'};}
    const job=JOBS[a.job],story=a.mode==='story'?this.chapter:null;
    const bonus=now-a.startedAt<=job.seconds?job.bonus:0;
    const equipment=a.job==='taxi'&&this.owns('taxi-terminal')?Math.round(job.pay*.2):
      a.job==='courier'&&this.owns('courier-bag')?Math.round(job.pay*.15):0;
    const amount=job.pay+bonus+equipment+(story?.reward||0);
    this.data.money+=amount;this.data.completed[a.job]=(this.data.completed[a.job]||0)+1;
    if(story)this.data.chapter=Math.min(STORY.length,this.data.chapter+1);
    this.data.active=null;
    const result={type:'complete',amount,bonus,equipment,story:story?.end||null,title:story?.title||job.name};
    this.onChange(result);return result;
  }
  buy(id){
    const item=SHOP.find(s=>s.id===id);
    if(!item||this.data.money<item.price||(!item.consumable&&this.owns(id)))return false;
    this.data.money-=item.price;
    if(item.consumable)this.state.addItem(id);else this.data.owned.push(id);
    this.onChange({type:'purchase',item});return true;
  }
}
