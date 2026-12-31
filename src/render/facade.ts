/**
 * Buildings with rooms in them.
 *
 * Every building is a stretched box, and a box with lit squares painted on it looks
 * like one from any distance. Here the wall is drawn per pixel, in metres: frames,
 * spandrels and slabs, and behind each pane a room worked out by following the
 * line of sight to its back wall. Driving past, the rooms shift behind the glass
 * as real ones do, and not one extra triangle is drawn.
 */

import * as THREE from 'three'
import { NOISE_GLSL } from './lampLight'
import { inPieces } from './pieces'

/** What kind of wall a box wears. The numbers are read by the shader. */
export const FACADE = {
  /** Office tower: floor to ceiling glass, whole floors lit. */
  glass: 0,
  /** Flats: punched windows, blinds, a ledge at every floor. */
  flats: 1,
  /** Shops at street level with a lit sign over them, glass above. */
  podium: 2,
  /** Garages below, hospitality above. */
  pit: 3,
  /** Plant and lift housings on the roof. */
  plant: 4,
  /** Balconies across the whole front, as on the Sands. */
  hotel: 5,
} as const

export type Facade = (typeof FACADE)[keyof typeof FACADE]

export interface Block {
  x: number
  z: number
  /** Height of the bottom of the box, m. Zero stands on the ground. */
  base?: number
  width: number
  depth: number
  height: number
  heading: number
  facade?: Facade
}

const VERTEX = /* glsl */ `
  #include <begin_vertex>
  #ifdef USE_INSTANCING
  {
    vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    bool side = abs(normal.x) > 0.5;
    vec3 acrossWall = side ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
    mat4 place = modelMatrix * instanceMatrix;
    vec3 seen = (place * vec4(position, 1.0)).xyz - cameraPosition;
    vWall = vec4(
      (dot(position, acrossWall) + 0.5) * dot(size, acrossWall),
      position.y * size.y,
      dot(size, acrossWall),
      size.y);
    vSight = vec3(
      dot(seen, normalize((place * vec4(acrossWall, 0.0)).xyz)),
      seen.y,
      -dot(seen, normalize((place * vec4(normal, 0.0)).xyz)));
    vStyle = vec4(style.xy, abs(normal.y), style.z);
    vBase = instanceMatrix[3].y;
    vCrown = vec4(0.0);
  }
  #else
  {
    // A tower with an outline of its own (skyline.ts): nothing is stretched, so how
    // far along the wall each corner is comes with it.
    vec3 seen = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
    vWall = vec4(wall.x, position.y - wall.y, 0.0, wall.z - wall.y);
    vSight = vec3(
      dot(seen, normalize((modelMatrix * vec4(normal.z, 0.0, -normal.x, 0.0)).xyz)),
      seen.y,
      -dot(seen, normalize((modelMatrix * vec4(normal, 0.0)).xyz)));
    vStyle = vec4(style.xy, abs(normal.y), style.z);
    vBase = wall.y;
    vCrown = crown;
  }
  #endif
`

