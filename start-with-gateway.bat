@echo off
chcp 65001 >nul
title Ko'zgu VMS + RTSP Shlyuz

echo [1/2] go2rtc RTSP shlyuzi tekshirilmoqda...
if exist "go2rtc.exe" (
  start "go2rtc RTSP Gateway" /min go2rtc.exe -config go2rtc.yaml
  echo go2rtc ishga tushirildi: http://127.0.0.1:1984
) else (
  echo [ESLATMA] go2rtc.exe topilmadi. RTSP oqimlari uchun uni shu papkaga joylashtiring.
)

echo [2/2] Ko'zgu VMS serveri ishga tushirilmoqda...
set NODE_ENV=production
node dist-server\server.mjs
pause
