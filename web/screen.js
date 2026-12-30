// Conservative quadrilateral estimate for a bright, bounded display. Leave
// unbounded, dark and partially visible displays intact for the OCR fallback.
export function quad(p,w,h){
 const bright=(x,y)=>{const i=(y*w+x)*4;return p[i]+2*p[i+1]+p[i+2]>520;};
 const corners=Array(4),scores=Array(4).fill(-Infinity);
 let area=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   if(!bright(x,y))continue;
   area++;
   const xs=x/w,ys=y/h;
   const v=[-xs-ys,xs-ys,xs+ys,ys-xs];
   for(let k=0;k<4;k++)if(v[k]>scores[k]){scores[k]=v[k];corners[k]=[xs,ys];}
 }
 if(area<w*h*.2||area>w*h*.94||corners.some(([x,y])=>x<.012||y<.012||x>.986||y>.986))return null;
 let polygon=0;
 for(let i=0;i<4;i++){
   const [x,y]=corners[i],[u,v]=corners[(i+1)%4];
   if((i%2?Math.abs(v-y):Math.abs(u-x))<.38)return null;
   if((i%2?Math.abs(u-x):Math.abs(v-y))>.25)return null;
   polygon+=x*v-u*y;
 }
 if(polygon<=0||area/(w*h)<polygon*.35)return null;
 return corners;
}
export function rectify(ctx,points){
 if(!points)return;
 const {width:w,height:h}=ctx.canvas;
 const [a,b,c,d]=points;
 const dx=b[0]-c[0],dy=b[1]-c[1],ex=d[0]-c[0],ey=d[1]-c[1];
 const sx=a[0]-b[0]+c[0]-d[0],sy=a[1]-b[1]+c[1]-d[1];
 const det=dx*ey-ex*dy;
 if(Math.abs(det)<.01)return;
 const g=(sx*ey-ex*sy)/det,k=(dx*sy-sx*dy)/det;
 const width=Math.round(w*((b[0]-a[0])+(c[0]-d[0]))/2);
 const height=Math.round(h*((d[1]-a[1])+(c[1]-b[1]))/2);
 const src=new Uint32Array(ctx.getImageData(0,0,w,h).data.buffer);
 const out=ctx.createImageData(width,height),dst=new Uint32Array(out.data.buffer);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const u=x/width,v=y/height,den=1+g*u+k*v;
   const sample=j=>(a[j]+((1+g)*b[j]-a[j])*u+((1+k)*d[j]-a[j])*v)/den;
   dst[y*width+x]=src[Math.floor(sample(1)*h)*w+Math.floor(sample(0)*w)];
 }
 ctx.canvas.width=width;ctx.canvas.height=height;ctx.putImageData(out,0,0);
}
