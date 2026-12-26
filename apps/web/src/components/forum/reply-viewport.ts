"use client"

import { useEffect, useRef } from "react"

// The mobile keyboard can shrink only the visual viewport. Measure the
// actual visible space and fixed navigation, including any safe-area inset.
export function useReplyViewport() {
  const input = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    const field = input.current
    const form = field?.form
    if (!field || !form) return
    const viewport = window.visualViewport
    function fit() {
      if (!form || !field || document.activeElement !== field) return
      const header = document.querySelector(".web-nav,.forum-header")?.getBoundingClientRect().bottom ?? 0
      const tabs = document.querySelector('nav[data-water="tabs"]')?.getBoundingClientRect().top || window.innerHeight
      const offset = viewport?.offsetTop ?? 0
      const top = Math.max(header, offset) + 8
      const bottom = Math.min(tabs, offset + (viewport?.height ?? window.innerHeight)) - 8
      const chrome = form.offsetHeight - field.offsetHeight
      field.style.maxHeight = Math.max(48, Math.min(256, Math.floor(bottom - top - chrome))) + "px"
      const box = form.getBoundingClientRect()
      const shift = box.bottom > bottom ? box.bottom - bottom : Math.min(0, box.top - top)
      if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: "instant" })
    }
    const observer = new ResizeObserver(fit)
    observer.observe(form)
    field.addEventListener("focus", fit)
    window.addEventListener("resize", fit)
    viewport?.addEventListener("resize", fit)
    return () => {
      observer.disconnect()
      field.removeEventListener("focus", fit)
      window.removeEventListener("resize", fit)
      viewport?.removeEventListener("resize", fit)
    }
  }, [])
  return input
}
