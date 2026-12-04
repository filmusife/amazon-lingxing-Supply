@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where git >nul 2>&1
if errorlevel 1 (
    echo [错误] 未检测到 Git，请先安装 Git for Windows 后重试。
    pause
    exit /b 1
)

git rev-parse --is-inside-work-tree >nul 2>&1
if errorlevel 1 (
    echo [错误] 当前目录不是有效的 Git 仓库：%cd%
    pause
    exit /b 1
)

:main_menu
cls
echo ====================================================================
echo    亚马逊供应链管理工作台 - Git 版本管理与一键安全回滚工具
echo ====================================================================
set "CUR_BRANCH="
for /f "delims=" %%i in ('git rev-parse --abbrev-ref HEAD 2^>nul') do set "CUR_BRANCH=%%i"
call :check_dirty

if "%CUR_BRANCH%"=="HEAD" (
    echo 当前分支状态: 游离历史版本（已回滚查看旧版本，可通过选项 3 回到 main）
) else (
    echo 当前分支状态: %CUR_BRANCH%
)
git --no-pager log -1 --format="当前所在版本: %%h %%s" 2>nul
if "%IS_DIRTY%"=="1" (
    echo 当前改动状态: 检测到未提交的本地代码改动
) else (
    echo 当前改动状态: 工作区干净（无未提交代码改动）
)
echo 数据安全提示: data\ 与 mcp.local.json 已被 Git 忽略，回滚绝不会删除您的数据。
echo --------------------------------------------------------------------
echo [最近 15 条提交记录]
git --no-pager log --oneline --decorate -n 15
echo --------------------------------------------------------------------
echo [已创建的版本标签 Tags]
set "HAS_TAGS=0"
for /f "delims=" %%i in ('git tag -l 2^>nul') do set "HAS_TAGS=1"
if "%HAS_TAGS%"=="1" (
    git --no-pager tag -l --sort=-creatordate
) else (
    echo   （暂无标签）
)
echo ====================================================================
echo 请选择操作（输入数字后按回车）：
echo   1) 创建安全备份快照（自动提交改动并打标签 backup-YYYYMMDD-HHMM）
echo   2) 安全回滚到指定 Commit 或标签（先建保护分支防丢失，回滚后自动重编前端）
echo   3) 恢复回到最新 main 主分支（自动重编前端）
echo   4) 查看完整提交历史与标签列表
echo   5) 退出
echo ====================================================================
set "CHOICE="
set /p "CHOICE=请输入选项编号 [1-5]: "

if "%CHOICE%"=="1" goto opt_backup
if "%CHOICE%"=="2" goto opt_rollback
if "%CHOICE%"=="3" goto opt_restore_main
if "%CHOICE%"=="4" goto opt_history
if "%CHOICE%"=="5" goto opt_exit

echo.
echo [提示] 无效的选项 "%CHOICE%"，请输入 1 到 5 之间的数字。
pause
goto main_menu

:opt_backup
echo.
echo ==================== [1] 创建安全备份快照 ====================
call :get_timestamp
git show-ref --verify --quiet "refs/tags/backup-%TS%"
if not errorlevel 1 call :get_timestamp_sec
set "TAG_NAME=backup-%TS%"

call :check_dirty
if not "%IS_DIRTY%"=="1" goto opt_backup_clean

echo 检测到以下未提交的代码改动：
git status --short
echo.
set "NOTE="
set /p "NOTE=请输入备份说明（直接回车使用默认说明）: "
if "%NOTE%"=="" set "NOTE=手动安全备份快照 %TAG_NAME%"
git add -A
git reset -- data mcp.local.json >nul 2>&1
git commit -m "chore: %NOTE%"
if errorlevel 1 (
    echo [错误] 提交当前改动失败，请检查上方错误信息。
    pause
    goto main_menu
)
goto opt_backup_tag

:opt_backup_clean
echo 当前工作区干净，将直接在当前版本上创建备份标签：%TAG_NAME%

