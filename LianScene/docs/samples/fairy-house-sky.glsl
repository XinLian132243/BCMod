uniform sampler2D uSkyMap; // 夜空
uniform sampler2D uMidMap; // 远山、云海
uniform sampler2D uLanternMap; // 孔明灯
uniform float uClock;
uniform float uLanternDensity; // 总密度 [0.0, 1.0] = 0.35
uniform float uDepthSpread; // 近大远小 [0.5, 3.0] = 1.7
uniform float uWorldSpeed; // 飞行速度 [0.0, 0.3] = 0.055
uniform float uWindAngle; // 漂移倾角 [0.0, 1.5] = 0.55
uniform float uSwayAmp; // 随风晃动 [0.0, 0.15] = 0.045
uniform float uCoreBrightness; // 灯体亮度 [0.5, 2.5] = 1.15
uniform float uHaloIntensity; // 光晕强度 [0.0, 2.0] = 0.75
uniform float uHaloRadius; // 光晕半径 [0.5, 2.5] = 1.3
uniform float uSpawnHeight; // 起飞淡入高度 [0.0, 0.6] = 0.35
uniform float uAspect; // 画面宽高比 [0.5, 3.0] = 1.778
uniform float uSkyDistance; // 夜空和远山距离 [80, 240] = 180
uniform float uLanternNear; // 近灯距离 [6, 40] = 14
uniform float uLanternFar; // 远灯距离 [20, 120] = 58
uniform vec2 uResolution;
uniform float uZoom;
uniform vec2 uCenter;
uniform vec3 uFocus;
varying vec2 vUv;

float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}

float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
}

mat2 rot2d(float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c);
}

vec2 screenToImage(vec2 screen) {
    float ratio = uAspect > 0.0 ? uAspect : 1.778;
    if (ratio >= 1.0) return vec2((screen.x - (1.0 - ratio) * 0.5) / ratio, screen.y);
    float h = 1.0 / ratio;
    return vec2(screen.x, (screen.y - (1.0 - h) * 0.5) / h);
}

vec2 layerUv(float distance) {
    vec2 uv = gl_FragCoord.xy / max(uResolution.xy, vec2(1.0));
    vec2 ndc = uv * 2.0 - 1.0;
    float depth = max(-(viewMatrix * vec4(uFocus, 1.0)).z, 0.05);
    float followX = clamp(depth / max(distance, 1.0), 0.0, 1.0);
    // 竖直接地，放大时远景不和地面错开。水平按远近少跟，留下视差。
    vec2 original = vec2(ndc.x * uZoom + uCenter.x * followX, ndc.y * uZoom + uCenter.y);
    return screenToImage(original * 0.5 + 0.5);
}

vec4 cleanSample(vec4 tex) {
    if (tex.a < 0.004) return vec4(0.0);
    return tex;
}

vec4 sampleLayer(sampler2D map, vec2 uv) {
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) return vec4(0.0);
    return cleanSample(texture2D(map, uv));
}

