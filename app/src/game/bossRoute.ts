/** Visibility-graph detours are evaluated only while a final boss is blocked, never every frame. */
type Point = { x: number; y: number };
type Rect = Point & { w: number; h: number };
const inside = (p: Point, o: Rect) => p.x >= o.x && p.x <= o.x + o.w && p.y >= o.y && p.y <= o.y + o.h;
function intersects(a: Point,b: Point,o: Rect): boolean {
  let lo=0, hi=1;
  for (const [at,d,min,max] of [[a.x,b.x-a.x,o.x,o.x+o.w],[a.y,b.y-a.y,o.y,o.y+o.h]]) {
    if (Math.abs(d)<1e-8) {if(at<min||at>max)return false;continue;}
    const t0=(min-at)/d,t1=(max-at)/d;
    lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));
    if(lo>hi)return false;
  }
  return true;
}
export function clearBossLane(a:Point,b:Point,obstacles:readonly Rect[],padding:number):boolean {
  return !obstacles.some(o=>{
    const rect={x:o.x-padding,y:o.y-padding,w:o.w+padding*2,h:o.h+padding*2};
    // Collision resolution may place a boss just inside the navigation margin.
    // Allow it to leave that margin but never to cut through the obstacle itself.
    if(inside(a,rect)&&!inside(a,o)) {
      if((a.x<o.x&&b.x<=a.x)||(a.x>o.x+o.w&&b.x>=a.x)||
         (a.y<o.y&&b.y<=a.y)||(a.y>o.y+o.h&&b.y>=a.y)) return false;
    }
    return intersects(a,b,rect);
  });
}
export function planBossRoute(from:Point,to:Point,obs:readonly Rect[],padding:number,width:number,height:number):Point[] {
  const valid=(p:Point)=>p.x>=padding&&p.x<=width-padding&&p.y>=padding&&p.y<=height-padding;
  const goal={x:Math.max(padding,Math.min(width-padding,to.x)),y:Math.max(padding,Math.min(height-padding,to.y))};
  if(clearBossLane(from,goal,obs,padding))return [goal];
  const pad=padding+8;
  const corners=obs.flatMap(o=>[
    {x:o.x-pad,y:o.y-pad},{x:o.x+o.w+pad,y:o.y-pad},
    {x:o.x-pad,y:o.y+o.h+pad},{x:o.x+o.w+pad,y:o.y+o.h+pad},
  ]).filter(p=>valid(p)&&clearBossLane(p,p,obs,padding));
  // The target may be in a pocket too narrow for the boss. End at the closest
  // reachable corner (or stay put) rather than teleporting or crossing a wall.
  const nodes=[from,goal,...corners], distances=nodes.map(()=>Infinity), pred=nodes.map(()=>-1), open=nodes.map(()=>true);
  distances[0]=0;
  let best=0,bestGap=Math.hypot(goal.x-from.x,goal.y-from.y);
  for(let iter=0;iter<nodes.length;iter++){
    let i=-1;
    for(let k=0;k<nodes.length;k++)if(open[k]&&(i<0||distances[k]<distances[i]))i=k;
    if(i<0||!Number.isFinite(distances[i]))break;
    open[i]=false;
    const a=nodes[i],gap=Math.hypot(goal.x-a.x,goal.y-a.y);
    if(gap<bestGap){best=i;bestGap=gap;}
    if(i===1){best=1;break;}
    for(let j=1;j<nodes.length;j++)if(open[j]){
      const b=nodes[j],next=distances[i]+Math.hypot(b.x-a.x,b.y-a.y);
      if(next<distances[j]&&clearBossLane(a,b,obs,padding)){distances[j]=next;pred[j]=i;}
    }
  }
  const route:Point[]=[];
  for(let i=best;i>0;i=pred[i])route.push(nodes[i]);
  return route.reverse();
}
