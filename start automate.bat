@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Concur Automation

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang. Unduh versi LTS dari https://nodejs.org lalu jalankan file ini lagi.
  pause
  exit /b 1
)

for /f "tokens=1 delims=v" %%a in ('node -v') do set NODEVER=%%a
for /f "tokens=1,2 delims=." %%a in ("%NODEVER%") do (
  set NODEMAJOR=%%a
  set NODEMINOR=%%b
)
if %NODEMAJOR% LSS 20 (
  echo Node.js 20.12 atau lebih baru diperlukan. Versi sekarang: %NODEVER%
  echo Unduh LTS dari https://nodejs.org lalu jalankan file ini lagi.
  pause
  exit /b 1
)
if %NODEMAJOR% EQU 20 if %NODEMINOR% LSS 12 (
  echo Node.js 20.12 atau lebih baru diperlukan. Versi sekarang: %NODEVER%
  echo Unduh LTS dari https://nodejs.org lalu jalankan file ini lagi.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Pertama kali dijalankan: memasang paket, mohon tunggu...
  call npm install
  if errorlevel 1 (
    echo Gagal memasang paket. Periksa koneksi internet lalu coba lagi.
    pause
    exit /b 1
  )
  echo Memeriksa prasyarat...
  call npm run check
  if errorlevel 1 (
    echo Ada yang belum siap. Perbaiki pesan di atas lalu jalankan file ini lagi.
    pause
    exit /b 1
  )
)

if not exist .env (
  copy .env.example .env >nul
  echo File .env sudah dibuat. Isi CONCUR_URL dengan alamat Concur Anda, simpan, lalu jalankan file ini lagi.
  notepad .env
  pause
  exit /b 0
)

echo Aplikasi berjalan di http://127.0.0.1:3000
echo Biarkan jendela ini terbuka selama memakai aplikasi. Tutup jendela untuk berhenti.
echo.
start "" cmd /c "timeout /t 3 >nul & start http://127.0.0.1:3000"
call npm start
pause
