@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0"

set "JAVA_BIN="
where javac >nul 2>&1
if %errorlevel%==0 (
    set "JAVAC_CMD=javac"
    set "JAR_CMD=jar"
    set "JAVA_CMD=java"
) else if exist "C:\Program Files\Android\Android Studio\jbr\bin\javac.exe" (
    set "JAVAC_CMD=C:\Program Files\Android\Android Studio\jbr\bin\javac.exe"
    set "JAR_CMD=C:\Program Files\Android\Android Studio\jbr\bin\jar.exe"
    set "JAVA_CMD=C:\Program Files\Android\Android Studio\jbr\bin\java.exe"
) else (
    echo [ERROR] JDK 17 or later was not found in PATH.
    echo Please install JDK 17+ and ensure javac/jar are in your PATH.
    exit /b 1
)

echo [1/4] Cleaning previous build output...
if exist "build" rmdir /s /q "build"
if exist "dist" rmdir /s /q "dist"
mkdir "build\classes"
mkdir "build\classes\static"
mkdir "dist"

echo [2/4] Compiling Java 17+ backend sources...
"%JAVAC_CMD%" --release 17 -encoding UTF-8 -d "build\classes" backend\src\main\java\com\arrps\*.java
if errorlevel 1 (
    echo [ERROR] Compilation failed.
    exit /b 1
)

echo [3/4] Bundling frontend assets into JAR (/static)...
xcopy /E /I /Y /Q "frontend\*" "build\classes\static\" >nul

echo [4/4] Packaging executable JAR -> dist\ar-rps-arena.jar...
"%JAR_CMD%" --create --file "dist\ar-rps-arena.jar" --main-class=com.arrps.Application -C "build\classes" .
if errorlevel 1 (
    echo [ERROR] JAR packaging failed.
    exit /b 1
)

echo.
echo Build succeeded! Executable JAR created at:
echo   %cd%\dist\ar-rps-arena.jar
endlocal
