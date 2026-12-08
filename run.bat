@echo off
setlocal

cd /d "%~dp0"

where java >nul 2>&1
if %errorlevel%==0 (
    set "JAVA_CMD=java"
) else if exist "C:\Program Files\Android\Android Studio\jbr\bin\java.exe" (
    set "JAVA_CMD=C:\Program Files\Android\Android Studio\jbr\bin\java.exe"
) else (
    echo [ERROR] Java 17+ runtime not found. Please install JDK 17 or later.
    pause
    exit /b 1
)

if not exist "dist\ar-rps-arena.jar" (
    echo JAR not found. Running build.bat first...
    call "%~dp0build.bat"
    if errorlevel 1 exit /b 1
)

echo Starting AR Rock Paper Scissors Arena on http://localhost:8080 ...
"%JAVA_CMD%" -jar "dist\ar-rps-arena.jar" %*
endlocal
