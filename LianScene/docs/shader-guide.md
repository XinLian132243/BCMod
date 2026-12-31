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
uniform float uClock;
uniform vec3 uDate;
uniform vec2 uResolution;
uniform float uZoom;
uniform vec2 uCenter;
uniform vec3 uFocus;
varying vec2 vUv;
varying vec3 vDirection;
```

`uTime` 是从这次打开场景起的秒，每人各自从 0 开始。`uClock` 是本地系统时间，单位也是秒，从当天零点起算，大家用同一只钟。它的样子像 `58680.48`：下午四点十八分再过不到半秒。小数是这一秒里的时刻，每帧大约增加 `0.016`。做每秒闪一次可以写 `sin(uClock * 6.2831)`。`uDate` 是本地年月日，三位分开，今天是 `vec3(2026.0, 12.0, 18.0)`。判断某一天写 `uDate == vec3(2026.0, 12.0, 18.0)`。日期和秒不能加进同一个数，否则小数会被丢掉。`uResolution` 是画面宽高，单位像素。`vUv` 是天空球网格坐标。`vDirection` 是从相机指向天空上该点的方向，使用前先 `normalize`。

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
uniform float uClock;
uniform vec3 uDate;
uniform vec2 uResolution;
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPosition;
```

`uMap` 是这个对象自己的贴图。没有贴图时是一张 1×1 白图。`vUv` 是贴图坐标。`vNormal` 是世界空间法线。`vWorldPosition` 是世界坐标。取样写 `texture2D(uMap, vUv)`。`uTime`、`uClock` 和 `uDate` 与环境着色器相同，自己声明才会写入。

## 房间背景

固定视角的房间背景选「自定义 Shader」时，编辑框里先放上当前使用的默认片段着色器。点「恢复默认」会把改过的代码换回这一份。

背景是一张大图。引擎按取景、跟随和远近，把这张图的四个顶点位置和 uv 算好。片段着色器不要再算视角，直接用 `vUv` 取样。画面外的部分不画顶点，不会出现在片元里。

```glsl
uniform sampler2D uMap;
varying vec2 vUv;
```

`uMap` 是这张背景图。`vUv` 已经落在图上。要做动画，自己声明 `uniform float uTime;`、`uniform float uClock;` 或 `uniform vec3 uDate;`。参照数见上面环境着色器。

背景模式用同一份片段着色器。角色仍是原版横排，引擎按原作背景的铺法把这张图放进左侧画面。`vUv` 仍是这张图自己的坐标。叠在背景上的图片也用自己的 `uMap` 和 `vUv`。

## 后处理

后处理染的是已经画好的整幅左侧画面，不是场景里的某一块模型。三种模式都能加。播放时连角色和名字一起染。背景模式编辑时染的是整张背景和叠上去的图片、文字，角色还没画上。多个后处理按列表从上往下依次叠。着色器留空就不跑。

引擎每帧传入：

```glsl
uniform sampler2D uScene;
uniform float uTime;
uniform float uClock;
uniform vec3 uDate;
uniform vec2 uResolution;
varying vec2 vUv;
```

`uScene` 是当前画面。取样得到的是线性颜色。`vUv` 的 (0, 0) 在左下，(1, 1) 在右上。`uTime`、`uClock` 和 `uDate` 要自己声明才会写入。秒和日期的参照数见上面环境着色器。`uResolution` 是这次处理的宽高，单位像素。

最后一行仍写成 `gl_FragColor = linearToOutputTexel(color);`。漏掉时画面会发灰。示例用两个参数把画面染成粉色：

```glsl
uniform sampler2D uScene;
uniform vec3 uTint; // 染色 = #ffb8d1
uniform float uAmount; // 浓度 [0, 1] = 0.65
varying vec2 vUv;
void main() {
    vec4 color = texture2D(uScene, vUv);
    color.rgb *= mix(vec3(1.0), uTint, clamp(uAmount, 0.0, 1.0));
    gl_FragColor = linearToOutputTexel(color);
}
```