const FRAGMENT = /* glsl */ `
  #include <color_fragment>
  vec3 roomLight = vec3(0.0);
  float glassAmount = 0.0;
  if (vStyle.z < 0.5) {
    float seed = vStyle.x;
    float kind = floor(vStyle.y + 0.5);
    float up = vWall.y;
    float street = up + vBase;

    // Bay width, floor height, frame thickness either way, room depth.
    vec2 bay = vec2(1.5, 3.6);
    vec2 frame = vec2(0.16, 0.95);
    float deep = 6.0;
    // Mostly dark by race time, but for the odd floor still at work.
    float chance = 0.2 + 0.55 * step(0.8, hash21(vec2(floor(up / 3.6), seed * 91.0)));
    float roomBays = 1.0 + floor(seed * 2.99);
    // The tall offices keep more floors lit, and light them end to end.
    if (vCrown.w > 0.0 && kind == 0.0) {
      float at_ = hash21(vec2(floor(up / 3.6), seed * 91.0));
      chance = 0.14 + 0.32 * fract(seed * 7.0) + 0.5 * step(0.74, at_);
      roomBays = 3.0 + floor(seed * 3.99);
    }
    if (kind == 1.0) { bay = vec2(3.1, 3.1); frame = vec2(0.75, 0.85); deep = 4.0; chance = 0.24; roomBays = 1.0; }
    if (kind == 2.0) {
      bay = street < 5.2 ? vec2(4.8, 5.2) : vec2(2.4, 4.0);
      frame = street < 5.2 ? vec2(0.12, 0.7) : vec2(0.08, 0.6);
      deep = 7.0; chance = street < 5.2 ? 0.82 : 0.4; roomBays = 2.0;
      if (street >= 5.2) up -= 5.2;
    }
    if (kind == 3.0) {
      bay = street < 5.0 ? vec2(6.0, 5.0) : vec2(3.0, 5.0);
      frame = street < 5.0 ? vec2(0.35, 0.75) : vec2(0.06, 0.55);
      deep = 9.0; chance = street < 5.0 ? 0.9 : 0.62; roomBays = street < 5.0 ? 1.0 : 3.0;
    }
    if (kind == 5.0) { bay = vec2(4.2, 3.3); frame = vec2(0.16, 0.75); deep = 5.0; chance = 0.36; roomBays = 1.0; }

    vec2 at = vec2(vWall.x, up) / bay;
    vec2 cell = floor(at);
    vec2 f = at - cell;
    vec2 px = fwidth(vec2(vWall.x, vWall.y)) / bay;
    float coarse = max(px.x, px.y);

    // The wall itself: slabs and panels, streaked by the weather.
    float weather = noise21(vec2(vWall.x * 0.35, up * 0.05) + seed * 40.0);
    diffuseColor.rgb *= 0.72 + 0.45 * weather;
    float seam = 1.0 - smoothstep(0.0, 0.03 + px.y, min(f.y, 1.0 - f.y));
    diffuseColor.rgb *= 1.0 - 0.4 * seam * step(coarse, 0.5);

    // A solid pier at each corner, rounded: light falls off round it. Two walls of
    // glass meeting at a knife edge is what makes a box look like a box.
    float corner = 1.0;
    if (vWall.z > 0.0 && kind != 4.0) {
      float out_ = min(vWall.x, vWall.z - vWall.x);
      corner = smoothstep(1.05 - px.x * bay.x, 1.05 + px.x * bay.x, out_);
      float round_ = clamp(out_ / 1.05, 0.0, 1.0);
      diffuseColor.rgb *= mix(0.45 + 0.85 * sqrt(round_ * (2.0 - round_)), 1.0, corner);
    }
    if (kind != 4.0) {
      vec2 edge = frame / bay * 0.5;
      vec2 pane = smoothstep(edge - px * 0.5, edge + px * 0.5, f) * (1.0 - smoothstep(1.0 - edge - px * 0.5, 1.0 - edge + px * 0.5, f));
      // Past a few pixels a window, use how much of the wall is glass.
      vec2 share = 1.0 - edge * 2.0;
      // Each way on its own: floors are twice as tall as bays are wide, so the lines between
      // them last longer, and they are what a tower looks like from across the bay.
      pane = mix(pane, share, smoothstep(vec2(0.35), vec2(0.9), px));
      float glass = pane.x * pane.y * corner;

      // Far off, whole groups of windows share one light, or they would crawl.
      vec2 group = exp2(floor(max(log2(px * 2.5), 0.0)));
      vec2 room = vec2(floor(cell.x / max(roomBays, group.x)), floor(cell.y / group.y));
      float dice = hash21(room + seed * 173.0);
      float lit = step(1.0 - chance, dice);
      // A group is part lit and part dark, so it is never all of one or the other:
      // left at that, a tower a mile off is a barcode.
      lit = mix(chance, lit, inversesqrt(group.x * group.y));
      float mood = hash21(room * 1.7 + seed * 31.0);

      // Follow the line of sight through the pane to whatever it hits first.
      vec3 dir = normalize(vSight);
      vec3 size = vec3(bay.x * roomBays, bay.y, deep);
      vec2 in_ = vec2(mod(vWall.x, size.x), f.y * bay.y);
      vec2 wall = vec2(dir.x > 0.0 ? size.x - in_.x : in_.x, dir.y > 0.0 ? size.y - in_.y : in_.y)
        / max(abs(dir.xy), 1e-3);
      float back = size.z / max(dir.z, 1e-3);
      float reach = min(min(wall.x, wall.y), back);
      vec3 hit = vec3(in_, 0.0) + dir * reach;
      float shade = 0.55 + 0.3 * hit.y / size.y;
      if (reach == wall.y) {
        // Ceiling with its light panels, or floor.
        vec2 tile = abs(fract(hit.xz / vec2(2.4, 2.0)) - 0.5);
        shade = dir.y > 0.0 ? 0.62 + 2.0 * step(tile.x, 0.3) * step(tile.y, 0.12) : 0.24;
      } else if (reach == back) {
        // Something stands against the back wall.
        float tall = 0.5 + 1.5 * hash21(vec2(floor(hit.x / 0.9), dice * 71.0));
        shade *= hit.y < tall ? 0.45 : 1.0;
      }
      shade *= 1.0 - 0.45 * min(hit.z / size.z, 1.0);
      // From below, a lit room is its ceiling: bright at the head of the window, dim at the sill.
      shade = mix(shade, 0.3 + 0.55 * f.y, smoothstep(0.12, 0.45, coarse));
      shade = mix(shade, 0.58, smoothstep(0.5, 1.1, coarse));
      // No two panes of one room are the same: a blind, a pillar, a lamp further in.
      float own = hash21(cell + seed * 57.0);
      shade *= mix(0.45 + 0.85 * own, 0.9, smoothstep(0.4, 1.0, px.x));

      // One building buys one kind of tube, so the colour changes from tower to tower and
      // hardly at all within one. Orange next to blue next to white is a quilt.
      vec3 lamp = mix(vec3(1.0, 0.77, 0.5), vec3(1.0, 0.93, 0.82), mood);
      if (kind == 0.0) {
        float tube = fract(seed * 37.0);
        if (tube < 0.45) lamp = mix(vec3(0.72, 0.92, 1.0), vec3(0.84, 1.0, 0.94), mood);
        else if (tube < 0.75) lamp = mix(vec3(1.0, 0.92, 0.78), vec3(0.96, 1.0, 0.95), mood);
      }
      float power = 0.25 + 0.6 * pow(fract(dice * 57.0), 1.6);
      if (vCrown.w > 0.0) power = kind == 0.0 ? 0.55 + 0.55 * fract(dice * 57.0) : power * 1.6;
      if (kind == 1.0 || kind == 5.0) {
        // Blinds, drawn to a different height in every window.
        float drawn = fract(mood * 13.0);
        shade = mix(shade, 0.42, step(1.0 - drawn, f.y) * step(0.35, fract(mood * 29.0)));
        // Bedside lamps and televisions, not office tubes: most of them dim.
        power *= 0.35 + 0.75 * own * own;
      }
      if (kind == 3.0) { lamp = vec3(1.0, 0.96, 0.9); power = 0.3 + 0.3 * mood; }
      if (kind == 2.0 && street < 5.2) power = 0.5 + 0.4 * mood;
      // An empty floor is never quite black: the lift lobby is on, or the exit signs are.
      float left_ = 0.1 * smoothstep(0.35, 1.0, hash21(room * 2.3 + seed * 19.0));
      roomLight = lamp * mix(left_, power, lit) * shade * glass * 0.42;
      // The pane sits back from the wall, so its head and one side are in shadow.
      vec2 set = smoothstep(edge, edge + vec2(0.16, 0.3) / bay, vec2(f.x, 1.0 - f.y));
      float reveal = mix(1.0, 0.35 + 0.65 * set.x * set.y, pane.x * pane.y * (1.0 - smoothstep(0.1, 0.35, coarse)));
      roomLight *= reveal;
      // Unlit glass is a poor mirror, and what it faces is the glow of a city.
      roomLight += vec3(0.03, 0.034, 0.046) * glass * (0.35 + 0.65 * weather) * (1.0 - 0.7 * lit);
      glassAmount = glass;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.016, 0.02), glass * 0.94);

      // A sign along the shopfront.
      if (kind == 2.0) {
        float band = smoothstep(4.55, 4.6, street) * (1.0 - smoothstep(5.05, 5.1, street));
        float unit = floor(vWall.x / 9.6);
        float hue = hash21(vec2(unit, seed * 11.0));
        vec3 sign_ = hue < 0.3 ? vec3(0.9, 0.12, 0.1) : hue < 0.55 ? vec3(0.95, 0.9, 0.8) : hue < 0.8 ? vec3(0.1, 0.5, 0.9) : vec3(0.95, 0.6, 0.1);
        float ends = step(0.12, fract(vWall.x / 9.6)) * step(fract(vWall.x / 9.6), 0.88);
        roomLight += sign_ * band * ends * step(0.3, fract(hue * 17.0)) * 0.8;
      }
      // Some towers wear a line of light round the top.
      if (kind == 0.0 && seed > 0.62 && vCrown.w == 0.0) {
        float crown = smoothstep(vWall.w - 1.3, vWall.w - 1.1, vWall.y);
        roomLight += mix(vec3(0.35, 0.6, 1.0), vec3(1.0, 0.75, 0.45), step(0.8, seed)) * crown * 1.1;
      }
      // Others are floodlit: lamps on a ledge below the top, washing up what is above.
      if (vCrown.w > 0.0) {
        float over = (vWall.y - (vWall.w - vCrown.w)) / vCrown.w;
        // Each lamp makes a scallop of light on the wall over it, until they are too far
        // off to tell apart.
        float beam = 1.0 - abs(fract(vWall.x / 4.5) - 0.5) * 2.0;
        beam = mix(0.35 + 0.65 * smoothstep(over * 0.5, over * 0.5 + 0.6, beam), 0.6, smoothstep(0.2, 0.8, coarse));
        float washed = step(0.0, over) * exp(-over * 1.9) * beam;
        roomLight += vCrown.rgb * washed * (1.0 - 0.7 * glass) * 1.5;
      }
    }
    // The circuit's own light, spilling up the front of whatever stands beside it.
    // The floodlights are aimed at the road: a street back, or six floors up, there is
    // only the glow of the city, and a wall is a dark shape with lit windows in it.
    float spill = vStyle.w * exp(-max(street - 5.0, 0.0) / 15.0);
    roomLight += diffuseColor.rgb * vec3(0.97, 0.985, 1.0) * 0.55 * spill;
    roomLight += diffuseColor.rgb * vec3(0.9, 0.62, 0.4) * 0.07 * exp(-max(street, 0.0) / 30.0);
    // And the haze lights everything a little, so the frame of a tower shows between
    // its windows. Without it the lit ones hang in the air as loose squares.
    roomLight += diffuseColor.rgb * vec3(0.82, 0.8, 0.86) * 0.085;
    diffuseColor.rgb *= 0.13 + 0.6 * spill;
  } else {
    diffuseColor.rgb *= 0.1;
  }
`

