import type { Sector } from "./campaign";
export type OptionalObjective = { x:number; y:number; held:number; needed:number; completed:boolean; reward:number };
export function sectorChapter(wave:number):number { return wave < 1 ? 0 : Math.min(5,1+Math.floor((wave-1)/20)); }
const notes:Record<Sector,string[]> = {
 city:["رادیو: گروه امداد منتظر وصل شدن نخستین رله است.","پیام شهر: از لبه‌ها فاصله بگیر؛ گله‌ها راه خروج را می‌برند.","صدای شبکه: رله‌های زنده پشت محاصره‌اند.","ارتباط کوتاه برقرار شد؛ خط تولید هنوز آلوده است.","نوبت شبح شبکه است. از جناحِ باز وارد شو."],
 foundry:["تیم فنی: نشانه‌های کف را بخوان؛ هر دریچه یک خروج امن دارد.","گرما بالا رفته؛ با فاصله از دود حرکت کن.","گروه تعمیر: برق را به گرهٔ کوره هدایت کن.","کوره دیگر ثابت نمی‌ماند؛ جاخالی را برای مسیر باز نگه دار.","قلب کوره بین دو چرخه خنک می‌شود؛ همان موقع ضربه بزن."],
 lab:["قرنطینه فعال است. تابلوهای خطر راه امن را مشخص می‌کنند.","حسگرها نوسان دارند؛ به قطع‌کن‌های برق نزدیک شو.","رادیو: شبکه با هر رلهٔ فعال قابل‌کنترل‌تر می‌شود.","قرنطینه در حال بازآرایی است؛ هر دو جبهه را نگاه کن.","ترتیب قطع تثبیت‌کننده‌ها حملهٔ آخر را تغییر می‌دهد."],
};
export const chapterMessage=(sector:Sector,wave:number)=> wave>=1 ? notes[sector][sectorChapter(wave)-1] : "";
export function objectiveAt(sector:Sector,wave:number,seed:number,aw:number,ah:number,
 blocked:(x:number,y:number,r:number)=>boolean): OptionalObjective|null {
  if(wave<6 || wave>=100 || ![2,8].includes(wave%10))return null;
  const offset=sector==="city"?0:sector==="foundry"?31:59;
  const start=((seed+Math.imul(wave,97)+offset)>>>0)%8;
  for(let i=0;i<8;i++){
    const a=((start+i)%8)*Math.PI/4;
    const x=aw/2+Math.cos(a)*Math.min(aw*.21,390),y=ah/2+Math.sin(a)*Math.min(ah*.2,290);
    if(!blocked(x,y,100))return {x,y,held:0,needed:wave>60?3:2,completed:false,reward:Math.min(220,65+wave*2)};
  }
  return null;
}
export function tickObjective(o:OptionalObjective,dt:number,x:number,y:number):boolean {
  if(o.completed)return false;
  o.held = Math.min(o.needed,Math.max(0,o.held+(Math.hypot(x-o.x,y-o.y)<72?dt:-dt*.7)));
  if(o.held<o.needed)return false;
  o.completed=true;
  return true;
}
