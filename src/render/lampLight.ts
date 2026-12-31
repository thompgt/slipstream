/**
 * The light of the lamps, worked out where it lands.
 *
 * Marina Bay's lamps hang at a fixed spacing along the lap, so nothing has to be
 * looked up to know where they are: given how far round the lap a point is and how
 * far across the road, the lamps near it are arithmetic. That buys what no
 * affordable number of real lights could: a pool under every lamp, streaks in the
 * asphalt running towards the camera, and lamps sliding over the bodywork.
 *
 * Everything here is in the road's own axes: x metres right of the centreline, y
 * up, z metres round the lap. On a bend the lamps further round are placed as if
 * the road ran straight on, which is wrong by a little and never noticed.
 */

/** Metres between lamps, as published for the real ones: close enough to light evenly. */
export const LAMP_SPACING = 4
/** Metres between the masts that hold the truss up. */
export const MAST_SPACING = 28
/** Underside of the lamp, m above the road. */
export const LAMP_HEIGHT = 10.36
/** How far in from the face of the wall a lamp hangs, m. */
export const LAMP_REACH = 3.1

export const LAMP_GLSL = /* glsl */ `
  const float LAMP_SPACING = ${LAMP_SPACING.toFixed(1)};
  const float LAMP_HEIGHT = ${LAMP_HEIGHT.toFixed(2)};
  const vec3 LAMP_COLOUR = vec3(1.0, 0.99, 0.975);

  // 1 up to 'from', 0 past 'to'. A smoothstep with its edges swapped is undefined.
  float falling(float from, float to, float x) {
    return 1.0 - smoothstep(from, to, x);
  }

  // Light arriving from the string overhead, as if it were one long tube, and from
  // the weaker one on the far side. Closed form: four metres apart and ten up, no
  // one lamp has a pool of its own. About 1 directly underneath.
  float lampPool(vec3 p, vec3 n, float lampAcross) {
    vec2 near_ = vec2(lampAcross, LAMP_HEIGHT) - p.xy;
    vec2 far_ = vec2(-lampAcross, LAMP_HEIGHT) - p.xy;
    float beat = 1.0 + 0.02 * cos(p.z * 6.2832 / LAMP_SPACING);
    return LAMP_HEIGHT * (
      beat * max(dot(n.xy, near_), 0.0) / dot(near_, near_)
      + 0.55 * max(dot(n.xy, far_), 0.0) / dot(far_, far_));
  }

  // The sheen of a rough surface. The lamps that matter are the ones around the
  // mirror direction, which at a grazing angle are a long way ahead.
  float lampSheen(vec3 p, vec3 n, vec3 toEye, float roughness, float lampAcross) {
    vec3 mirror = reflect(-toEye, n);
    float t = (LAMP_HEIGHT - p.y) / max(mirror.y, 0.04);
    float where = (p.z + mirror.z * min(t, 260.0)) / LAMP_SPACING;
    float nearest = floor(where + 0.5);
    float a2 = pow(roughness, 4.0);
    float total = 0.0;
    for (int i = -1; i <= 1; i++) {
      vec3 toLamp = normalize(vec3(lampAcross, LAMP_HEIGHT, (nearest + float(i)) * LAMP_SPACING) - p);
      vec3 h = normalize(toLamp + toEye);
      float nh = max(dot(n, h), 0.0);
      float d = nh * nh * (a2 - 1.0) + 1.0;
      float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(h, toEye), 0.0), 5.0);
      // Each fades out before the next takes its place, and what they add up to never
      // changes. Otherwise the sheen is in steps.
      float gap = abs(nearest + float(i) - where);
      float share = 2.6 * (gap < 0.5 ? 0.75 - gap * gap : 0.5 * (1.5 - gap) * (1.5 - gap));
      total += share * a2 / (d * d) * fresnel * max(dot(n, toLamp), 0.0);
    }
    return total;
  }

  // The lamps themselves, seen in something polished: a bright bar every spacing.
  float lampMirror(vec3 p, vec3 n, vec3 toEye, float lampAcross) {
    vec3 mirror = reflect(-toEye, n);
    if (mirror.y < 0.06) return 0.0;
    float t = (LAMP_HEIGHT - p.y) / mirror.y;
    vec3 hit = p + mirror * t;
    float along = abs(fract(hit.z / LAMP_SPACING + 0.5) - 0.5) * LAMP_SPACING;
    // Softer the further off the lamp is, or distant ones break into sparkle.
    float soft = 0.35 + t * 0.03;
    float bar = falling(0.42, 0.42 + soft, along)
      * falling(0.4, 0.4 + soft, abs(abs(hit.x) - abs(lampAcross)));
    return bar * (0.05 + 0.95 * pow(1.0 - max(dot(n, toEye), 0.0), 5.0)) * falling(30.0, 90.0, t);
  }
`

/** Cheap repeatable noise, for surfaces that are drawn rather than sampled. */
export const NOISE_GLSL = /* glsl */ `
  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise21(vec2 p) {
    vec2 i = floor(p);
    vec2 f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y);
  }
`
