"use client"

import { useEffect } from "react"

export function CompanyCbtiAnchor() {
  useEffect(() => {
    // The browser may resolve the fragment while only the loading shell is
    // present. Repair that missed jump once, after the actual section mounts.
    if (location.hash !== "#cbti") return
    const frame = requestAnimationFrame(() => {
      const panel = document.getElementById("cbti")
      if (location.hash !== "#cbti" || !panel || window.scrollY !== 0) return
      if (panel.getBoundingClientRect().top > window.innerHeight / 2) {
        panel.scrollIntoView({ block: "start", behavior: "instant" })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [])
  return null
}
