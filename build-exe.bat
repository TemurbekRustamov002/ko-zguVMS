@echo off
chcp 65001 >nul
title Ko'zgu VMS — Windows EXE Yig'uvchi

echo ==================================================
echo   Ko'zgu VMS — Windows (.exe) tayyorlash skripti
echo ==================================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [XATO] Node.js topilmadi. Avval https://nodejs.org dan LTS versiyasini o'rnating.
  pause
  exit /b 1
)

echo [1/4] Asosiy kutubxonalar o'rnatilmoqda...
call npm install --legacy-peer-deps --no-audit --no-fund
if %ERRORLEVEL% NEQ 0 goto :error

echo [2/4] Frontend va Server yig'ilmoqda (dist + dist-server)...
call npm run build
if %ERRORLEVEL% NEQ 0 goto :error

echo [3/4] Electron va electron-builder tekshirilmoqda...
if not exist "node_modules\electron" (
  call npm install --no-save --legacy-peer-deps --no-audit --no-fund electron electron-builder
  if %ERRORLEVEL% NEQ 0 goto :error
)

echo [4/4] Windows Installer (.exe) va Portable (.exe) yaratilmoqda...
call npx electron-builder --config electron-builder.yml --win nsis portable
if %ERRORLEVEL% NEQ 0 goto :error

echo.
echo [TAYYOR] Barcha .exe fayllar "release" papkasida yaratildi!
echo  - O'rnatiluvchi: release\Kozgu VMS-1.0.0-x64.exe
echo  - Fleshka uchun: release\Kozgu VMS-Portable-1.0.0-x64.exe
echo.
pause
exit /b 0

:error
echo.
echo [XATO] Yig'ish jarayonida muammo yuz berdi. Yuqoridagi xabarni tekshiring.
pause
exit /b 1