/** The wall shader, for stretched boxes or for towers that bring their own outline. */
export function facadeMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute vec3 style;
        #ifndef USE_INSTANCING
        // Along the wall, foot of the building, top of it.
        attribute vec3 wall;
        attribute vec4 crown;
        #endif
        varying vec4 vWall;
        varying vec3 vSight;
        varying vec4 vStyle;
        varying float vBase;
        // Colour of the floodlit top, and how far down it comes, m.
        varying vec4 vCrown;
        `,
      )
      .replace('#include <begin_vertex>', VERTEX)
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec4 vWall;
        varying vec3 vSight;
        varying vec4 vStyle;
        varying float vBase;
        varying vec4 vCrown;
        ${NOISE_GLSL}
        `,
      )
      .replace('#include <color_fragment>', FRAGMENT)
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = mix(roughness, 0.12, glassAmount);',
      )
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance += roomLight;',
      )
  }
  return material
}

/** @param clearance How far a point is outside the circuit, m: its light fades with that. */
export function buildBlocks(
  blocks: Block[],
  clearance: (x: number, z: number) => number,
): THREE.InstancedMesh[] {
  const geometry = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  // Without its underside, which is the fourth of the six faces.
  const faces = Array.from(geometry.getIndex()!.array)
  faces.splice(18, 6)
  geometry.clearGroups()
  geometry.setIndex(faces)
  const mesh = new THREE.InstancedMesh(geometry, facadeMaterial(), blocks.length)
  const styles = new Float32Array(blocks.length * 3)
  const up = new THREE.Vector3(0, 1, 0)
  const colour = new THREE.Color()
  /** Painted concrete, stone, brick and cladding. Nothing brighter than it is. */
  const walls = [0x8d857a, 0xa39c90, 0x6f7276, 0x857468, 0x9aa0a3, 0x77706a, 0x5c6269]
  blocks.forEach((block, i) => {
    // From where it stands, so a building keeps its look if others come and go.
    const seed = Math.abs(Math.sin(block.x * 12.9 + block.z * 78.2) * 43758.5) % 1
    const gap = clearance(block.x, block.z) - Math.hypot(block.width, block.depth) / 2
    const spill = Math.exp(-Math.max(gap, 0) / 26)
    styles.set([seed, block.facade ?? FACADE.glass, spill], i * 3)
    mesh.setColorAt(i, colour.setHex(walls[Math.floor(seed * walls.length)]!))
    mesh.setMatrixAt(
      i,
      new THREE.Matrix4().compose(
        new THREE.Vector3(block.x, block.base ?? 0, block.z),
        new THREE.Quaternion().setFromAxisAngle(up, block.heading),
        new THREE.Vector3(block.width, block.height, block.depth),
      ),
    )
  })
  geometry.setAttribute('style', new THREE.InstancedBufferAttribute(styles, 3))
  mesh.name = 'buildings'
  return inPieces(mesh, { square: 1200 })
}

