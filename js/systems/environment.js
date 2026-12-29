export const SEASONS={winter:'Зима',spring:'Весна',summer:'Лето',autumn:'Осень'};
export const SEASON_DATES={winter:'01-15',spring:'04-15',summer:'07-15',autumn:'10-15'};
// One game hour lasts 30 seconds of active play.
export const SECONDS_PER_HOUR=30;
export const initialEnvironment=()=>({date:'2026-07-15',hour:12,clock:'auto',anchor:0});

export function restoreEnvironment(raw){
  const e=initialEnvironment();if(!raw||typeof raw!=='object')return e;
  if(typeof raw.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(raw.date)){
    const d=new Date(raw.date+'T00:00:00Z');
    if(!Number.isNaN(+d)&&d.toISOString().slice(0,10)===raw.date&&d.getUTCFullYear()>=1900&&d.getUTCFullYear()<=2100)e.date=raw.date;
  }
  if(Number.isFinite(raw.hour)&&raw.hour>=0&&raw.hour<24)e.hour=raw.hour;
  if(raw.clock==='fixed')e.clock='fixed';
  if(Number.isFinite(raw.anchor)&&raw.anchor>=0)e.anchor=raw.anchor;
  return e;
}
export function seasonFor(month){return month===12||month<=2?'winter':month<=5?'spring':month<=8?'summer':'autumn';}
export function worldClock(env,playTime=0){
  const hours=env.hour+(env.clock==='auto'?Math.max(0,playTime-env.anchor)/SECONDS_PER_HOUR:0);
  const date=new Date(Date.parse(env.date+'T00:00:00Z')+Math.floor(hours/24)*86400000);
  const hour=((hours%24)+24)%24,month=date.getUTCMonth()+1;
  return {date:date.toISOString().slice(0,10),year:date.getUTCFullYear(),month,hour,season:seasonFor(month)};
}
export function changeEnvironment(current,playTime,{year,season,clock,hour}){
  const now=worldClock(current,playTime),y=Math.max(1900,Math.min(2100,Math.round(Number(year)||now.year)));
  const s=Object.hasOwn(SEASON_DATES,season)?season:now.season;
  const date=s===now.season?`${y}-${now.date.slice(5)}`:`${y}-${SEASON_DATES[s]}`;
  return {date,hour:Number.isFinite(hour)?Math.max(0,Math.min(23.99,hour)):now.hour,
    clock:clock==='fixed'?'fixed':'auto',anchor:Math.max(0,playTime)};
}
