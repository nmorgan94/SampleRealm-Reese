// First the ground, with every voice's glow and the sub on it, then a ribbon for each voice, which holds its fibres. Light
// adds up only within one of these, so there are as few as can be
import type { Mesh } from '@samplerealm/modules/editor/ShaderCanvas.tsx';
import { MAX_VOICES } from '../backend.ts';
import { EDITOR_WIDTH } from '../layout.ts';

export const ROPE_HEIGHT = 400;

const MAX_STRANDS = 2 * MAX_VOICES;
const COLUMNS = 256;
const VERTICES_PER_LAYER = COLUMNS * 6;

const COMMON = `#version 300 es
precision highp float;
precision highp int;
#define TAU 6.2831853
// In points, as every length here is, whatever the canvas's resolution
const vec2 SIZE = vec2(${EDITOR_WIDTH}, ${ROPE_HEIGHT});
uniform vec2 resolution;
uniform float level, voices, sharpness, winding, drive, sub;

// The rope comes from the dark on the left, passes close and goes off again. x is from -0.5 to 0.5
float middleAt(float x) { return 204.0 + sin(x * 2.4 + 0.4) * 16.0; }
float radiusAt(float x) { return (8.0 + 88.0 * sqrt(level)) * (1.0 - 1.5 * x * x); }

int strandCount() { return 2 * int(voices + 0.5); }
// Fewer in each strand as there are more strands
int fibreCount() { return voices < 2.5 ? 9 : voices < 4.5 ? 6 : 4; }
float thicknessOf(float near) { return mix(2.6, 0.72, near) * mix(4.2, 0.72, sharpness); }

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
`;

const VERTEX = `${COMMON}
uniform float offsets[${MAX_STRANDS}], hazes[${MAX_STRANDS}];
uniform vec2 waves;
uniform float ringing;

// -1 for the ground
flat out int strand;
// A strand's: for each fibre how far above the middle, how steep, and how near. The ground's: how far above and how near
// each strand is, in two lots of four
out vec4 places[9];
out vec3 subPlace;

// Round the rope, from its axis: up, and towards you. A square's path is squared off and a saw's leans. The filter rounds
// it, drive flattens its tops, and resonance rings after each corner, as it does in the sound
vec2 pathAt(float phase, float wave) {
  float p = fract(phase);
  float ringsPerCycle = mix(3.0, 10.0, sharpness);
  float ring;
  vec2 v = vec2(sin(p * TAU), cos(p * TAU));

  if (wave < 0.5) {
    float g = 0.15 + 4.6 * sharpness * sharpness;
    v = tanh(v * g) / tanh(g);
    float since = fract(p * 2.0) * 0.5;
    ring = (p < 0.5 ? 1.0 : -1.0) * exp(-since * 8.0) * sin(since * TAU * ringsPerCycle);
  } else if (wave < 1.5) {
    ring = -exp(-p * 6.5) * sin(p * TAU * ringsPerCycle);
    float rise = mix(0.5, 0.9, sharpness);
    float leant = (p < rise ? p / rise * 0.5 : 0.5 + (p - rise) / (1.0 - rise) * 0.5) - 0.25;
    v = vec2(sin(leant * TAU), cos(leant * TAU));
  } else {
    v.x = mix(v.x, asin(v.x * 0.998) / 1.5708 * 1.1, sharpness);
    float since = fract((p - 0.25) * 2.0) * 0.5;
    ring = (p > 0.25 && p < 0.75 ? 0.45 : -0.45) * exp(-since * 8.0) * sin(since * TAU * ringsPerCycle);
  }

  float g = 0.01 + drive * 3.0;
  v.x = tanh(v.x * g) / tanh(g) + ring * ringing;
  return v;
}

// Its height, its steepness as the length of line in a pixel across, and how near it is, from 0 to 1
vec3 placeOf(float phase, float wave, float turnsPerPixel, float radius) {
  vec2 at = pathAt(phase, wave);
  float slope = (pathAt(phase + turnsPerPixel, wave).x - at.x) * radius;
  return vec3(at.x * radius, sqrt(1.0 + slope * slope), 0.5 + 0.5 * at.y);
}

void main() {
  int layer = gl_VertexID / ${VERTICES_PER_LAYER};
  int corner = gl_VertexID % 6;
  strand = layer - 1;
  subPlace = vec3(0.0);
  for (int i = 0; i < 9; i++) places[i] = vec4(0.0);

  if (strand >= strandCount()) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }

  float across = float((gl_VertexID / 6) % ${COLUMNS} + (corner == 1 || corner == 2 || corner == 4 ? 1 : 0)) / float(${COLUMNS});
  bool isTop = corner == 2 || corner > 3;
  float x = across - 0.5;
  float radius = radiusAt(x);
  float turn = winding * (x + 0.167 * sin(x * 3.0));
  float turnsPerPixel = winding * (1.0 + 0.5 * cos(x * 3.0)) / SIZE.x;
  float y;

  if (strand < 0) {
    for (int i = 0; i < strandCount(); i++) {
      // The mean along a little of its strand, as a glow that turned sharply would have an edge
      vec2 at = vec2(0.0);
      for (int step = -3; step <= 3; step++) at += pathAt(turn + offsets[i] + 0.022 * float(step), i % 2 == 0 ? waves.x : waves.y) / 7.0;
      places[i / 4][i % 4] = at.x * radius;
      places[4 + i / 4][i % 4] = 0.5 + 0.5 * at.y;
    }
    // One turn to the others' two, as it plays an octave lower
    float subTurn = (turn * 0.5 + 0.12) * TAU;
    float slope = cos(subTurn) * radius * 0.9 * TAU * 0.5 * turnsPerPixel;
    subPlace = vec3(sin(subTurn) * radius * 0.9, sqrt(1.0 + slope * slope), 0.5 + 0.5 * cos(subTurn));
    y = isTop ? 0.0 : SIZE.y;
  } else {
    float fray = 1.0 + drive * 2.5;
    float top = -1e4, bottom = 1e4;

    for (int i = 0; i < fibreCount(); i++) {
      float fibre = float(i) / float(fibreCount() - 1) - 0.5;
      // A's and B's alike, so that in step they lie together
      float h = hash(vec2(float(strand / 2) * 3.1, float(i)));
      float phase = turn + offsets[strand] + fibre * mix(0.075 * fray, 1.0, hazes[strand]) + (h - 0.5) * 0.01;
      float roughness = (h - 0.5) * 0.1 * fray + drive * 0.1 * (noise(vec2(across * SIZE.x * 0.05 + h * 90.0, h * 40.0)) - 0.5);
      vec3 place = placeOf(phase, strand % 2 == 0 ? waves.x : waves.y, turnsPerPixel, radius * (1.0 + roughness));
      places[i] = vec4(place, 0.0);
      float reach = (3.0 * thicknessOf(place.z) + 1.0) * place.y;
      top = max(top, place.x + reach);
      bottom = min(bottom, place.x - reach);
    }
    y = middleAt(x) - (isTop ? top : bottom);
  }

  // Each in front of those before, or the depth test would drop it
  gl_Position = vec4(x * 2.0, 1.0 - y / SIZE.y * 2.0, 0.9 - 0.05 * float(layer), 1.0);
}`;

