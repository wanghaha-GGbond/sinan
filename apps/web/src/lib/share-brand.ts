// The outlined wordmark is identical on every device, including when the
// user's system doesn't have a Chinese font. Keep the image same-origin.
export async function loadShareBrand() {
  const logo = new Image()
  logo.src = "/brand-nav-white.svg"
  try {
    await logo.decode()
    return logo
  } catch {
    return null
  }
}

export function drawShareBrand(ctx: CanvasRenderingContext2D, logo: HTMLImageElement | null, x: number, y: number, height: number) {
  const width = height * 2800 / 960
  if (logo) {
    ctx.drawImage(logo, x, y, width, height)
  } else {
    ctx.save()
    ctx.font = `bold ${height * .75}px sans-serif`
    ctx.fillStyle = "#fff"
    ctx.fillText("在场", x, y + height * .78)
    ctx.restore()
  }
}
