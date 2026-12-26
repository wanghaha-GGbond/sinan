import type { KeyboardEvent } from "react"

// Keep Enter available for paragraphs and IME candidate selection.
export function submitWithShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229 || event.key !== "Enter" || !(event.ctrlKey || event.metaKey)) return
  event.preventDefault()
  const button = event.currentTarget.form?.querySelector<HTMLButtonElement>('button[type="submit"]')
  if (button && !button.disabled) button.click()
}
