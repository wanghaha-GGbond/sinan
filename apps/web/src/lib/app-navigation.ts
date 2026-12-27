const within = (pathname: string, root: string) => pathname === root || pathname.startsWith(root + "/")

export function isPersonalArea(pathname: string) {
  return ["/me", "/settings", "/pulse", "/cbti"].some(root => within(pathname, root))
}

export function mainNavigation(pathname: string) {
  const circle = /^\/company\/[^/]+\/colleagues(?:\/|$)/.test(pathname)
  const company = !circle && ["/companies", "/company", "/search", "/submit", "/rate", "/rankings", "/compare"].some(root => within(pathname, root))
  return [
    { href: "/community", label: "社区", active: circle || pathname === "/" || within(pathname, "/community") },
    { href: "/companies", label: "公司", active: company },
    { href: "/me", label: "我的", active: isPersonalArea(pathname) },
  ]
}
