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

if not exist node_modules (
  echo Pertama kali dijalankan: memasang paket, mohon tunggu...
  call npm install
  if errorlevel 1 (
    echo Gagal memasang paket. Periksa koneksi internet lalu coba lagi.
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
