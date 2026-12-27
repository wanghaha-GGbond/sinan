"use client"
import {useEffect,useRef} from 'react'

// Draw in local coordinates; the ring is split around the sphere for depth.
// Cache four finished planets (including the rings), about 14 MiB of RGBA data.
const cache=new Map<number,HTMLCanvasElement>()
function* surface(id:number){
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
 for(let j=0;j<n;j++){
  if(j%4===0)yield
  for(let i=0;i<n;i++){
   const x=(2*i+1)/n-1,y=(2*j+1)/n-1,h=1-x*x-y*y
   if(h<0)continue
   const z=Math.sqrt(h),u=(a*x+b*y)/(z+.93),v=(a*y-b*x)/(z+.93)
   const f=rock(u*7,v*8),fold=rock(u*10+3*f,v*14-f*5)
   const grit=rock(u*25+fold*3,v*(id%2===0?39:123)+fold*5)
   const shade=.55*f+.25*fold+.2*grit
   const slope=grit*.7+fold*.3-.56
   const light=Math.max(0,-.75*x-.6*y-(.2+.06*(id%3))*z+.24*slope)
   const edge=Math.pow(1-z,3)
   const rough=120*(shade-.5)+300*slope+45*(random()-.5)
   const level=7+4*z+14*(shade-.5)+Math.sqrt(light)*(115+rough+68*light)+edge*(36+128*light)+5*(random()-.5)
   const p=(j*n+i)*4
   // Cool the penumbra while keeping the illuminated rim almost white.
   const atmosphere=3+edge*54+light*16
   data[p]=level
   data[p+1]=level+atmosphere*.55
   data[p+2]=level+atmosphere
   data[p+3]=Math.min(255,h*n*92)
  }
 }
 ctx.putImageData(out,0,0)
 return image
}

function* renderPlanet(id: number) {
  const image = document.createElement("canvas")
  image.width = 1024
  image.height = 880
  const ctx = image.getContext("2d")!
  ctx.translate(512, 440)
  const rotation=[-.38,-.14,.34,-.62][id%4]
  let seed=31+id
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
  const belt = function* (front:boolean) {
   ctx.save()
   ctx.rotate(rotation)
   const width=[.23,.14,.32,.18][id%4]
   for(let j=0;j<19500;j++){
    if(j%512===0)yield
    const r=302+(random()+random())*72
    if(r>369&&r<381||r>402&&r<406)continue
    const t=Math.PI*random()+(front?0:Math.PI)
    const x=r*Math.cos(t),y=width*r*Math.sin(t)+(random()-.5)*6
    ctx.fillStyle=j%3?'#93b4d8':'#f9fcff'
    ctx.globalAlpha=(random()*.7+.2)*(j%3?.92:.62)
    const size=random()*1.7+.32
    ctx.fillRect(x,y,size,size)
   }
   for(const r of [315,336,365,384,391,425,446]){
    ctx.lineWidth=r===365?1.9:.85
    ctx.globalAlpha=.7;ctx.strokeStyle=r%2?'#a3bdde':'#edfaff'
    ctx.beginPath();ctx.ellipse(0,0,r,width*r,0,front?0:Math.PI,front?Math.PI:Math.PI*2)
    ctx.stroke()
   }
   ctx.restore()
  }
  // Backlight and diffraction streak sit behind the sphere and its ring.
  const light = ctx.createRadialGradient(-168, -142, 0, -168, -142, 155)
  light.addColorStop(0, "#f5ffff")
  light.addColorStop(.1, "#abdeffc4")
  light.addColorStop(.42, "#87b9f04a")
  light.addColorStop(1, "#6297ce00")
  ctx.fillStyle = light
  ctx.fillRect(-330, -308, 325, 325)
  const streak = ctx.createLinearGradient(-378, 0, 38, 0)
  streak.addColorStop(0, "#90d4ff00")
  streak.addColorStop(.5, "#ddf4ffce")
  streak.addColorStop(1, "#90d4ff00")
  ctx.fillStyle = streak
  ctx.fillRect(-378, -144, 416, 3)
  yield* belt(false)
  ctx.drawImage(yield* surface(id),-220,-220,440,440)
  yield* belt(true)
  return image
}

// Yield between small batches, so swiping again can cancel an unfinished texture.
// Leave the current frame intact until the entire replacement is ready.
function paint(id: number, display: (image: HTMLCanvasElement) => void) {
  const hit = cache.get(id)
  if (hit) {
    display(hit)
    return
  }

  const job = renderPlanet(id)
  const channel = new MessageChannel()
  function stop() {
    channel.port1.close()
    channel.port2.close()
  }
  channel.port1.onmessage = () => {
    const deadline = performance.now() + 4
    do {
      const step = job.next()
      if (step.done) {
        stop()
        if (cache.size >= 4) cache.delete(cache.keys().next().value!)
        cache.set(id, step.value)
        display(step.value)
        return
      }
    } while (performance.now() < deadline)
    channel.port2.postMessage(null)
  }
  channel.port2.postMessage(null)
  return stop
}

export function Sphere({ id }: { id: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!ctx || !canvas) return
    let frame = 0
    const stop = paint(id, image => {
      const previous = cache.get(Number(canvas.dataset.surface))
      const quiet = matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)")
      const start = performance.now()
      const draw = () => {
        const progress = Math.min(1, (performance.now() - start) / 210)
        ctx.clearRect(0, 0, image.width, image.height)
        if (previous && previous !== image && !quiet.matches && progress < 1) {
          // Blend the two transparent rings without dimming the opaque core.
          ctx.save()
          ctx.globalAlpha = (1 - progress) ** 2
          ctx.drawImage(previous, 0, 0)
          ctx.globalCompositeOperation = "lighter"
          ctx.globalAlpha = 1 - ctx.globalAlpha
          ctx.drawImage(image, 0, 0)
          ctx.restore()
          frame = requestAnimationFrame(draw)
        } else {
          ctx.drawImage(image, 0, 0)
          canvas.dataset.surface = String(id)
        }
      }
      draw()
    })
    return () => {
      stop?.()
      cancelAnimationFrame(frame)
    }
  }, [id])
  return <canvas width="1024" height="880" ref={ref} aria-hidden="true" />
}