export const ROPE_FRAGMENT = `${COMMON}
flat in int strand;
in vec4 places[9];
in vec3 subPlace;
out vec4 colour;

const vec3 A = vec3(0.0, 0.72, 1.0);
const vec3 B = vec3(1.0, 0.1, 0.55);
const vec3 SUB = vec3(0.36, 0.30, 0.78);
// As --color-background
const vec3 GROUND = vec3(5.0, 5.0, 8.0) / 255.0;

vec3 tintOf(int i) { return i % 2 == 0 ? A : B; }

vec3 shown(vec3 light) { return pow(1.0 - exp(-light * 1.7), vec3(0.4545)); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y) / resolution * SIZE;
  float x = p.x / SIZE.x - 0.5;
  float above = middleAt(x) - p.y;
  float radius = radiusAt(x);
  float share = 1.9 / sqrt(voices * float(fibreCount()));
  // Dark before it reaches the controls at the sides
  float brightness = (0.05 + level * 1.2) * smoothstep(0.10, 0.29, 0.5 - abs(x)) * (1.0 - smoothstep(radius * 0.8 + 8.0, radius + 80.0, abs(above)));

  if (strand < 0) {
    vec3 light = vec3(0.0);
    if (brightness > 0.0) {
      for (int i = 0; i < strandCount(); i++) {
        float near = places[4 + i / 4][i % 4];
        float away = abs(above - places[i / 4][i % 4]) / 1.2;
        light += tintOf(i) * exp(-away / mix(20.0, 9.0, near)) * (0.3 + near);
      }
      light *= 0.035 * mix(1.2, 0.8, sharpness) * share * float(fibreCount());

      float thickness = (5.0 + 15.0 * sub) * (1.0 - 1.5 * x * x);
      float away = abs(above - subPlace.x) / subPlace.y / thickness;
      float body = sqrt(max(0.0, 1.0 - away * away));
      light = light * mix(1.0, 0.8, body * sub) + SUB * sqrt(sub) * smoothstep(0.0, 0.03, sub) * (body * mix(0.1, 0.3, subPlace.z) + exp(-away / 1.3) * 0.07);
    }

    float murk = noise(p * 0.009) * 0.6 + noise(p * 0.024 + 3.0) * 0.4;
    float off = above / 95.0;
    light = light * brightness + (mix(A, B, x + 0.5) * 0.6 + 0.2) * level * 0.013 * murk * exp(-off * off) * (1.0 - smoothstep(0.3, 0.5, abs(x))) * (1.0 - smoothstep(90.0, 170.0, abs(above)));
    vec3 lit = shown(light);
    float dither = (hash(gl_FragCoord.xy) - 0.5) / 160.0 * min(1.0, max(lit.r, lit.b) * 12.0);
    colour = vec4(GROUND + lit + dither, 1.0);
    return;
  }

  float light = 0.0;
  for (int i = 0; i < fibreCount(); i++) {
    vec3 place = places[i].xyz;
    float thickness = thicknessOf(place.z);
    float away = (above - place.x) / place.y / thickness;
    light += exp(-away * away) * mix(0.05, 1.0, place.z * place.z * place.z);
  }

  vec3 lit = shown(tintOf(strand) * light * 1.5 * mix(0.1, 1.35, sharpness * sharpness) * share * brightness);
  float brightest = max(lit.r, max(lit.g, lit.b));
  // Between adding, which would burn out where strands cross, and covering, which would hide the one behind
  colour = vec4(lit, 0.6 * brightest / (brightest + 0.25));
}`;

export const ROPE_MESH: Mesh = { vertex: VERTEX, vertexCount: (1 + MAX_STRANDS) * VERTICES_PER_LAYER };