/**
 * One footprint into the boxes that stand on it: a podium along the street, a tower
 * set back on top, sometimes a second setback, and plant on the roof. A city of
 * single extruded boxes is a city of toy bricks.
 */
export function massing(block: Block): Block[] {
  // Something particular, not a stand-in for whatever is really there.
  if (block.facade !== undefined) return [block]
  const dice = Math.abs(Math.sin(block.x * 3.7 + block.z * 9.1) * 9713.3) % 1
  const inset = (
    from: Block,
    scale: number,
    base: number,
    height: number,
    facade: Facade,
  ): Block => ({
    ...from,
    base,
    height,
    width: from.width * scale,
    depth: from.depth * scale,
    facade,
  })
  const parts: Block[] = []
  const kind: Facade = block.height > 60 || dice > 0.6 ? FACADE.glass : FACADE.flats
  const foot = Math.min(block.height * 0.5, 9.2 + Math.floor(dice * 3) * 4)
  parts.push(inset(block, 1, 0, foot, FACADE.podium))
  const rest = block.height - foot
  let crown = 0.86
  if (rest > 45 && dice > 0.35) {
    const lower = rest * (0.5 + dice * 0.25)
    parts.push(inset(block, 0.88, foot, lower, kind))
    crown = 0.7
    parts.push(inset(block, crown, foot + lower, rest - lower, kind))
  } else {
    parts.push(inset(block, crown, foot, rest, kind))
  }
  parts.push(inset(block, crown * 0.45, block.height, 3 + dice * 3, FACADE.plant))
  // A parapet, so the roof has an edge and not just an end.
  parts.push(inset(block, crown + 0.015, block.height, 1.1, FACADE.plant))
  return parts
}
