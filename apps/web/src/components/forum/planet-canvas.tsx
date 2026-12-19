"use client"
import {useEffect,useRef} from 'react'

// Draw in local coordinates; the ring is split around the sphere for depth.
// Keep the last few surfaces so revisiting a room doesn't paint every scroll.
const cache=new Map<number,HTMLCanvasElement>()
function surface(id:number){
 const existing=cache.get(id)
 if(existing)return existing
 const image=document.createElement('canvas'),n=480
 image.width=image.height=n
 const ctx=image.getContext('2d')!,out=ctx.createImageData(n,n),data=out.data
 let seed=9301+id*153
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 const grid=Float32Array.from({length:65536},random)
 function noise(x:number,y:number){
  const a=Math.floor(x),b=Math.floor(y),i=(a+b*256)&65535
  let u=x-a,v=y-b
  u*=u*(3-2*u);v*=v*(3-2*v)
  return (grid[i]*(1-u)+grid[(i+1)&65535]*u)*(1-v)+(grid[(i+256)&65535]*(1-u)+grid[(i+257)&65535]*u)*v
 }
 function rock(x:number,y:number){
  let height=0,gain=.48
  for(let i=0;i<7;i++){
   height+=noise(x,y)*gain
   const a=x
   x=x*1.72-y*1.22;y=y*1.72+a*1.22;gain*=.56
  }
  return height
 }
 const angle=[-.43,.7,-.7,.3][id%4],a=Math.cos(angle),b=Math.sin(angle)
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
  const x=(2*i+1)/n-1,y=(2*j+1)/n-1,h=1-x*x-y*y
  if(h<0)continue
  const z=Math.sqrt(h),u=(a*x+b*y)/(z+.93),v=(a*y-b*x)/(z+.93)
  const f=rock(u*7,v*8),fold=rock(u*10+3*f,v*14-f*5)
  const grit=rock(u*25+fold*3,v*(id%2===0?39:123)+fold*5)
  const shade=.55*f+.25*fold+.2*grit
  const slope=grit*.7+fold*.3-.56
  const light=Math.max(0,-.52*x-.83*y+(.08-.1*(id%3))*z+.24*slope)
  const edge=Math.pow(1-z,3)
  const rough=120*(shade-.5)+300*slope+45*(random()-.5)
  const level=11+6*z+16*(shade-.5)+Math.sqrt(light)*(118+rough+62*light)+edge*(40+100*light)+5*(random()-.5)
  const p=(j*n+i)*4
  data[p]=data[p+1]=data[p+2]=level
  data[p+3]=Math.min(255,h*n*92)
 }
 ctx.putImageData(out,0,0)
 if(cache.size>=5)cache.delete(cache.keys().next().value!)
 cache.set(id,image)
 return image
}
export function Sphere({id}:{id:number}){
 const ref=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{
  const ctx=ref.current?.getContext('2d')
  if(!ctx)return
  ctx.clearRect(0,0,1024,880)
  ctx.save();ctx.translate(512,440)
  const rotation=[-.38,-.14,.34,-.62][id%4]
  let seed=31+id
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const belt = (front:boolean) => {
   ctx.save()
   ctx.rotate(rotation)
   const width=[.23,.14,.32,.18][id%4]
   for(let j=0;j<19500;j++){
    const r=302+(random()+random())*72
    if(r>369&&r<381||r>402&&r<406)continue
    const t=Math.PI*random()+(front?0:Math.PI)
    const x=r*Math.cos(t),y=width*r*Math.sin(t)+(random()-.5)*6
    ctx.fillStyle=j%3?'#aaa':'#fff'
    ctx.globalAlpha=(random()*.7+.2)*(j%3?.92:.62)
    const size=random()*1.7+.32
    ctx.fillRect(x,y,size,size)
   }
   for(const r of [315,336,365,384,391,425,446]){
    ctx.lineWidth=r===365?1.9:.85
    ctx.globalAlpha=.7;ctx.strokeStyle=r%2?'#999':'#eee'
    ctx.beginPath();ctx.ellipse(0,0,r,width*r,0,front?0:Math.PI,front?Math.PI:Math.PI*2)
    ctx.stroke()
   }
   ctx.restore()
  }
  belt(false)
  ctx.drawImage(surface(id),-220,-220,440,440)
  belt(true)
  ctx.restore()
 },[id])
 return <canvas width="1024" height="880" ref={ref} aria-hidden="true"/>
}
