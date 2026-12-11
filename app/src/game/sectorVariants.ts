import type { Sector } from "./campaign";
import type { ZombieKind } from "./data";
export interface Variant { id:string; from:number; kind:ZombieKind; label:string; tone:string; tactic:"cut"|"wake"|"jam" }
const rail:Variant={id:"pursuer",from:23,kind:"runner",label:"راه‌بُر مدار",tone:"#73edf9",tactic:"cut"};
const ash:Variant={id:"ashkeeper",from:42,kind:"burner",label:"خاکستربان",tone:"#ffad72",tactic:"wake"};
const echo:Variant={id:"echo",from:61,kind:"screamer",label:"پژواک قرنطینه",tone:"#d3a6ff",tactic:"jam"};
const frost:Variant={id:"cold-seal",from:83,kind:"shocker",label:"درزبان",tone:"#91fbec",tactic:"jam"};
const prime:Variant={id:"last-lock",from:99,kind:"runner",label:"قفل‌شکن نهایی",tone:"#f9df92",tactic:"cut"};
const all=[rail,ash,echo,frost,prime];
export function waveVariant(wave:number,sector:Sector):Variant|null {
 if(wave===99)return prime;
 if(wave%5===0 || wave<23)return null;
 const eligible=all.filter(x=>x.from<=wave);
 if(all.some(x=>x.from===wave))return eligible[eligible.length - 1]!;
 if(wave%4!==3 && wave%6!==5)return null;
 const offset=sector==="city"?0:sector==="foundry"?1:2;
 return eligible[(offset+wave)%eligible.length]??null;
}
