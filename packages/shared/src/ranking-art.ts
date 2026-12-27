// One hand-drawn, dependency-free asset for the web and native leaderboards.
// Only SVG primitives and gradients supported by react-native-svg are used.
export const rankingCup = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <defs>
    <linearGradient id="cup-metal" x1="0%" y1="0%" x2="100%" y2="8%">
      <stop offset="0%" stop-color="#b94e04"/><stop offset="8%" stop-color="#ffb223"/>
      <stop offset="17%" stop-color="#fff8dc"/><stop offset="22%" stop-color="#ffda63"/>
      <stop offset="41%" stop-color="#f69308"/><stop offset="57%" stop-color="#ffe993"/>
      <stop offset="69%" stop-color="#ffb223"/><stop offset="82%" stop-color="#ba5508"/>
      <stop offset="94%" stop-color="#ffcf40"/><stop offset="100%" stop-color="#fff4a1"/>
    </linearGradient>
    <linearGradient id="cup-edge" x1="0%" y1="0%" x2="15%" y2="100%">
      <stop offset="0%" stop-color="#fffef3"/><stop offset="30%" stop-color="#ffe069"/>
      <stop offset="56%" stop-color="#ee8f04"/><stop offset="79%" stop-color="#a24400"/>
      <stop offset="89%" stop-color="#ffe27c"/><stop offset="100%" stop-color="#d77712"/>
    </linearGradient>
    <linearGradient id="cup-star" x1="8%" y1="0%" x2="74%" y2="100%">
      <stop offset="0%" stop-color="#ffffff"/><stop offset="45%" stop-color="#ffef9f"/>
      <stop offset="100%" stop-color="#ffb72d"/>
    </linearGradient>
  </defs>
  <ellipse cx="50" cy="88" rx="22" ry="3" fill="#1b153a" opacity=".16"/>
  <ellipse cx="48" cy="52" rx="48" ry="13" transform="rotate(-17 48 52)" fill="none" stroke="#a9c2ff" opacity=".72" stroke-width=".8"/>
  <g transform="rotate(-6 48 47)">
    <path d="M24 18L9 16Q5 16 8 25Q15 47 36 47M72 18L87 16Q91 16 88 25Q81 47 60 47"
      fill="none" stroke="url(#cup-edge)" stroke-width="5.8" stroke-linejoin="round"/>
    <path d="M21 18L9 16Q6 16 7 20M75 18L87 16Q90 16 89 20M10 29Q17 41 28 43M86 29Q79 41 68 43"
      fill="none" stroke="#fff8dc" stroke-width="1.25" stroke-linecap="round"/>
    <path d="M43 54Q47 69 32 74L29 81Q48 88 67 81L64 74Q49 69 53 54Z" fill="url(#cup-metal)" stroke="#d57b04" stroke-width="1"/>
    <path d="M31 75Q48 79 65 75L66 78Q48 83 30 78Z" fill="url(#cup-edge)"/>
    <path d="M28 80Q48 85 68 80L69 84Q48 90 27 84Z" fill="url(#cup-metal)" stroke="#b45803" stroke-width=".8"/>
    <ellipse cx="48" cy="58" rx="7.5" ry="3" fill="url(#cup-edge)"/>
    <path d="M21 12Q22 54 48 57Q74 54 75 12Z" fill="url(#cup-metal)" stroke="#f19a0a"/>
    <path d="M25 18Q27 38 38 48Q30 34 30 19Z" fill="#fff9e0" opacity=".56"/>
    <path d="M27 37Q39 55 64 32Q69 27 73 21Q68 53 48 56Q36 55 27 37Z" fill="url(#cup-edge)" opacity=".36"/>
    <ellipse cx="48" cy="12" rx="27.8" ry="5.8" fill="url(#cup-metal)" stroke="url(#cup-edge)" stroke-width="2.5"/>
    <ellipse cx="48" cy="11.5" rx="25" ry="3.3" fill="url(#cup-edge)"/>
    <path d="M24 13Q48 20 72 13" fill="none" stroke="#fff9e4" stroke-width="1.5"/>
    <path d="M48 23L52.2 31L61 32.5L54.6 39L56.1 48L48 43.6L39.9 48L41.4 39L35 32.5L43.8 31Z"
      fill="url(#cup-star)" stroke="url(#cup-edge)" stroke-width="2" stroke-linejoin="round"/>
    <path d="M48 23L52.2 31L48 36L43.8 31Z" fill="#ffffed" opacity=".5"/>
    <path d="M35 32.5L43.8 31L48 23" fill="none" stroke="#fffce7" stroke-width="1.8" stroke-linejoin="round"/>
  </g>
  <path d="M12 48Q13 54 19 55Q13 56 12 62Q11 56 5 55Q11 54 12 48ZM82 58Q83 64 89 65Q83 66 82 72Q81 66 75 65Q81 64 82 58Z" fill="#ffd24c"/>
</svg>`
