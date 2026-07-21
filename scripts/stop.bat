@echo off
REM Stop the Pokemon Battle Predictor (Windows).
echo Stopping Pokemon Battle Predictor...
taskkill /FI "WINDOWTITLE eq pika-backend*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq pika-frontend*" /T /F >nul 2>&1
echo Stopped.
