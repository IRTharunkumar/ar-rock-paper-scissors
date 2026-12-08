# AR Rock Paper Scissors Arena

A futuristic **3D Augmented Reality (AR) Rock-Paper-Scissors Arena** powered by a **Java 17+ backend** (`com.sun.net.httpserver.HttpServer`) and a **Three.js + MediaPipe Hands** frontend.

---

## 1. Project Folder Structure

```text
ar-rps-arena/
├── pom.xml
├── build.bat
├── run.bat
├── README.md
├── backend/
│   └── src/
│       ├── main/java/com/arrps/
│       │   ├── Application.java       # Embedded HTTP server & static asset host
│       │   ├── GameController.java    # REST API controller (/api/*)
│       │   ├── GameLogic.java         # Move validation, AI RNG & RPS rules
│       │   ├── GestureResult.java     # Immutable round result model & JSON serializer
│       │   ├── MatchHistory.java      # Thread-safe match round log
│       │   ├── Player.java            # Human & AI player state & streaks
│       │   └── ScoreManager.java      # First-to-5 scoring & match lifecycle
│       └── test/java/com/arrps/
│           └── GameBackendTest.java   # Unit & controller verification tests
└── frontend/
    ├── index.html                     # AR Arena HUD, modals & library imports
    ├── css/
    │   └── style.css                  # Dark futuristic neon glassmorphism theme
    └── js/
        ├── apiClient.js               # Java REST API client
        ├── arena3d.js                 # Three.js 3D arena & animated RPS objects
        ├── game.js                    # Countdown, state sync & input orchestrator
        ├── handTracker.js             # Webcam capture & MediaPipe Hands classifier
        └── sound.js                   # Web Audio procedural sci-fi sound FX
```

---

## 2. Prerequisites & Installation (Windows 11)

1. **Install Java 17 or later** (JDK 17, 21, or 25 — Eclipse Temurin / Oracle JDK / Android Studio JBR):
   - Download from [Adoptium](https://adoptium.net/) or install via Windows Terminal:
     ```powershell
     winget install EclipseAdoptium.Temurin.21.JDK
     ```
   - Verify installation in a new PowerShell / Command Prompt window:
     ```powershell
     java -version
     javac -version
     ```
2. *(Optional)* **Install Apache Maven 3.9+** if you prefer building with `mvn`:
   ```powershell
   winget install Apache.Maven
   ```
3. **Modern Browser**: Microsoft Edge or Google Chrome (required for WebGL 3D rendering and `getUserMedia` webcam access on `http://localhost:8080`).

---

## 3. Building the Executable JAR

Run the included Windows build script from `ar-rps-arena`:

```bat
build.bat
```

This compiles all Java sources with `--release 17`, bundles `frontend/` inside the JAR under `/static/`, and generates:

```text
dist\ar-rps-arena.jar
```

*(Alternative with Maven)*:
```bat
mvn clean package
java -jar target\ar-rps-arena-1.0.0.jar
```

---

## 4. Running the Application

### Option A — One-Click Launcher
```bat
run.bat
```

### Option B — Direct Executable JAR
```bat
java -jar dist\ar-rps-arena.jar
```

Custom port (optional):
```bat
java -jar dist\ar-rps-arena.jar --port=9090
```

Then open your browser to:
```text
http://localhost:8080
```

---

## 5. Testing Webcam Gesture Recognition

1. Open `http://localhost:8080` in **Chrome** or **Edge** (`localhost` is treated as a secure origin for webcam permissions).
2. Click **START GAME** and allow webcam access when prompted.
3. Position your hand clearly inside the **PLAYER SENSOR // WEBCAM** frame (good front lighting helps):
   - **ROCK**: Closed fist (all fingers curled).
   - **PAPER**: Open palm (all fingers extended).
   - **SCISSORS**: Index and middle fingers extended in a V-shape; ring and pinky curled.
4. Confirm the neon cyan/purple 21-point hand skeleton tracks your hand and the **DETECTED** badge + **CONFIDENCE** bar update in real time.
5. Toggle **AR BACKDROP: ON** in the bottom dock to project the 3D arena directly over your live webcam feed.
6. **No Webcam / Camera Blocked Fallback**: If no camera is detected or permission is denied, the app switches automatically to **Manual Mode**, enabling the **ROCK**, **PAPER**, and **SCISSORS** buttons (or keyboard keys `1`/`R`, `2`/`P`, `3`/`S`).

---

## 6. Java REST API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Backend health check & Java runtime version |
| `GET` | `/api/state` | Current match state, First-to-5 scores, streaks, and history |
| `POST` | `/api/game/start` | Starts or resumes the match |
| `POST` | `/api/game/pause` | Pauses an active match |
| `POST` | `/api/game/resume` | Resumes a paused match |
| `POST` | `/api/game/restart` | Resets scores and match history and starts fresh |
| `POST` | `/api/game/play` | Validates player gesture JSON, picks AI move, calculates winner |
| `DELETE` / `GET` | `/api/history` | Returns recorded round history |

---

## 7. Hosting on GitHub Pages (`github.io`)

The `docs/` folder contains a GitHub Pages-ready build of the 3D WebAR + MediaPipe GestureRecognizer site with automatic static fallback (plus an optional **Java Backend URL** setting if you host the Java backend separately).

1. Open your GitHub repository: `https://github.com/IRTharunkumar/ar-rock-paper-scissors`
2. Go to **Settings → Pages**.
3. Under **Build and deployment**:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` and folder **`/docs`**
4. Click **Save**. Within ~1 minute your live HTTPS link will be active at:
   ```text
   https://irtharunkumar.github.io/ar-rock-paper-scissors/
   ```
   *(Because GitHub Pages serves over HTTPS, webcam hand gesture recognition works directly in Chrome and Edge.)*
