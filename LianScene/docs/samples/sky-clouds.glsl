uniform float uTime;
uniform float uCloudSpeed; // 云速 [0, 2] = 1
uniform float uCoverage; // 云量 [0.4, 2.2] = 1.75
varying vec3 vDirection;

const vec3 sundir = vec3(-0.7071, 0.0, -0.7071);

float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}

float noise(vec3 x) {
    vec3 p = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(p);
    float n100 = hash13(p + vec3(1.0, 0.0, 0.0));
    float n010 = hash13(p + vec3(0.0, 1.0, 0.0));
    float n110 = hash13(p + vec3(1.0, 1.0, 0.0));
    float n001 = hash13(p + vec3(0.0, 0.0, 1.0));
    float n101 = hash13(p + vec3(1.0, 0.0, 1.0));
    float n011 = hash13(p + vec3(0.0, 1.0, 1.0));
    float n111 = hash13(p + vec3(1.0, 1.0, 1.0));
    float nx00 = mix(n000, n100, f.x);
    float nx10 = mix(n010, n110, f.x);
    float nx01 = mix(n001, n101, f.x);
    float nx11 = mix(n011, n111, f.x);
    return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z) * 2.0 - 1.0;
}

float dither(vec2 px) {
    return fract(sin(dot(px, vec2(12.9898, 78.233))) * 43758.5453);
}

vec3 cloudPos(vec3 p) {
    float speed = uCloudSpeed > 0.0 ? uCloudSpeed : 1.0;
    return p - vec3(0.0, 0.1, 1.0) * uTime * speed;
}

float map5(vec3 p) {
    vec3 q = cloudPos(p);
    float f = 0.0;
    float a = 0.5;
    f += a * noise(q); q *= 2.02; a *= 0.5;
    f += a * noise(q); q *= 2.03; a *= 0.5;
    f += a * noise(q); q *= 2.01; a *= 0.5;
    f += a * noise(q); q *= 2.02; a *= 0.5;
    f += a * noise(q);
    float cover = uCoverage > 0.0 ? uCoverage : 1.75;
    return clamp(1.5 - p.y - 2.0 + cover * f, 0.0, 1.0);
}

float map4(vec3 p) {
    vec3 q = cloudPos(p);
    float f = 0.0;
    float a = 0.5;
    f += a * noise(q); q *= 2.02; a *= 0.5;
    f += a * noise(q); q *= 2.03; a *= 0.5;
    f += a * noise(q); q *= 2.01; a *= 0.5;
    f += a * noise(q);
    float cover = uCoverage > 0.0 ? uCoverage : 1.75;
    return clamp(1.5 - p.y - 2.0 + cover * f, 0.0, 1.0);
}

float map3(vec3 p) {
    vec3 q = cloudPos(p);
    float f = 0.0;
    float a = 0.5;
    f += a * noise(q); q *= 2.02; a *= 0.5;
    f += a * noise(q); q *= 2.03; a *= 0.5;
    f += a * noise(q);
    float cover = uCoverage > 0.0 ? uCoverage : 1.75;
    return clamp(1.5 - p.y - 2.0 + cover * f, 0.0, 1.0);
}

float map2(vec3 p) {
    vec3 q = cloudPos(p);
    float f = 0.0;
    float a = 0.5;
    f += a * noise(q); q *= 2.02; a *= 0.5;
    f += a * noise(q);
    float cover = uCoverage > 0.0 ? uCoverage : 1.75;
    return clamp(1.5 - p.y - 2.0 + cover * f, 0.0, 1.0);
}

float densityAt(vec3 pos, int lod) {
    if (lod >= 5) return map5(pos);
    if (lod == 4) return map4(pos);
    if (lod == 3) return map3(pos);
    return map2(pos);
}

vec4 raymarch(vec3 ro, vec3 rd, vec3 bgcol) {
    vec4 sum = vec4(0.0);
    float t = 0.05 * dither(gl_FragCoord.xy);
    for (int i = 0; i < 96; i++) {
        vec3 pos = ro + t * rd;
        if (pos.y < -3.0 || pos.y > 2.0 || sum.a > 0.99) break;
        int lod = i < 28 ? 5 : i < 56 ? 4 : i < 76 ? 3 : 2;
        float den = densityAt(pos, lod);
        if (den > 0.01) {
            float dif = clamp((den - densityAt(pos + 0.3 * sundir, lod)) / 0.6, 0.0, 1.0);
            vec3 lin = vec3(1.0, 0.6, 0.3) * dif + vec3(0.91, 0.98, 1.05);
            vec4 col = vec4(mix(vec3(1.0, 0.95, 0.8), vec3(0.25, 0.3, 0.35), den), den);
            col.xyz *= lin;
            col.xyz = mix(col.xyz, bgcol, 1.0 - exp(-0.003 * t * t));
            col.w *= 0.4;
            col.rgb *= col.a;
            sum += col * (1.0 - sum.a);
        }
        t += max(0.06, 0.05 * t);
    }
    return clamp(sum, 0.0, 1.0);
}

void main() {
    vec3 rd = normalize(vDirection);
    vec3 ro = vec3(0.0, -2.2, 0.0);
    float sun = clamp(dot(sundir, rd), 0.0, 1.0);
    vec3 col = vec3(0.6, 0.71, 0.75) - rd.y * 0.2 * vec3(1.0, 0.5, 1.0) + 0.075;
    col += 0.2 * vec3(1.0, 0.6, 0.1) * pow(sun, 8.0);
    vec4 res = raymarch(ro, rd, col);
    col = col * (1.0 - res.w) + res.xyz;
    col += vec3(0.2, 0.08, 0.04) * pow(sun, 3.0);
    gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
}
