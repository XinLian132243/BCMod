# Shader writing guide

Write a fragment shader only, in GLSL 1. The source is compiled as written. There is no Shadertoy shell: no `iTime`, `iResolution`, `iChannel`, or `mainImage`. The vertex shader is fixed by the engine and cannot be changed. One shader can be at most 12000 characters.

Write the color to `gl_FragColor`. The engine converts linear color for the screen, so the last line of `main` is:

```glsl
gl_FragColor = linearToOutputTexel(gl_FragColor);
```

`linearToOutputTexel` is injected by the engine. Do not declare it yourself. Leaving it out makes the picture look gray.

These names are already provided. Declaring them again fails to compile: `cameraPosition`, `viewMatrix`, `modelMatrix`, `modelViewMatrix`, `projectionMatrix`, `normalMatrix`.

## Environment shader

When the checkbox is on, this code draws the inside of the sky sphere. Leave it empty to fall back to the sky color or the panorama.

The engine passes these every frame:

```glsl
uniform float uTime;
uniform float uClock;
uniform vec3 uDate;
uniform vec2 uResolution;
uniform float uZoom;
uniform vec2 uCenter;
uniform vec3 uFocus;
varying vec2 vUv;
varying vec3 vDirection;
```

`uTime` is seconds since this scene was opened. Each person starts at 0. `uClock` is the local system time, also in seconds, counted from local midnight, so everyone shares one clock. It looks like `58680.48`: 16:18 plus a fraction of a second. The fraction is the moment inside that second, and each frame adds about `0.016`. One flash per second is `sin(uClock * 6.2831)`. `uDate` is the local year, month, and day as three numbers. Today is `vec3(2026.0, 12.0, 18.0)`. A single day is `uDate == vec3(2026.0, 12.0, 18.0)`. The date and the seconds cannot share one number, or the fraction is lost. `uResolution` is the picture width and height in pixels. `vUv` is the sky-sphere mesh coordinate. `vDirection` points from the camera to that spot on the sky. `normalize` it before use.

`uZoom` is the framing zoom. 1 is the whole picture. `uCenter` is how far this framing is shifted inside the configured picture. `uFocus` is the room point the fixed camera looks at, not the person who is walking. Walking only changes `uCenter`. It does not change the distance from the camera to `uFocus`. In free view, when this framing is absent, `uZoom` is 1 and `uCenter` is 0.

To sample in screen coordinates:

```glsl
vec2 uv = gl_FragCoord.xy / uResolution.xy;
```

`gl_FragCoord.y` points up. When a texture has `flipY` set, `v = 1` is the top of the picture, so the top of this `uv` matches the top of the picture.

Layers at different distances should not share this one `uv`. First find the depth from the camera to the focus, then divide by how far that layer is from the camera. That is how much the layer should follow the framing. Distance is in meters. A layer closer than 1 is treated as 1, so it follows the whole way, like the floor.

```glsl
float depth = max(-(viewMatrix * vec4(uFocus, 1.0)).z, 0.05);
float follow = clamp(depth / layerDistance, 0.0, 1.0);
vec2 ndc = uv * 2.0 - 1.0;
vec2 original = ndc * uZoom + uCenter * follow;
vec2 layerUv = original * 0.5 + 0.5;
```

Do not declare `viewMatrix` yourself. Nearby rain has a small `layerDistance`, a large `follow`, and moves more. A distant night view has a large distance and moves only a little.

## Object shader

After the material is set to Custom shader, this code replaces the image and PBR. Before any code is written, the object still shows as an image material. A skinned model stops following its bones once a shader replaces it.

```glsl
uniform float uTime;
uniform float uClock;
uniform vec3 uDate;
uniform vec2 uResolution;
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPosition;
```

`uMap` is this object's own texture. With no texture it is a 1×1 white image. `vUv` is the texture coordinate. `vNormal` is the world-space normal. `vWorldPosition` is the world position. Sample with `texture2D(uMap, vUv)`. `uTime`, `uClock`, and `uDate` match the environment shader, and they are written only if you declare them.

## Room backdrop

When a fixed-view room backdrop is set to Custom shader, the editor starts with the default fragment shader currently in use. Restore default puts the edited code back to that copy.

The backdrop is one large picture. The engine places its four vertices and their uvs from the framing, the follow, and the distance. The fragment shader should not compute the view again. Sample `vUv` directly. Parts outside the picture have no vertices, so they never reach a fragment.

```glsl
uniform sampler2D uMap;
varying vec2 vUv;
```

`uMap` is this backdrop. `vUv` already lies on the picture. For animation, declare `uniform float uTime;`, `uniform float uClock;`, or `uniform vec3 uDate;` yourself. The reference numbers are in the environment shader above.

Backdrop mode uses the same fragment shader. Characters stay in the classic lineup, and the engine places this picture on the left the way the original background is placed. `vUv` is still this picture's own coordinate. Images sitting on the backdrop also use their own `uMap` and `vUv`.

## Post process

A post process tints the whole left picture after it has been drawn. It is not one model in the scene. All three modes can add one. While playing it includes characters and names. In backdrop-mode edit it tints the whole backdrop plus the images and text on it, before characters are drawn. Several post processes stack from the top of the list downward. An empty shader is skipped.

