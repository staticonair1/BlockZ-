import type { OptionalObjective } from "./sectorObjectives";
export function drawSectorObjective(ctx:CanvasRenderingContext2D,o:OptionalObjective|null,zoom:number):void{
 if(!o || o.completed)return;
 ctx.save();
 ctx.strokeStyle="#86ebff";ctx.lineWidth=Math.max(2,2/zoom);ctx.setLineDash([9,7]);
 ctx.beginPath();ctx.arc(o.x,o.y,72,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);
 ctx.fillStyle="#0d2129";ctx.fillRect(o.x-8,o.y-8,16,16);
 ctx.strokeRect(o.x-8,o.y-8,16,16);
 if(o.held>0){ctx.strokeStyle="#6aefb0";ctx.lineWidth=4;ctx.beginPath();
   ctx.arc(o.x,o.y,77,-Math.PI/2,-Math.PI/2+Math.PI*2*o.held/o.needed);ctx.stroke();}
 ctx.restore();
}
