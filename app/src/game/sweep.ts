/** Contact fraction on a line segment; Infinity means miss. */
export function sweepCircle(x: number,y: number,dx: number,dy: number,cx: number,cy: number,r: number): number {
  const u=x-cx,v=y-cy,c=u*u+v*v-r*r;
  if(c<=0)return 0;
  const a=dx*dx+dy*dy,b=u*dx+v*dy,d=b*b-a*c;
  if(a<1e-10||b>0||d<0)return Infinity;
  const t=(-b-Math.sqrt(d))/a;
  return t>=0&&t<=1?t:Infinity;
}
export function sweepWall(x:number,y:number,dx:number,dy:number,walls:ReadonlyArray<{x:number;y:number;w:number;h:number}>):{t:number;faceX:boolean}{
  let t=Infinity,faceX=false;
  for(const w of walls){
    if((dx===0&&(x<w.x||x>w.x+w.w))||(dy===0&&(y<w.y||y>w.y+w.h)))continue;
    const xa=dx?(w.x-x)/dx:-Infinity, xb=dx?(w.x+w.w-x)/dx:Infinity;
    const ya=dy?(w.y-y)/dy:-Infinity, yb=dy?(w.y+w.h-y)/dy:Infinity;
    const loX=Math.min(xa,xb),loY=Math.min(ya,yb);
    const enter=Math.max(loX,loY,0),exit=Math.min(Math.max(xa,xb),Math.max(ya,yb));
    if(exit>0&&enter<=Math.min(1,exit)&&enter<t){t=enter;faceX=loX>=loY;}
  }
  return {t,faceX};
}