vec3 evalLanternLayer(vec2 uv, float z, float layerWeight, float seed, float totalDensity, float heightFade, vec3 baseCol) {
    vec3 col = baseCol;
    float layerDensity = clamp(totalDensity * layerWeight, 0.0, 0.95);
    if (layerDensity <= 0.001) return col;

    float aspect = uAspect > 0.0 ? uAspect : 1.778;
    float vWorld = uWorldSpeed > 0.0 ? uWorldSpeed : 0.055;
    float angle  = uWindAngle >= 0.0 ? uWindAngle : 0.55;
    float swayA  = uSwayAmp >= 0.0 ? uSwayAmp : 0.045;
    float haloR  = uHaloRadius > 0.0 ? uHaloRadius : 1.3;

    float invZ = 1.0 / max(z, 0.5);
    float nearness = clamp(invZ, 0.0, 1.0);
    float gridScale = 3.0 * z;
    float baseScreenSpeed = vWorld * invZ;

    float windRad = atan(angle);
    mat2 toWind   = rot2d(windRad);
    mat2 fromWind = rot2d(-windRad);

    vec2 q = toWind * vec2(uv.x * aspect, uv.y) * gridScale;
    float baseColIdx = floor(q.x);

    float haloSizeZ = haloR * mix(0.70, 1.35, nearness);
    float haloAmpZ  = uHaloIntensity * mix(0.28, 1.15, pow(nearness, 1.1));
    float depthFade = mix(0.50, 1.0, nearness);
    vec3 layerHalo = vec3(0.0);

    for (int ox = -1; ox <= 1; ox++) {
        float colId = baseColIdx + float(ox);
        float laneRnd   = hash11(colId + seed * 3.17);
        float laneSpeed = baseScreenSpeed * mix(0.75, 1.25, laneRnd);
        float laneShift = hash11(colId + seed * 7.91) * 12.0;
        float qy = q.y - uClock * laneSpeed * gridScale + laneShift;
        float baseRowIdx = floor(qy);

        for (int oy = -1; oy <= 1; oy++) {
            float rowId = baseRowIdx + float(oy);
            vec2 id = vec2(colId, rowId);
            float rnd1 = hash21(id + seed);
            if (rnd1 > layerDensity) continue;

            float rnd2 = hash21(id + seed + 17.3);
            float rnd3 = hash21(id + seed + 43.1);
            float phase = uClock * (0.8 + rnd2 * 1.1) + rnd2 * 6.28318;
            float sway  = sin(phase) * swayA;
            vec2 cellCenter = id + 0.5 + vec2((rnd2 - 0.5) * 0.80 + sway, (rnd3 - 0.5) * 0.80);
            vec2 diff = vec2(q.x, qy) - cellCenter;
            float distCell = length(diff);
            if (distCell > 1.35) continue;

            vec2 upright = fromWind * diff;
            float tilt = 0.06 + cos(phase) * swayA * 1.1;
            upright = rot2d(tilt) * upright;
            float size = mix(0.28, 0.44, rnd3);
            vec2 local = upright / size;
            float flicker = 0.90 + 0.10 * sin(uClock * (3.2 + rnd1 * 4.5) + rnd2 * 25.0);
            float edgeWindow = smoothstep(1.35, 0.45, distCell);
            vec2 glowPos = (local - vec2(0.0, -0.06)) / haloSizeZ;
            float dGlow = length(glowPos);
            float innerArc = exp(-dGlow * 3.6);
            float outerArc = exp(-dGlow * 1.55) * 0.38;
            vec3 farHaloCol  = vec3(1.0, 0.38, 0.10);
            vec3 nearHaloCol = vec3(1.0, 0.62, 0.22);
            vec3 coreHaloCol = vec3(1.0, 0.92, 0.64);
            vec3 haloColor   = mix(mix(farHaloCol, nearHaloCol, nearness), coreHaloCol, innerArc * nearness);
            layerHalo += haloColor * (innerArc + outerArc) * edgeWindow * haloAmpZ * flicker * heightFade;

            vec2 spriteUv = vec2(local.x * 1.333, local.y) + 0.5;
            if (spriteUv.x >= 0.0 && spriteUv.x <= 1.0 && spriteUv.y >= 0.0 && spriteUv.y <= 1.0) {
                vec4 tex = cleanSample(texture2D(uLanternMap, spriteUv));
                if (tex.a > 0.01) {
                    vec3 bodyTint = mix(vec3(1.0, 0.72, 0.46), vec3(1.0, 0.96, 0.88), nearness);
                    vec3 bodyCol  = tex.rgb * bodyTint * uCoreBrightness * flicker * depthFade;
                    col = mix(col, bodyCol, tex.a * heightFade);
                }
            }
        }
    }

    return col + layerHalo;
}

void main() {
    vec2 uv = layerUv(uSkyDistance > 0.0 ? uSkyDistance : 180.0);
    vec3 col = texture2D(uSkyMap, clamp(uv, 0.0, 1.0)).rgb;
    vec4 mid = sampleLayer(uMidMap, uv);
    col = mix(col, mid.rgb, mid.a);

    float density = clamp(uLanternDensity, 0.0, 1.0);
    float spread  = uDepthSpread > 0.0 ? uDepthSpread : 1.7;
    float spawnY  = uSpawnHeight > 0.0 ? uSpawnHeight : 0.35;
    if (density > 0.001) {
        float nearD = uLanternNear > 0.0 ? uLanternNear : 14.0;
        float farD = uLanternFar > 0.0 ? uLanternFar : 58.0;
        vec2 uv0 = layerUv(mix(nearD, farD, 1.00));
        vec2 uv1 = layerUv(mix(nearD, farD, 0.62));
        vec2 uv2 = layerUv(mix(nearD, farD, 0.28));
        vec2 uv3 = layerUv(nearD);
        float fade0 = smoothstep(spawnY - 0.05, spawnY + 0.14, uv0.y);
        float fade1 = smoothstep(spawnY - 0.05, spawnY + 0.14, uv1.y);
        float fade2 = smoothstep(spawnY - 0.05, spawnY + 0.14, uv2.y);
        float fade3 = smoothstep(spawnY - 0.05, spawnY + 0.14, uv3.y);
        if (fade0 > 0.001) col = evalLanternLayer(uv0, 1.0 + 3.0 * spread, 1.00, 1.1,  density, fade0, col);
        if (fade1 > 0.001) col = evalLanternLayer(uv1, 1.0 + 1.7 * spread, 0.72, 13.7, density, fade1, col);
        if (fade2 > 0.001) col = evalLanternLayer(uv2, 1.0 + 0.7 * spread, 0.48, 29.4, density, fade2, col);
        if (fade3 > 0.001) col = evalLanternLayer(uv3, 1.0,                0.28, 57.9, density, fade3, col);
    }

    gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
}