新建后处理时编辑框里就是这一份。染色和浓度的初始值写在注释的 `=` 后面，面板一打开就是粉色和 0.65。点「填入示例」会换回这一份。

### 作用范围

每个后处理节点有「作用范围」一项：

- **全部**：角色画完之后染整幅画面。要把画面搬给显卡再搬回来，每帧四次整幅拷贝。
- **仅背景**：角色画上去之前就染完，角色不受影响。全程在显卡里，上面那四次拷贝一次都不要，比「全部」省不少。

只想处理环境、不想把角色也染上色时选「仅背景」。一条链里两档可以并存：先用「仅背景」处理环境，再用「全部」整体压一层。同一档内部仍按列表从上往下。

## 参数

不用在面板里添加参数。点「应用」之后，引擎按代码从上往下扫描 `uniform`，内置的不列出，其余的出现在源码上面。每一行从左到右是别名、变量名和调整控件。

同一行 `//` 后面的文字是别名。没有别名时，别名一栏空着。块注释 `/* */` 也行。别名不进存档，改注释再应用就会换。

数值还可以在别名后面加范围，写成 `[最小, 最大]`。两个数能读出来、而且不相等，输入框旁边就多一条滑动条，滑动范围就是这两个数。空格和中文逗号都可以。没写范围，或写得认不出来，就还是只有输入框。输入框仍能打出范围外的数，滑动条只在这段里拖。

注释最后还能用 `= 值` 写初始值。没有人改过这个参数时，面板和画面都按这个值走，而不是落到 0 或白色。写在范围后面，范围可以不写。

```glsl
uniform float uAmount; // 浓度 [0, 1] = 0.65
uniform float uGain; // 增益 = 2.5
uniform int uSteps; // 步数 [1, 8] = 3
uniform vec2 uOffset; // 偏移 [-1, 1] = 0.2, -0.4
uniform vec3 uTint; // 染色 = #ffb8d1
uniform vec4 uFade; // 淡出 = #11223380
uniform sampler2D uNight; // 夜景
```

数值的初始值按分量写，用逗号或空格隔开；只写一个时两个分量都用它。`int` 会取整。颜色收 `#rgb`、`#rrggbb` 和 `#rrggbbaa` 三种写法，`vec3` 丢掉透明度。`sampler2D` 没有初始值。读不出来的初始值当没写，那一段仍留在别名里。

初始值不进存档。参数的取值和初始值一样时不写进房间数据，所以改注释里的初始值，没改过的参数会跟着变。贴图不受影响。

`float`、`int`、`vec2` 是数值。`vec2` 的两个分量共用这一段范围。`vec3` 是颜色。`vec4` 是颜色加透明度。`sampler2D` 是贴图。一行只能声明一个，末尾要有分号。`mat3`、`bool`、数组扫不到。

内置名字不会变成参数。环境着色器跳过 `uTime`、`uClock`、`uDate`、`uResolution`、`uZoom`、`uCenter`、`uFocus`。对象着色器再跳过 `uMap`。房间背景和背景图还会跳过取景用的 `uLocked`、`uDistance`、`uRefMatrix`、`uInvMatrix`、`uFit`。后处理跳过 `uScene`、`uTime`、`uClock`、`uDate`、`uResolution`。`uScene` 是整幅画面，`uMap` 仍是这张图自己的贴图。

颜色按你选的颜色进着色器，引擎先转成线性再相乘。没改过、注释里也没写初始值的数值是 0，颜色是白。

贴图的包裹方式在选图时定好，一张图到处同一种：重复、夹边或镜像。没定过的图按重复用。换包裹方式会改到所有用这张图的地方。

一段着色器最多 24 个参数，其中贴图最多 8 张。声明了却还没选图，或者图加载失败时，采样器接到一张空白图，不会去用角色立绘。代码里删掉的 uniform，下次应用时它的取值也丢掉。

## 编译失败

环境着色器编译失败时，天空回到颜色或全景图，编辑器里会写出第一行错误。对象着色器和后处理编译失败时，编辑器同样写出是哪一个、第一行错误是什么。
