uniform sampler2D uForeMap; // 楼台
varying vec2 vUv;

void main() {
    vec4 fore = texture2D(uForeMap, clamp(vUv, 0.0, 1.0));
    if (fore.a < 0.004) fore = vec4(0.0);
    gl_FragColor = linearToOutputTexel(fore);
}
