/**
 * The tyres: a lathed carcass, and the lettering that says what it is.
 *
 * Nothing on an F1 car is looked at more, from the cockpit especially, and a plain
 * black ring is the surest sign of a toy. There are two sheets: one for a wheel you
 * can read and one smeared round the axle for a wheel that is turning, because at
 * speed the letters are a band and not a strobe.
 */

import * as THREE from 'three'
import { paintTexture } from './canvas'
import { random } from './random'

const SHEET = { width: 2048, height: 416 }
/** Points down each half of the profile; the sheet is ruled by them. */
const POINTS = 7
const ROWS = POINTS * 2 - 1

/** Height on the sheet of profile point `i`, which may be a fraction. */
const row = (i: number): number => SHEET.height * (1 - i / ROWS)

export function tyreGeometry(
  radius: number,
  width: number,
  rimRadius: number,
): THREE.BufferGeometry {
  const half = width / 2
  const shoulder = 0.026
  const side: [number, number][] = [
    [rimRadius * 0.99, half - 0.022],
    [radius * 0.74, half - 0.004],
    [radius * 0.83, half],
    [radius * 0.905, half - 0.001],
    [radius - shoulder * 0.7, half - 0.007],
    [radius - 0.006, half - shoulder],
    [radius, half - shoulder * 2.2],
  ]
  const profile = [
    ...side.map(([r, x]) => new THREE.Vector2(r, -x)),
    ...[...side].reverse().map(([r, x]) => new THREE.Vector2(r, x)),
  ]
  const geometry = new THREE.LatheGeometry(profile, 40)
  geometry.rotateZ(Math.PI / 2)
  return geometry
}

function paint(g: CanvasRenderingContext2D, turning: boolean, mark: string): void {
  const { width, height } = SHEET
  const dice = random(0x7b1e)
  g.fillStyle = '#191919'
  g.fillRect(0, 0, width, height)

  // The tread: scrubbed, dusty, and picked up in lines round the tyre.
  const [top, bottom] = [row(ROWS - 4.4), row(4.4)]
  g.fillStyle = '#262523'
  g.fillRect(0, top, width, bottom - top)
  for (let i = 0; i < 260; i++) {
    const y = top + dice() * (bottom - top)
    g.fillStyle = dice() < 0.55 ? `rgba(8,8,8,${dice() * 0.35})` : `rgba(96,92,86,${dice() * 0.16})`
    g.fillRect(0, y, width, 0.6 + dice() * 2.4)
  }
  if (!turning) {
    // Graining, in short rolls across it.
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${dice() < 0.6 ? '6,6,6' : '88,84,78'},${dice() * 0.3})`
      g.fillRect(dice() * width, top + dice() * (bottom - top), 2 + dice() * 12, 1 + dice() * 2)
    }
  }

  const yellow = turning ? 'rgba(178,146,20,0.34)' : '#b59312'
  for (const flip of [false, true]) {
    g.save()
    // Written backwards: the renderer mirrors the whole scene once.
    g.translate(width, 0)
    g.scale(-1, 1)
    // The far wall is the near one turned round: its outside edge is lower.
    if (flip) {
      g.translate(width, height)
      g.rotate(Math.PI)
    }
    // Moulded rings, just visible.
    g.fillStyle = 'rgba(70,70,70,0.5)'
    for (const at of [1.05, 3.55]) g.fillRect(0, row(at), width, 1.5)
    if (turning) {
      g.fillStyle = yellow
      g.fillRect(0, row(3.25), width, row(1.7) - row(3.25))
    } else {
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      for (let i = 0; i < 2; i++) {
        const x = width * (0.25 + i * 0.5)
        g.fillStyle = yellow
        g.font = 'italic 900 52px Arial, sans-serif'
        g.fillText('SLIPSTREAM', x, row(2.45))
        // The coloured band, broken for the name.
        g.lineWidth = 7
        g.strokeStyle = yellow
        g.beginPath()
        g.moveTo(x + 230, row(2.9))
        g.lineTo(x + width / 2 - 230, row(2.9))
        g.stroke()
        g.fillStyle = 'rgba(150,150,146,0.75)'
        g.font = '700 21px Arial, sans-serif'
        g.fillText(mark, x + width / 4, row(2.1))
      }
    }
    g.restore()
  }
}

export interface TyreRubber {
  material: THREE.MeshStandardMaterial
  /** Swap between the two sheets. */
  setTurning: (turning: boolean) => void
  dispose: () => void
}

/** @param mark What is moulded into the wall between the names. */
export function tyreRubber(mark: string): TyreRubber {
  const sheets = [false, true].map((turning) => {
    const sheet = paintTexture(SHEET.width, SHEET.height, (g) => paint(g, turning, mark))
    if (sheet) sheet.wrapS = THREE.RepeatWrapping
    return sheet
  })
  const material = new THREE.MeshStandardMaterial({
    map: sheets[0] ?? null,
    color: sheets[0] ? 0xffffff : 0x1b1b1c,
    roughness: 0.78,
    envMapIntensity: 0.55,
  })
  return {
    material,
    setTurning(turning) {
      material.map = sheets[turning ? 1 : 0] ?? null
    },
    dispose() {
      for (const sheet of sheets) sheet?.dispose()
      material.dispose()
    },
  }
}
