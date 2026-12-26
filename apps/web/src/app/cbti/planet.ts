import { codes, type Code } from "../../lib/cbti-atlas"

// Each plate has a fixed seed so the atlas, test and exported card use identical art.
export function planetSvg(code: Code) {
  const n = codes.indexOf(code)
  let seed = 853 + n * 764
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const repeat = (len: number, fn: (i: number) => string) => Array.from({ length: len }, (_, i) => fn(i)).join("")
  const tilt = [-21, 42, 12, -56, 30, -12, -38, 55, 6, -29, 34, -12, -50, 62, 18, -22][n]
  const radius = [85, 99, 91, 96][n % 4]
  const bands = repeat(52, i => {
    const y = i * 4 - 104
    const wave = (n % 3 + 1) * 8
    return `<path d="M-110 ${y} q45 ${wave} 105 ${wave / 2} T110 ${y + (rnd() * 9).toFixed(0)}" fill="none" stroke="${rnd() > .48 ? "#fff" : "#131619"}" stroke-width="${(rnd() * 7).toFixed(1)}" opacity="${(.02 + rnd() * .22).toFixed(2)}"/>`
  })
  const craters = repeat(32, () => {
    const r = (rnd() ** 4 * 19 + 1).toFixed(1)
    return `<circle cx="${Math.floor(rnd()*190-95)}" cy="${Math.floor(rnd()*190-95)}" r="${r}" fill="url(#pit)" opacity=".48"/>`
  })
  const orbit = (front: boolean) => repeat(1 + n % 3, i => {
    const a = 146 - i * 9, b = 27 + n % 4 * 6 - i * 2
    return `<path d="M-${a} 0 A${a} ${b} 0 0 ${front?0:1} ${a} 0" stroke="#92969a" opacity=".84" fill="none" stroke-width="${i===1 ? 6 : 1.3}"/>`
  })
  const moons = repeat(1 + n % 4, i => {
    const x = (i % 2 ? -1 : 1) * (112 + Math.floor(rnd() * 22))
    return `<circle cx="${x}" cy="${(i<2?-1:1) * (23+i*12)}" r="${12-i*3}" fill="url(#shade)" stroke="#999" stroke-width=".6"/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-160 -160 320 320" width="640" height="640">
    <defs>
      <radialGradient id="shade" cx="24%" cy="18%" r="85%">
        <stop stop-color="#fafafa"/><stop offset=".4" stop-color="#a9adb0"/>
        <stop offset=".76" stop-color="#313538"/><stop offset=".97" stop-color="#090a0b"/><stop offset="1" stop-color="#2b2e31"/>
      </radialGradient>
      <radialGradient id="pit" cx="75%" cy="82%" r="83%"><stop stop-color="#fff"/><stop offset=".8" stop-color="#25272a"/><stop offset="1" stop-color="#ddd"/></radialGradient>
      <clipPath id="disk"><circle r="${radius}"/></clipPath>
    </defs>
    <g transform="rotate(${tilt})">${orbit(false)}</g>
    <g clip-path="url(#disk)">
      <circle r="${radius}" fill="url(#shade)"/>
      <g transform="rotate(${tilt + (n%2 ? 48 : 0)})" opacity="${n%4===3 ? .18 : .76}">${bands}</g>
      ${n%4===3 || n%4===1 ? craters : ""}
      <circle r="${radius}" fill="url(#shade)" opacity=".26"/>
    </g>
    <circle r="${radius}" stroke="#999" stroke-width=".7" fill="none"/>
    <g transform="rotate(${tilt})">${orbit(true)}${moons}</g>
  </svg>`
}

export function planetUrl(code: Code) {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(planetSvg(code))
}
