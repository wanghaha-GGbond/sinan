"use client"

import { useEffect, useId, useRef } from "react"
import "./water-motion.css"

// A persistent layer lets a wave finish even if the tapped control navigates away.
export function WaterMotion() {
  const layer = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const surface = layer.current!
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)")
    const clear = () => surface.replaceChildren()

    function splash(event: MouseEvent) {
      if (quiet.matches || !(event.target instanceof Element)) return
      const control = event.target.closest("button, a[href], summary")
      if (!control?.closest("[data-water]") || control.matches(":disabled, [aria-disabled=true]")) return
      const bubble = control.hasAttribute("data-bubble")
      const rect = control.getBoundingClientRect()
      const centered = bubble || event.detail === 0
      const wave = document.createElement("div")
      wave.className = bubble ? "water-wave water-pop" : "water-wave"
      wave.style.left = (centered ? rect.left + rect.width / 2 : event.clientX) + "px"
      wave.style.top = (centered ? rect.top + rect.height / 2 : event.clientY) + "px"
      if (bubble) {
        for (let i = 0; i < 8; i++) {
          const drop = document.createElement("i")
          drop.style.setProperty("--angle", i * 45 + "deg")
          wave.append(drop)
        }
      }
      // Never let rapid taps accumulate particles.
      if (surface.childElementCount >= 3) surface.firstElementChild?.remove()
      surface.append(wave)
      const remove = () => wave.remove()
      wave.addEventListener("animationend", e => {
        if (e.target === wave && !e.pseudoElement) remove()
      })
      wave.addEventListener("animationcancel", remove)
    }

    document.addEventListener("click", splash, true)
    quiet.addEventListener("change", clear)
    return () => {
      document.removeEventListener("click", splash, true)
      quiet.removeEventListener("change", clear)
      clear()
    }
  }, [])

  return <div ref={layer} aria-hidden="true" className="water-layer" />
}

export function WaterBubble() {
  const id = useId()
  const icon = useRef<SVGSVGElement>(null)
  function bounce() {
    if (window.matchMedia("(prefers-reduced-motion: reduce), (forced-colors: active)").matches) return
    const node = icon.current
    node?.getAnimations().forEach(animation => animation.cancel())
    node?.animate([
      { transform: "scale(1)" },
      { transform: "scale(1.14, .84)", offset: .12 },
      { transform: "scale(.08)", opacity: 0, offset: .26 },
      { transform: "translateY(-5px) scale(.9, 1.13)", opacity: 1, offset: .64 },
      { transform: "translateY(1px) scale(1.06, .94)", offset: .82 },
      { transform: "scale(1)" },
    ], { duration: 620, easing: "ease-out" })
  }

  return (
    <button type="button" data-bubble="" aria-label="戳一下水泡" onClick={bounce}>
      <svg ref={icon} viewBox="0 0 64 64" aria-hidden="true">
        <defs>
          <radialGradient id={id} cx=".33" cy=".2" r=".8">
            <stop stopColor="#efffff" />
            <stop offset=".46" stopColor="#85f0eb" />
            <stop offset=".85" stopColor="#29c8bc" />
            <stop offset="1" stopColor="#13999f" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="28" fill={`url(#${id})`} />
        <path d="M12 24Q16 13 27 12" fill="none" stroke="white" strokeWidth="5" strokeLinecap="round" />
        <path d="M17 48Q34 59 51 42Q39 63 17 48" fill="white" opacity=".55" />
        <g stroke="#094551" fill="none" strokeLinecap="round" strokeWidth="3.5">
          <path d="M22 30v3m20-3v3" />
          <path d="M27 39q5 5 10 0" />
        </g>
      </svg>
    </button>
  )
}