:opt_backup_tag
git tag -a "%TAG_NAME%" -m "安全备份快照 %TAG_NAME%"
if errorlevel 1 (
    echo [错误] 创建标签 %TAG_NAME% 失败，请检查上方错误信息。
    pause
    goto main_menu
)

echo.
echo [成功] 已创建安全备份标签：%TAG_NAME%
git --no-pager log -1 --oneline --decorate
echo 提示：后续随时可通过选项 2 输入 %TAG_NAME% 回到此状态。
pause
goto main_menu

:opt_rollback
echo.
echo ==================== [2] 安全回滚到指定版本 ====================
echo 提示：可输入上方列表中的标签名（如 v1.0.0-before-ai-marketing）或 7 位 Commit 编号（如 86f3182）。
set "TARGET="
set /p "TARGET=请输入目标 Commit 编号或标签名（直接回车取消）: "
if "%TARGET%"=="" goto main_menu

git rev-parse --verify --quiet "%TARGET%^{commit}" >nul 2>&1
if errorlevel 1 (
    echo.
    echo [错误] 未找到版本 "%TARGET%"，请核对标签名或 Commit 编号后重试。
    pause
    goto main_menu
)

echo.
echo 即将回滚到以下目标版本：
git --no-pager log -1 --oneline --decorate "%TARGET%"
echo.
echo 本操作将自动执行以下保护步骤：
echo   1. 自动创建安全保护分支 backup-before-rollback-YYYYMMDD-HHMM（任何当前改动均不会丢失）
echo   2. 切换代码至目标版本（data\ 与 mcp.local.json 绝不会被删除或修改）
echo   3. 如存在前端目录，自动重新编译 web\dist
echo.
set "CONFIRM="
set /p "CONFIRM=确认继续回滚吗？输入 Y 确认，其他键取消: "
if /i not "%CONFIRM%"=="Y" (
    echo 已取消回滚操作。
    pause
    goto main_menu
)

call :get_timestamp
git show-ref --verify --quiet "refs/heads/backup-before-rollback-%TS%"
if not errorlevel 1 call :get_timestamp_sec
set "SAFE_BRANCH=backup-before-rollback-%TS%"

call :check_dirty
if not "%IS_DIRTY%"=="1" goto opt_rollback_clean_backup

echo.
echo [1/3] 检测到未提交改动，正在保存至保护分支 %SAFE_BRANCH% ...
git checkout -b "%SAFE_BRANCH%"
if errorlevel 1 (
    echo [错误] 创建保护分支失败，已中止回滚。
    pause
    goto main_menu
)
git add -A
git reset -- data mcp.local.json >nul 2>&1
git commit -m "chore: 回滚前自动保护现场 %SAFE_BRANCH%"
if errorlevel 1 (
    echo [错误] 保存当前改动到保护分支失败，已中止回滚。
    pause
    goto main_menu
)
goto opt_rollback_checkout

:opt_rollback_clean_backup
echo.
echo [1/3] 正在创建安全保护分支 %SAFE_BRANCH% ...
git branch "%SAFE_BRANCH%"
if errorlevel 1 (
    echo [错误] 创建保护分支失败，已中止回滚。
    pause
    goto main_menu
)

:opt_rollback_checkout
echo [2/3] 正在切换代码到目标版本 %TARGET% ...
git checkout "%TARGET%"
if errorlevel 1 (
    echo [错误] 切换版本失败（请确认没有程序锁定项目文件，可先关闭 start.bat 窗口后重试）。
    echo 您的安全保护分支 %SAFE_BRANCH% 已完好保存。
    pause
    goto main_menu
)

echo [3/3] 正在检查并重新编译前端页面...
call :rebuild_frontend

echo.
echo ====================================================================
echo [完成] 已安全回滚到版本：%TARGET%
echo   - 安全保护分支: %SAFE_BRANCH%（回滚前状态已完整保留）
echo   - 本地业务数据: data\ 与 mcp.local.json 完好无损
echo   - 后续恢复方法: 运行本脚本选择选项 3 即可一键回到最新 main 分支
echo   - 生效提示: 若工作台服务正在运行，请关闭旧窗口并重新双击 start.bat
echo ====================================================================
pause
goto main_menu

