/**
 * How long the graphics card spent on a frame.
 *
 * The time between frames cannot tell a card that is struggling from a browser
 * that is merely calling late: a background window, a busy machine, a screen set
 * to 50Hz. Only the first is a reason to draw fewer pixels.
 *
 * Results arrive a few frames late, and not every browser gives them.
 */

import type * as THREE from 'three'

export interface GpuClock {
  /** Wrap the frame's drawing in these. */
  begin: () => void
  end: () => void
  /** The last finished measurement, ms. Null if this browser will not say. */
  last: () => number | null
}

/** The parts of EXT_disjoint_timer_query_webgl2 used here. */
interface TimerExtension {
  TIME_ELAPSED_EXT: number
  GPU_DISJOINT_EXT: number
}

export function createGpuClock(renderer: THREE.WebGLRenderer): GpuClock {
  const gl = renderer.getContext() as WebGL2RenderingContext
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null
  if (!timer) return { begin: () => undefined, end: () => undefined, last: () => null }

  let pending: WebGLQuery | null = null
  let measuring = false
  let last: number | null = null
  return {
    begin() {
      if (pending) return
      pending = gl.createQuery()
      gl.beginQuery(timer.TIME_ELAPSED_EXT, pending)
      measuring = true
    },
    end() {
      if (measuring) {
        gl.endQuery(timer.TIME_ELAPSED_EXT)
        measuring = false
        return
      }
      if (!pending || !gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE)) return
      const spoiled = gl.getParameter(timer.GPU_DISJOINT_EXT) as boolean
      if (!spoiled) last = (gl.getQueryParameter(pending, gl.QUERY_RESULT) as number) / 1e6
      gl.deleteQuery(pending)
      pending = null
    },
    last: () => last,
  }
}
