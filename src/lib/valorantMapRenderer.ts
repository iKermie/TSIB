// Original Canvas 2D renderer for Pile-t Plane Landing across 12 Valorant map environments.
// No external or ripped assets — every landmark, sky, weather effect, and runway is procedurally drawn.

import {
  IDEAL_TD_END,
  IDEAL_TD_START,
  RUNWAY_END,
  RUNWAY_HALF_WIDTH,
  getMapById,
  type PlaneScenario,
  type PlaneState,
  type ValorantMapConfig,
} from './planeSim'

function drawWeatherParticles(
  ctx: CanvasRenderingContext2D,
  W: number,
  mainH: number,
  weather: ValorantMapConfig['weather'],
  tick: number,
  crosswind: number
) {
  const t = tick * 0.05
  if (weather === 'snow') {
    ctx.fillStyle = 'rgba(235, 248, 255, 0.72)'
    for (let i = 0; i < 42; i++) {
      const px = ((i * 97.3 + t * (65 + crosswind * 12)) % (W + 40) + (W + 40)) % (W + 40) - 20
      const py = ((i * 53.7 + t * (85 + (i % 4) * 18)) % mainH)
      const r = 1.2 + (i % 3) * 0.8
      ctx.beginPath()
      ctx.arc(px, py, r, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (weather === 'dust') {
    ctx.fillStyle = 'rgba(246, 208, 146, 0.28)'
    for (let i = 0; i < 28; i++) {
      const px = ((i * 113 + t * (140 + crosswind * 20)) % (W + 80) + (W + 80)) % (W + 80) - 40
      const py = mainH * 0.35 + ((i * 37) % (mainH * 0.6))
      ctx.fillRect(px, py, 16 + (i % 5) * 6, 1.8)
    }
  } else if (weather === 'rain') {
    ctx.strokeStyle = 'rgba(165, 232, 245, 0.34)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let i = 0; i < 36; i++) {
      const px = ((i * 83 + t * (40 + crosswind * 18)) % W + W) % W
      const py = ((i * 61 + t * 340) % mainH)
      ctx.moveTo(px, py)
      ctx.lineTo(px + crosswind * 1.4, py + 14)
    }
    ctx.stroke()
  } else if (weather === 'neon' || weather === 'void') {
    const col = weather === 'neon' ? 'rgba(56, 240, 212, 0.32)' : 'rgba(167, 139, 250, 0.36)'
    ctx.fillStyle = col
    for (let i = 0; i < 24; i++) {
      const px = ((i * 107 + t * 32 * (i % 2 === 0 ? 1 : -1)) % W + W) % W
      const py = ((i * 49 - t * 28) % mainH + mainH) % mainH
      ctx.beginPath()
      ctx.arc(px, py, 1.4 + (i % 2), 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (weather === 'mist') {
    ctx.fillStyle = 'rgba(230, 240, 235, 0.08)'
    for (let i = 0; i < 5; i++) {
      const mx = ((i * 220 + t * 14) % (W + 320)) - 160
      const my = mainH * (0.34 + i * 0.06)
      ctx.beginPath()
      ctx.ellipse(mx, my, 150, 26, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function drawMapHorizon(
  ctx: CanvasRenderingContext2D,
  W: number,
  mainH: number,
  map: ValorantMapConfig,
  tick: number
) {
  // Drawn in rotated world coordinates where (0, 0) is the center of the horizon
  const t = tick * 0.05
  const span = W * 0.9

  switch (map.id) {
    case 'ascent': {
      // Mediterranean sun & floating Venetian islands + belltower
      const sun = ctx.createRadialGradient(180, -105, 8, 180, -105, 85)
      sun.addColorStop(0, 'rgba(255, 248, 214, 0.95)')
      sun.addColorStop(1, 'rgba(255, 214, 150, 0)')
      ctx.fillStyle = sun
      ctx.beginPath()
      ctx.arc(180, -105, 85, 0, Math.PI * 2)
      ctx.fill()

      // Distant floating rock islands
      const islands = [
        { x: -240, y: -62, w: 68, h: 18 },
        { x: 255, y: -74, w: 82, h: 22 },
      ]
      for (const isl of islands) {
        const bob = Math.sin(t * 0.7 + isl.x) * 3
        ctx.fillStyle = '#5c5550'
        ctx.beginPath()
        ctx.moveTo(isl.x - isl.w / 2, isl.y + bob)
        ctx.lineTo(isl.x + isl.w / 2, isl.y + bob)
        ctx.lineTo(isl.x + isl.w * 0.18, isl.y + isl.h + bob)
        ctx.lineTo(isl.x - isl.w * 0.28, isl.y + isl.h * 0.8 + bob)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = '#d96b43'
        ctx.fillRect(isl.x - isl.w * 0.28, isl.y - 9 + bob, isl.w * 0.56, 9)
      }

      // Venetian skyline & terracotta domes + iconic belltower
      ctx.fillStyle = '#5d4a46'
      for (let x = -span; x < span; x += 48) {
        if (Math.abs(x) < 90) continue
        const bh = 22 + ((Math.abs(x * 7) % 34))
        ctx.fillRect(x, -bh, 36, bh)
        ctx.fillStyle = '#c85a38'
        ctx.beginPath()
        ctx.moveTo(x - 3, -bh)
        ctx.lineTo(x + 18, -bh - 10)
        ctx.lineTo(x + 39, -bh)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = '#5d4a46'
      }
      // Iconic Campanile belltower on right
      ctx.fillStyle = '#b97b5b'
      ctx.fillRect(142, -96, 20, 96)
      ctx.fillStyle = '#d96b43'
      ctx.beginPath()
      ctx.moveTo(138, -96)
      ctx.lineTo(152, -124)
      ctx.lineTo(166, -96)
      ctx.closePath()
      ctx.fill()
      break
    }

    case 'bind': {
      // Blazing Moroccan sun + sand dunes + domes + cyan teleporter towers
      const sun = ctx.createRadialGradient(-170, -110, 12, -170, -110, 95)
      sun.addColorStop(0, 'rgba(255, 240, 195, 0.95)')
      sun.addColorStop(1, 'rgba(245, 165, 75, 0)')
      ctx.fillStyle = sun
      ctx.beginPath()
      ctx.arc(-170, -110, 95, 0, Math.PI * 2)
      ctx.fill()

      // Rolling dunes
      ctx.fillStyle = '#b97d42'
      ctx.beginPath()
      ctx.moveTo(-span, 0)
      ctx.quadraticCurveTo(-240, -48, -60, -12)
      ctx.quadraticCurveTo(160, -56, span, 0)
      ctx.closePath()
      ctx.fill()

      // Sandstone city domes & minarets
      ctx.fillStyle = '#9c663a'
      ctx.beginPath()
      ctx.arc(-190, -16, 26, Math.PI, 0)
      ctx.arc(-145, -12, 18, Math.PI, 0)
      ctx.arc(175, -16, 28, Math.PI, 0)
      ctx.fill()
      ctx.fillRect(-195, -54, 10, 42)
      ctx.fillRect(212, -62, 11, 50)

      // Glowing Radianite teleporter pylons
      for (const tx of [-125, 125]) {
        ctx.fillStyle = '#3a3430'
        ctx.fillRect(tx - 8, -46, 16, 46)
        ctx.fillStyle = '#2fd6c4'
        ctx.fillRect(tx - 3, -40, 6, 28)
      }
      break
    }

    case 'haven': {
      // Himalayan snow peaks + tiered Bhutanese monastery + prayer flags
      ctx.fillStyle = '#5f7386'
      const peaks = [[-360, 125], [-210, 108], [-90, 82], [115, 96], [260, 134], [390, 105]]
      for (const [px, ph] of peaks) {
        ctx.beginPath()
        ctx.moveTo(px - 130, 0)
        ctx.lineTo(px, -ph)
        ctx.lineTo(px + 130, 0)
        ctx.closePath()
        ctx.fill()
        // Snow cap
        ctx.fillStyle = '#e5eef5'
        ctx.beginPath()
        ctx.moveTo(px - 36, -ph * 0.72)
        ctx.lineTo(px, -ph)
        ctx.lineTo(px + 36, -ph * 0.72)
        ctx.lineTo(px + 10, -ph * 0.62)
        ctx.lineTo(px - 14, -ph * 0.66)
        ctx.closePath()
        ctx.fill()
        ctx.fillStyle = '#5f7386'
      }
      // Tiered monastery on left & right
      for (const mx of [-175, 165]) {
        ctx.fillStyle = '#d8cbb8'
        ctx.fillRect(mx - 28, -32, 56, 32)
        ctx.fillStyle = '#b9342e'
        ctx.fillRect(mx - 34, -38, 68, 8)
        ctx.fillRect(mx - 24, -50, 48, 8)
        ctx.fillStyle = '#eab308'
        ctx.fillRect(mx - 12, -56, 24, 6)
      }
      // Colorful prayer flag lines
      const colors = ['#ef4444', '#facc15', '#3b82f6', '#f8fafc', '#22c55e']
      for (let i = 0; i < 12; i++) {
        const fx = -140 + i * 25
        const fy = -22 + Math.sin(i * 0.5 + t * 2) * 3
        ctx.fillStyle = colors[i % colors.length]
        ctx.fillRect(fx, fy, 8, 6)
      }
      break
    }

    case 'split': {
      // Tokyo neon high-rises & magenta/cyan signage
      for (let x = -span; x < span; x += 42) {
        if (Math.abs(x) < 82) continue
        const bh = 42 + ((Math.abs(x * 13) % 92))
        ctx.fillStyle = '#14192e'
        ctx.fillRect(x, -bh, 34, bh)
        // Lit windows
        ctx.fillStyle = (Math.abs(x) % 84 === 0) ? 'rgba(56, 240, 212, 0.55)' : 'rgba(255, 70, 120, 0.55)'
        for (let wy = -bh + 8; wy < -8; wy += 12) {
          ctx.fillRect(x + 6, wy, 8, 4)
          ctx.fillRect(x + 20, wy, 8, 4)
        }
        // Neon roof sign
        ctx.fillStyle = (Math.abs(x) % 126 === 0) ? '#38bdf8' : '#ff4678'
        ctx.fillRect(x + 4, -bh - 5, 26, 3)
      }
      break
    }

    case 'icebox': {
      // Aurora borealis ribbons
      const aur = ctx.createLinearGradient(-260, -140, 260, -60)
      aur.addColorStop(0, 'rgba(52, 211, 153, 0)')
      aur.addColorStop(0.35, 'rgba(52, 211, 153, 0.34)')
      aur.addColorStop(0.65, 'rgba(56, 189, 248, 0.30)')
      aur.addColorStop(1, 'rgba(52, 211, 153, 0)')
      ctx.strokeStyle = aur
      ctx.lineWidth = 18
      ctx.beginPath()
      ctx.moveTo(-320, -90)
      ctx.bezierCurveTo(-120, -155 + Math.sin(t) * 8, 120, -55 + Math.cos(t) * 8, 320, -115)
      ctx.stroke()

      // Jagged glaciers
      ctx.fillStyle = '#89b4cc'
      ctx.beginPath()
      ctx.moveTo(-span, 0)
      ctx.lineTo(-270, -88)
      ctx.lineTo(-160, -34)
      ctx.lineTo(-80, -62)
      ctx.lineTo(0, -14)
      ctx.lineTo(130, -76)
      ctx.lineTo(240, -104)
      ctx.lineTo(span, 0)
      ctx.closePath()
      ctx.fill()

      // Kingdom cranes & shipping containers
      ctx.fillStyle = '#ea580c'
      ctx.fillRect(-165, -24, 34, 24)
      ctx.fillStyle = '#0284c7'
      ctx.fillRect(-126, -20, 28, 20)
      ctx.strokeStyle = '#cbd5e1'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(155, 0)
      ctx.lineTo(155, -72)
      ctx.lineTo(105, -58)
      ctx.stroke()
      break
    }

    case 'breeze': {
      // Sparkling ocean horizon + tropical island cliffs + stone fort + palm trees
      ctx.fillStyle = '#0ea5e9'
      ctx.fillRect(-span, -10, span * 2, 16)
      // Island cliffs
      ctx.fillStyle = '#2d7a4b'
      ctx.beginPath()
      ctx.moveTo(-340, 0)
      ctx.quadraticCurveTo(-240, -68, -115, 0)
      ctx.moveTo(110, 0)
      ctx.quadraticCurveTo(235, -78, 360, 0)
      ctx.fill()
      // Historic stone fort walls on left hill
      ctx.fillStyle = '#c9b79c'
      ctx.fillRect(-235, -42, 54, 22)
      for (let bx = -235; bx < -181; bx += 12) ctx.fillRect(bx, -48, 7, 6)
      // Palm tree silhouettes
      for (const px of [-140, 145, 178]) {
        ctx.strokeStyle = '#78502b'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(px, 0)
        ctx.quadraticCurveTo(px + 6, -22, px + 10, -40)
        ctx.stroke()
        ctx.fillStyle = '#15803d'
        for (let a = 0; a < 5; a++) {
          const ang = -2.6 + a * 0.65
          ctx.beginPath()
          ctx.ellipse(px + 10 + Math.cos(ang) * 10, -40 + Math.sin(ang) * 6, 12, 3, ang, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      break
    }

    case 'fracture': {
      // Left: red-rock desert mesas; Right: lush biodome forest; Center: glowing green Radianite collider arch
      ctx.fillStyle = '#9a4d2e'
      ctx.beginPath()
      ctx.moveTo(-span, 0)
      ctx.lineTo(-300, -76)
      ctx.lineTo(-175, -76)
      ctx.lineTo(-120, -28)
      ctx.lineTo(-70, 0)
      ctx.closePath()
      ctx.fill()

      ctx.fillStyle = '#2d6a4f'
      ctx.beginPath()
      ctx.moveTo(75, 0)
      ctx.quadraticCurveTo(190, -82, 340, -30)
      ctx.lineTo(span, 0)
      ctx.closePath()
      ctx.fill()

      // Glowing green collider arch spanning the horizon
      ctx.strokeStyle = 'rgba(74, 222, 128, 0.72)'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.arc(0, 12, 128, Math.PI * 1.08, Math.PI * 1.92)
      ctx.stroke()
      ctx.strokeStyle = '#334155'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(0, 12, 134, Math.PI * 1.08, Math.PI * 1.92)
      ctx.stroke()
      break
    }

    case 'pearl': {
      // Underwater glass Radianite dome ribs + caustic rays + swimming fish + Lisbon rooftops
      ctx.strokeStyle = 'rgba(103, 232, 249, 0.25)'
      ctx.lineWidth = 3
      for (const r of [180, 260, 340]) {
        ctx.beginPath()
        ctx.arc(0, 40, r, Math.PI, 0)
        ctx.stroke()
      }
      // Caustic beams
      const rayGrad = ctx.createLinearGradient(0, -180, 0, 0)
      rayGrad.addColorStop(0, 'rgba(125, 249, 255, 0.22)')
      rayGrad.addColorStop(1, 'rgba(125, 249, 255, 0)')
      ctx.fillStyle = rayGrad
      for (const rx of [-180, -40, 120]) {
        ctx.beginPath()
        ctx.moveTo(rx, -180)
        ctx.lineTo(rx + 42, -180)
        ctx.lineTo(rx + 90, 0)
        ctx.lineTo(rx + 10, 0)
        ctx.closePath()
        ctx.fill()
      }
      // Swimming manta / fish silhouettes
      ctx.fillStyle = 'rgba(56, 189, 248, 0.35)'
      const fx = ((t * 24) % 420) - 210
      ctx.beginPath()
      ctx.ellipse(fx, -95, 16, 5, 0, 0, Math.PI * 2)
      ctx.fill()

      // Lisbon terraced buildings
      ctx.fillStyle = '#334e68'
      for (let x = -280; x <= 280; x += 44) {
        if (Math.abs(x) < 95) continue
        const bh = 24 + (Math.abs(x * 5) % 28)
        ctx.fillRect(x, -bh, 34, bh)
        ctx.fillStyle = '#e06c55'
        ctx.fillRect(x - 2, -bh - 5, 38, 5)
        ctx.fillStyle = '#334e68'
      }
      break
    }

    case 'lotus': {
      // Western Ghats misty hills + waterfalls + ancient stone temple & glowing pink lotus
      ctx.fillStyle = '#2d5a47'
      ctx.beginPath()
      ctx.moveTo(-span, 0)
      ctx.quadraticCurveTo(-220, -95, -90, -20)
      ctx.quadraticCurveTo(0, -55, 105, -18)
      ctx.quadraticCurveTo(235, -100, span, 0)
      ctx.closePath()
      ctx.fill()

      // Waterfalls
      ctx.fillStyle = 'rgba(205, 245, 250, 0.55)'
      ctx.fillRect(-205, -62, 10, 62)
      ctx.fillRect(218, -68, 12, 68)

      // Stepped Indian temple silhouette
      ctx.fillStyle = '#6c584c'
      ctx.fillRect(-162, -36, 48, 36)
      ctx.fillRect(-152, -52, 28, 16)
      ctx.fillRect(122, -40, 52, 40)
      ctx.fillRect(134, -58, 28, 18)

      // Giant glowing lotus blossom on right temple
      ctx.fillStyle = '#f472b6'
      for (let a = -2; a <= 2; a++) {
        ctx.beginPath()
        ctx.ellipse(148 + a * 6, -64, 5, 12, a * 0.35, 0, Math.PI * 2)
        ctx.fill()
      }
      break
    }

    case 'sunset': {
      // Big glowing LA sunset disk + downtown skyline + California palms
      const sun = ctx.createRadialGradient(0, -35, 10, 0, -35, 92)
      sun.addColorStop(0, 'rgba(255, 241, 180, 0.98)')
      sun.addColorStop(0.5, 'rgba(251, 146, 60, 0.72)')
      sun.addColorStop(1, 'rgba(244, 63, 94, 0)')
      ctx.fillStyle = sun
      ctx.beginPath()
      ctx.arc(0, -35, 92, 0, Math.PI * 2)
      ctx.fill()

      // Downtown LA silhouette
      ctx.fillStyle = '#261830'
      const towers = [[-220, 68], [-185, 86], [-152, 54], [148, 62], [182, 92], [218, 58]]
      for (const [tx, th] of towers) ctx.fillRect(tx, -th, 26, th)

      // Tall LA palms flanking the boulevard
      for (const px of [-115, -88, 92, 120]) {
        ctx.strokeStyle = '#1f1226'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(px, 0)
        ctx.lineTo(px + (px < 0 ? -4 : 4), -52)
        ctx.stroke()
        ctx.fillStyle = '#1f1226'
        for (let a = 0; a < 5; a++) {
          const ang = -2.5 + a * 0.62
          ctx.beginPath()
          ctx.ellipse(px + (px < 0 ? -4 : 4) + Math.cos(ang) * 9, -52 + Math.sin(ang) * 5, 11, 2.5, ang, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      break
    }

    case 'abyss': {
      // Bottomless void chasm cliffs + floating Hourglass stone monoliths with glowing purple runes
      ctx.fillStyle = '#181c36'
      ctx.beginPath()
      ctx.moveTo(-span, 0)
      ctx.lineTo(-260, -110)
      ctx.lineTo(-145, -75)
      ctx.lineTo(-110, 0)
      ctx.closePath()
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(110, 0)
      ctx.lineTo(155, -82)
      ctx.lineTo(270, -118)
      ctx.lineTo(span, 0)
      ctx.closePath()
      ctx.fill()

      // Floating monoliths
      for (const [mx, my, mh] of [[-190, -56, 42], [185, -64, 48]]) {
        const bob = Math.sin(t * 1.1 + mx) * 5
        ctx.fillStyle = '#2e2b4f'
        ctx.fillRect(mx - 12, my - mh + bob, 24, mh)
        ctx.fillStyle = '#a78bfa'
        ctx.fillRect(mx - 2, my - mh + 8 + bob, 4, mh - 16)
      }
      break
    }

    case 'corrode': {
      // Mont-Saint-Michel abbey spire in the distance + corroded salt-mining towers
      ctx.fillStyle = '#475569'
      ctx.beginPath()
      ctx.moveTo(-250, 0)
      ctx.lineTo(-195, -52)
      ctx.lineTo(-140, 0)
      ctx.closePath()
      ctx.fill()
      // Medieval abbey spire
      ctx.fillStyle = '#334155'
      ctx.fillRect(-203, -72, 16, 26)
      ctx.beginPath()
      ctx.moveTo(-201, -72)
      ctx.lineTo(-195, -104)
      ctx.lineTo(-189, -72)
      ctx.closePath()
      ctx.fill()

      // Industrial Radianite salt towers on right
      ctx.fillStyle = '#3f4952'
      ctx.fillRect(145, -64, 22, 64)
      ctx.fillRect(182, -48, 28, 48)
      ctx.fillStyle = '#14b8a6'
      ctx.fillRect(152, -56, 8, 22)
      ctx.fillRect(190, -40, 12, 14)
      break
    }
  }
  void mainH
}

export function drawCockpitScene(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  st: PlaneState,
  sc: PlaneScenario
) {
  const map = getMapById(sc.mapId) || getMapById('ascent')!
  const runwayEnd = sc.runwayEnd || RUNWAY_END
  const mainH = H
  ctx.clearRect(0, 0, W, H)

  // ---- 1. Main Perspective Approach View ----
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, W, mainH)
  ctx.clip()

  const cx = W / 2
  const horizonY = mainH * 0.45 + st.pitch * 4.8

  // Sky, horizon landmarks, and ground rotated by aircraft bank
  ctx.save()
  ctx.translate(cx, horizonY)
  ctx.rotate((-st.bank * Math.PI) / 180)

  const skyGrad = ctx.createLinearGradient(0, -mainH, 0, 0)
  skyGrad.addColorStop(0, map.palette.skyTop)
  skyGrad.addColorStop(0.58, map.palette.skyMid)
  skyGrad.addColorStop(1, map.palette.skyHorizon)
  ctx.fillStyle = skyGrad
  ctx.fillRect(-W, -mainH * 1.4, W * 2, mainH * 1.4 + 2)

  // Map-specific horizon landmarks
  drawMapHorizon(ctx, W, mainH, map, st.tick)

  // Ground plane (Abyss shows dramatic void glow below the bridge!)
  const gndGrad = ctx.createLinearGradient(0, 0, 0, mainH * 1.2)
  gndGrad.addColorStop(0, map.palette.groundFar)
  gndGrad.addColorStop(1, map.palette.groundNear)
  ctx.fillStyle = gndGrad
  ctx.fillRect(-W, 0, W * 2, mainH * 1.4)

  // Perspective projection for runway & markings
  const focal = W * 0.72
  const camAlt = Math.max(2.2, st.alt)
  const proj = (wx: number, wy: number) => {
    const dz = wx - st.x
    if (dz <= 4) return null
    const sx = ((wy - st.lateral) / dz) * focal
    const sy = (camAlt / dz) * focal
    return { sx, sy }
  }

  // Approach corridor guide lights (leading into threshold)
  for (let ax = -360; ax < 0; ax += 60) {
    const p = proj(ax, 0)
    if (!p) continue
    const pulse = (Math.floor(st.tick / 3) % 6) === Math.floor((ax + 360) / 60)
    ctx.fillStyle = pulse ? '#ffffff' : map.palette.runwayEdge
    ctx.beginPath()
    ctx.arc(p.sx, p.sy, pulse ? 3.5 : 2, 0, Math.PI * 2)
    ctx.fill()
  }

  // Runway polygon
  const nearX = Math.max(0, st.x + 12)
  const pNL = proj(nearX, -RUNWAY_HALF_WIDTH)
  const pNR = proj(nearX, RUNWAY_HALF_WIDTH)
  const pFL = proj(runwayEnd, -RUNWAY_HALF_WIDTH)
  const pFR = proj(runwayEnd, RUNWAY_HALF_WIDTH)

  if (pNL && pNR && pFL && pFR) {
    ctx.fillStyle = map.palette.runway
    ctx.beginPath()
    ctx.moveTo(pNL.sx, pNL.sy)
    ctx.lineTo(pNR.sx, pNR.sy)
    ctx.lineTo(pFR.sx, pFR.sy)
    ctx.lineTo(pFL.sx, pFL.sy)
    ctx.closePath()
    ctx.fill()

    ctx.strokeStyle = map.palette.runwayEdge
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(pNL.sx, pNL.sy)
    ctx.lineTo(pFL.sx, pFL.sy)
    ctx.moveTo(pNR.sx, pNR.sy)
    ctx.lineTo(pFR.sx, pFR.sy)
    ctx.stroke()

    const tdNear = Math.max(IDEAL_TD_START, st.x + 12)
    if (tdNear < IDEAL_TD_END) {
      const tNL = proj(tdNear, -RUNWAY_HALF_WIDTH * 0.78)
      const tNR = proj(tdNear, RUNWAY_HALF_WIDTH * 0.78)
      const tFL = proj(IDEAL_TD_END, -RUNWAY_HALF_WIDTH * 0.78)
      const tFR = proj(IDEAL_TD_END, RUNWAY_HALF_WIDTH * 0.78)
      if (tNL && tNR && tFL && tFR) {
        ctx.fillStyle = 'rgba(34, 197, 94, 0.24)'
        ctx.beginPath()
        ctx.moveTo(tNL.sx, tNL.sy)
        ctx.lineTo(tNR.sx, tNR.sy)
        ctx.lineTo(tFR.sx, tFR.sy)
        ctx.lineTo(tFL.sx, tFL.sy)
        ctx.closePath()
        ctx.fill()
      }
    }

    if (st.x < 40) {
      ctx.fillStyle = 'rgba(255,255,255,0.88)'
      for (let k = -16; k <= 16; k += 6) {
        const k1 = proj(8, k - 1.4)
        const k2 = proj(8, k + 1.4)
        const k3 = proj(44, k + 1.4)
        const k4 = proj(44, k - 1.4)
        if (k1 && k2 && k3 && k4) {
          ctx.beginPath()
          ctx.moveTo(k1.sx, k1.sy)
          ctx.lineTo(k2.sx, k2.sy)
          ctx.lineTo(k3.sx, k3.sy)
          ctx.lineTo(k4.sx, k4.sy)
          ctx.closePath()
          ctx.fill()
        }
      }
    }

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)'
    ctx.lineWidth = 2.4
    for (let dx = 60; dx < runwayEnd - 40; dx += 75) {
      const a = proj(Math.max(dx, st.x + 14), 0)
      const b = proj(Math.min(dx + 38, runwayEnd), 0)
      if (a && b && dx + 38 > st.x + 14) {
        ctx.beginPath()
        ctx.moveTo(a.sx, a.sy)
        ctx.lineTo(b.sx, b.sy)
        ctx.stroke()
      }
    }

    const distToAim = Math.max(1, 220 - st.x)
    const glideAngle = Math.atan2(st.alt, distToAim) * (180 / Math.PI)
    for (let i = 0; i < 4; i++) {
      const pp = proj(180, -RUNWAY_HALF_WIDTH - 10 - i * 4.5)
      if (!pp) continue
      const isWhite = glideAngle > 2.6 + i * 0.5
      ctx.fillStyle = isWhite ? '#f8fafc' : '#ef4444'
      ctx.beginPath()
      ctx.arc(pp.sx, pp.sy, 3.6, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  ctx.restore()

  drawWeatherParticles(ctx, W, mainH, map.weather, st.tick, sc.crosswind)

  // ---- 2. Minimalist HUD Crosshair & Velocity Vector ----
  const hudColor = st.stalled ? '#f87171' : 'rgba(248, 250, 252, 0.92)'
  ctx.strokeStyle = hudColor
  ctx.lineWidth = 2

  const cy = mainH * 0.45
  ctx.beginPath()
  ctx.moveTo(cx - 32, cy)
  ctx.lineTo(cx - 12, cy)
  ctx.lineTo(cx - 12, cy + 6)
  ctx.moveTo(cx + 32, cy)
  ctx.lineTo(cx + 12, cy)
  ctx.lineTo(cx + 12, cy + 6)
  ctx.stroke()
  ctx.fillStyle = hudColor
  ctx.beginPath()
  ctx.arc(cx, cy, 2.5, 0, Math.PI * 2)
  ctx.fill()

  const fpvY = Math.max(24, Math.min(mainH - 24, cy - (st.vz / Math.max(20, st.speed)) * 220))
  ctx.strokeStyle = '#38f0d4'
  ctx.lineWidth = 1.8
  ctx.beginPath()
  ctx.arc(cx, fpvY, 6, 0, Math.PI * 2)
  ctx.moveTo(cx - 14, fpvY)
  ctx.lineTo(cx - 6, fpvY)
  ctx.moveTo(cx + 6, fpvY)
  ctx.lineTo(cx + 14, fpvY)
  ctx.stroke()

  ctx.restore()
}