The engine passes these every frame:

```glsl
uniform sampler2D uScene;
uniform float uTime;
uniform float uClock;
uniform vec3 uDate;
uniform vec2 uResolution;
varying vec2 vUv;
```

`uScene` is the current picture. Sampling it returns a linear color. `vUv` is (0, 0) at the bottom left and (1, 1) at the top right. `uTime`, `uClock`, and `uDate` are written only if you declare them. The second and date reference numbers are in the environment shader above. `uResolution` is the width and height of this pass, in pixels.

The last line is still `gl_FragColor = linearToOutputTexel(color);`. Leaving it out makes the picture look gray. The example tints the picture pink with two parameters:

```glsl
uniform sampler2D uScene;
uniform vec3 uTint; // Tint = #ffb8d1
uniform float uAmount; // Amount [0, 1] = 0.65
varying vec2 vUv;
void main() {
    vec4 color = texture2D(uScene, vUv);
    color.rgb *= mix(vec3(1.0), uTint, clamp(uAmount, 0.0, 1.0));
    gl_FragColor = linearToOutputTexel(color);
}
```

A new post process starts with this shader. Tint and Amount carry their starting values after `=` in the comment, so the panel opens at pink and 0.65. Insert example puts this copy back.

### Applies to

Every post process node has an Applies to setting:

- **Everything**: grades the whole picture after characters are drawn. The picture travels to the GPU and back, four full-size copies per frame.
- **Background only**: grades before characters are drawn, so characters are untouched. It stays on the GPU and needs none of those four copies, so it costs noticeably less.

Pick Background only when you want to treat the environment and leave characters alone. Both kinds can live in one chain: treat the environment with Background only, then press a layer over everything. Within one kind, the list still runs top to bottom.

## Parameters

Parameters are not added in the panel. After Apply, the engine scans `uniform` from the top of the code. Built-in names are hidden. The rest appear above the source. Each row shows the alias, the variable name, and the control, from left to right.

Text after `//` on the same line is the alias. With no alias, that column stays empty. A block comment `/* */` works too. Aliases are not saved. Change the comment and apply again to replace one.

A number can also add a range after the alias, written as `[min, max]`. When both numbers can be read and they differ, a slider appears beside the input, and its range is those two numbers. Spaces and a Chinese comma are both accepted. With no range, or a range that cannot be read, only the input remains. The input can still type a number outside the range. The slider stays inside it.

The comment can end with `= value` to set a starting value. While nobody has changed that parameter, the panel and the picture both use this value instead of falling back to 0 or white. It goes after the range, and the range is optional.

```glsl
uniform float uAmount; // Amount [0, 1] = 0.65
uniform float uGain; // Gain = 2.5
uniform int uSteps; // Steps [1, 8] = 3
uniform vec2 uOffset; // Offset [-1, 1] = 0.2, -0.4
uniform vec3 uTint; // Tint = #ffb8d1
uniform vec4 uFade; // Fade = #11223380
uniform sampler2D uNight; // Night
```

Numbers list one value per component, separated by a comma or a space; a single value covers both components. `int` rounds. A color accepts `#rgb`, `#rrggbb`, and `#rrggbbaa`, and `vec3` drops the opacity. `sampler2D` has no starting value. A starting value that cannot be read counts as absent, and that text stays in the alias.

Starting values are not saved. A parameter equal to its starting value is not written into the room data, so changing a starting value in the comment also changes every parameter nobody touched. Textures are unaffected.

`float`, `int`, and `vec2` are numbers. Both parts of a `vec2` share that range. `vec3` is a color. `vec4` is a color plus opacity. `sampler2D` is a texture. One declaration per line, with a semicolon at the end. `mat3`, `bool`, and arrays are not scanned.

Built-in names do not become parameters. The environment shader skips `uTime`, `uClock`, `uDate`, `uResolution`, `uZoom`, `uCenter`, and `uFocus`. An object shader also skips `uMap`. A room backdrop and a backdrop picture also skip the framing uniforms `uLocked`, `uDistance`, `uRefMatrix`, `uInvMatrix`, and `uFit`. A post process skips `uScene`, `uTime`, `uClock`, `uDate`, and `uResolution`. `uScene` is the whole picture. `uMap` is still that picture's own texture.

A color enters the shader as the color you picked. The engine converts it to linear before multiplying. A number nobody touched, with no starting value in the comment, is 0, and such a color is white.

A texture's wrap is chosen when you pick the picture. One picture uses the same wrap everywhere: repeat, clamp, or mirror. A picture with no choice uses repeat. Changing the wrap changes every place that uses that picture.

One shader has at most 24 parameters, and at most 8 of them are textures. A sampler that is declared but has no picture yet, or whose picture failed to load, receives a blank image. It does not sample a character portrait. A uniform deleted from the code also loses its value the next time you apply.

## Compile failure

When the environment shader fails to compile, the sky returns to the color or the panorama, and the editor shows the first line of the error. When an object shader or a post process fails, the editor also shows which one it is and the first line of the error.