:opt_restore_main
echo.
echo ==================== [3] 恢复回到最新 main 分支 ====================
git show-ref --verify --quiet "refs/heads/main"
if errorlevel 1 (
    echo [错误] 未找到本地 main 分支，请使用选项 4 检查分支列表。
    pause
    goto main_menu
)

echo 目标最新 main 分支版本：
git --no-pager log -1 --oneline --decorate main
echo.
set "CONFIRM="
set /p "CONFIRM=确认切换回最新 main 分支并重新编译前端吗？输入 Y 确认，其他键取消: "
if /i not "%CONFIRM%"=="Y" (
    echo 已取消操作。
    pause
    goto main_menu
)

call :check_dirty
if not "%IS_DIRTY%"=="1" goto opt_restore_checkout

call :get_timestamp
git show-ref --verify --quiet "refs/heads/backup-before-restore-%TS%"
if not errorlevel 1 call :get_timestamp_sec
set "RESTORE_BAK=backup-before-restore-%TS%"
echo 检测到未提交改动，先自动保存到保护分支 %RESTORE_BAK% ...
git checkout -b "%RESTORE_BAK%"
if errorlevel 1 (
    echo [错误] 创建保护分支失败，已中止切换。
    pause
    goto main_menu
)
git add -A
git reset -- data mcp.local.json >nul 2>&1
git commit -m "chore: 恢复 main 前自动保护现场 %RESTORE_BAK%"
if errorlevel 1 (
    echo [错误] 保存现场失败，已中止切换。
    pause
    goto main_menu
)

:opt_restore_checkout
git checkout main
if errorlevel 1 (
    echo [错误] 切换回 main 分支失败，请检查是否有文件被占用。
    pause
    goto main_menu
)

call :rebuild_frontend

echo.
echo ====================================================================
echo [完成] 已成功恢复到最新 main 分支！
git --no-pager log -1 --oneline --decorate
echo 提示：data\ 与 mcp.local.json 完好无损；若服务正在运行，请重启 start.bat 生效。
echo ====================================================================
pause
goto main_menu

:opt_history
echo.
echo ==================== [4] 完整提交历史与标签列表 ====================
echo [所有版本标签 Tags]
git --no-pager tag -l -n3 --sort=-creatordate
echo.
echo [所有本地分支（含保护分支）]
git --no-pager branch -v
echo.
echo [完整提交历史（最近 60 条）]
git --no-pager log --oneline --decorate --graph --all -n 60
echo ====================================================================
pause
goto main_menu

:opt_exit
echo 已退出 Git 版本管理与回滚工具。
endlocal
exit /b 0

:get_timestamp
set "TS="
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmm" 2^>nul`) do set "TS=%%i"
if "%TS%"=="" set "TS=manual"
exit /b 0

:get_timestamp_sec
set "TS="
for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss" 2^>nul`) do set "TS=%%i"
if "%TS%"=="" set "TS=manual-sec"
exit /b 0

:check_dirty
set "IS_DIRTY=0"
for /f "delims=" %%i in ('git status --porcelain 2^>nul') do set "IS_DIRTY=1"
exit /b 0

:rebuild_frontend
if not exist "web\package.json" exit /b 0
echo.
echo [构建] 正在同步重新编译前端页面 web\dist ...
pushd web
if not exist "node_modules" (
    echo [构建] 未检测到 web\node_modules，正在安装前端依赖...
    call npm install
    if errorlevel 1 (
        popd
        echo [警告] npm install 失败，请稍后手动在 web 目录执行 npm install 与 npm run build。
        exit /b 1
    )
)
call npm run build
if errorlevel 1 (
    popd
    echo [警告] 前端编译失败，请检查上方报错信息。
    exit /b 1
)
popd
echo [构建] 前端页面 web\dist 编译完成！
exit /b 0
