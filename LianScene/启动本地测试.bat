@echo off
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
    echo 找不到 npm。先安装 Node.js，并确认 npm 在 PATH 里。
    pause
    exit /b 1
)

if not exist node_modules (
    echo 正在安装依赖...
    call npm install
    if errorlevel 1 (
        echo 依赖安装失败。
        pause
        exit /b 1
    )
)

if not exist dist\assets\main.js (
    echo 还没有编译结果，正在编译...
    call npm run build
    if errorlevel 1 (
        echo 编译失败。
        pause
        exit /b 1
    )
)

echo.
echo 安装脚本：http://127.0.0.1:8090/loader.dev.user.js
echo 场景模块：http://127.0.0.1:8090/assets/main.js
echo 关闭这个窗口就会停掉本地服务。
echo.

call npm run serve
if errorlevel 1 pause
