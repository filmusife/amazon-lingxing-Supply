@echo off
chcp 65001 >nul
cd /d "%~dp0"

if not exist "web\dist\index.html" (
  echo 首次启动，正在安装前端依赖并编译页面...
  pushd web
  call npm install
  call npm run build
  popd
)

echo 正在启动亚马逊供应链与库存管理工作台...
start "" http://localhost:3880
node server.js
pause
