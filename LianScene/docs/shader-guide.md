# 着色器编写指南

只写片段着色器，用 GLSL 1。原文直接编译，没有 Shadertoy 外壳：没有 `iTime`、`iResolution`、`iChannel`、`mainImage`。顶点着色器由引擎固定，不能改。一段代码最长 12000 字。

颜色写入 `gl_FragColor`。引擎会把线性颜色转到画面，所以 `main` 的最后一行写成：

```glsl
gl_FragColor = linearToOutputTexel(gl_FragColor);
```

`linearToOutputTexel` 由引擎注入，不要自己声明。漏掉这一行时画面会发灰。

下面这些名字引擎已经提供，再声明一次会编译失败：`cameraPosition`、`viewMatrix`、`modelMatrix`、`modelViewMatrix`、`projectionMatrix`、`normalMatrix`。

## 环境着色器

勾选后用这段代码画天空球内侧。留空就回到天空颜色或全景图。

引擎每帧传入：

```glsl
uniform float uTime;
uniform vec2 uResolution;
uniform float uZoom;
uniform vec2 uCenter;
uniform vec3 uFocus;
varying vec2 vUv;
varying vec3 vDirection;
```

`uTime` 是秒。`uResolution` 是画面宽高，单位像素。`vUv` 是天空球网格坐标。`vDirection` 是从相机指向天空上该点的方向，使用前先 `normalize`。

`uZoom` 是取景放大，1 是整幅画面。`uCenter` 是这次取景在配置画面里的偏移。`uFocus` 是固定机位看向的房间焦点，不是走路的人。人走路只改变 `uCenter`，不改变相机到 `uFocus` 的距离。自由视角没有这层取景时，`uZoom` 为 1，`uCenter` 为 0。

用屏幕坐标取样时：

```glsl
vec2 uv = gl_FragCoord.xy / uResolution.xy;
```

`gl_FragCoord.y` 向上。贴图的 `flipY` 为真时，`v = 1` 是图的上方，所以上面这个 `uv` 的上方对上图的上方。

不同远近的层不要共用这一个 `uv`。先算出机位到焦点的深度，再除以该层离相机的距离，得到它该跟着取景走多少。距离用米，比 1 近的层会按 1 算，也就是和地面一样整段跟着。

```glsl
float depth = max(-(viewMatrix * vec4(uFocus, 1.0)).z, 0.05);
float follow = clamp(depth / layerDistance, 0.0, 1.0);
vec2 ndc = uv * 2.0 - 1.0;
vec2 original = ndc * uZoom + uCenter * follow;
vec2 layerUv = original * 0.5 + 0.5;
```

`viewMatrix` 不要自己声明。近处的雨 `layerDistance` 小，`follow` 大，挪得更多。远处的夜景距离大，只挪一小段。

## 对象着色器

材质选「自定义 Shader」后，用这段代码代替图片和 PBR。还没写代码时，对象仍按图片材质显示。带骨骼的模型换上着色器后不再跟着骨骼动。

```glsl
uniform float uTime;
uniform vec2 uResolution;
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPosition;
```

`uMap` 是这个对象自己的贴图。没有贴图时是一张 1×1 白图。`vUv` 是贴图坐标。`vNormal` 是世界空间法线。`vWorldPosition` 是世界坐标。取样写 `texture2D(uMap, vUv)`。

## 房间背景

固定视角的房间背景选「自定义 Shader」时，编辑框里先放上当前使用的默认片段着色器。点「恢复默认」会把改过的代码换回这一份。

背景是一张大图。引擎按取景、跟随和远近，把这张图的四个顶点位置和 uv 算好。片段着色器不要再算视角，直接用 `vUv` 取样。画面外的部分不画顶点，不会出现在片元里。

```glsl
uniform sampler2D uMap;
varying vec2 vUv;
```

`uMap` 是这张背景图。`vUv` 已经落在图上。要做动画，自己声明 `uniform float uTime;`，引擎会写入秒数。

背景模式用同一份片段着色器。角色仍是原版横排，引擎按原作背景的铺法把这张图放进左侧画面。`vUv` 仍是这张图自己的坐标。叠在背景上的图片也用自己的 `uMap` 和 `vUv`。

## 额外贴图

要多张图时，在片段着色器里自己声明，名字和面板上的引用一致：

```glsl
uniform sampler2D uNight;
```

面板里添加同名引用，再选一张图。着色器只写名字。包裹方式在选图时定好，一张图到处同一种：重复、夹边或镜像。没定过的图按重复用。换包裹方式会改到所有用这张图的地方。

名字要像着色器变量，以字母或下划线开头，后面只放字母、数字和下划线。环境着色器不能用 `uTime`、`uResolution`、`uZoom`、`uCenter`、`uFocus` 当贴图名。对象着色器和房间背景不能用 `uMap`、`uTime`、`uResolution` 当贴图名。`uMap` 仍是这张图自己的贴图。

最多 8 张。声明了却还没选图，或者图加载失败时，采样器接到一张空白图，不会去用角色立绘。

## 编译失败

环境着色器编译失败时，天空回到颜色或全景图，编辑器里会写出第一行错误。对象着色器编译失败时，编辑器同样写出是哪一个对象、第一行错误是什么。
