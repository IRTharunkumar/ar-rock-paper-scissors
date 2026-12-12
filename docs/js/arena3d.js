/**
 * Three.js 3D Circular Battle Arena & Hand-Tracked AR Renderer.
 * Includes 3D Player & AI avatars, 3D Rock/Paper/Scissors models,
 * shadows & neon lighting, lightweight particle system, Low-Graphics Mode,
 * hand-tracked 3D AR effects, and honest WebXR immersive-ar capability detection.
 */
export class Arena3D {
    constructor(canvas) {
        this.canvas = canvas;
        this.THREE = window.THREE;
        this.enabled = Boolean(this.THREE && canvas);

        this.lowGraphics = false;
        this.mode = "idle"; // idle | countdown | clash | victory
        this.playerMove = "ROCK";
        this.aiMove = "SCISSORS";
        this.roundOutcome = null;
        this.matchWinner = null;
        this.clashTimer = 0;

        // Hand-tracked AR state
        this.handDetected = false;
        this.handTarget = new this.THREE.Vector3(-2.1, 0.7, 2.2);
        this.handGesture = "NONE";

        // WebXR state
        this.webxrSupported = false;
        this.xrSession = null;

        if (!this.enabled) {
            return;
        }

        try {
            this.initScene();
            this.bindResize();
            this.startLoop();
        } catch (err) {
            console.warn("Three.js initialization error:", err);
            this.enabled = false;
        }
    }

    async detectWebXRSupport() {
        if (!navigator.xr || typeof navigator.xr.isSessionSupported !== "function") {
            this.webxrSupported = false;
            return {
                supported: false,
                label: "WebXR immersive-ar unavailable — using webcam passthrough with hand-tracked 3D overlays"
            };
        }
        try {
            this.webxrSupported = await navigator.xr.isSessionSupported("immersive-ar");
            return {
                supported: this.webxrSupported,
                label: this.webxrSupported
                    ? "WebXR immersive-ar supported on this device"
                    : "WebXR immersive-ar unsupported — using webcam passthrough with hand-tracked 3D overlays"
            };
        } catch {
            this.webxrSupported = false;
            return {
                supported: false,
                label: "WebXR check unavailable — using webcam passthrough with hand-tracked 3D overlays"
            };
        }
    }

    async enterWebXR() {
        if (!this.enabled || !this.webxrSupported || !navigator.xr) {
            throw new Error("WebXR immersive-ar is not supported on this device.");
        }
        if (this.xrSession) {
            return;
        }
        const session = await navigator.xr.requestSession("immersive-ar", {
            optionalFeatures: ["local-floor", "hit-test"]
        });
        this.xrSession = session;
        this.renderer.xr.enabled = true;
        await this.renderer.xr.setSession(session);
        session.addEventListener("end", () => {
            this.xrSession = null;
            this.renderer.xr.enabled = false;
        });
    }

    initScene() {
        const THREE = this.THREE;
        const w = window.innerWidth;
        const h = window.innerHeight;

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 80);
        this.camera.position.set(0, 3.0, 9.2);
        this.camera.lookAt(0, 0.4, 0);

        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: true,
            powerPreference: "high-performance"
        });
        this.renderer.setSize(w, h);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

        this.clock = new THREE.Clock();

        // Neon Blue & Purple Lighting + Shadows
        this.ambientLight = new THREE.AmbientLight(0x4b63c8, 0.85);
        this.scene.add(this.ambientLight);

        this.keyLight = new THREE.DirectionalLight(0xd9f6ff, 1.35);
        this.keyLight.position.set(2, 8, 5);
        this.keyLight.castShadow = true;
        this.keyLight.shadow.mapSize.width = 512;
        this.keyLight.shadow.mapSize.height = 512;
        this.scene.add(this.keyLight);

        this.blueLight = new THREE.PointLight(0x00f0ff, 2.8, 16);
        this.blueLight.position.set(-4.0, 3.0, 2.2);
        this.scene.add(this.blueLight);

        this.purpleLight = new THREE.PointLight(0xb44cff, 2.8, 16);
        this.purpleLight.position.set(4.0, 3.0, 2.2);
        this.scene.add(this.purpleLight);

        this.buildCircularArena();
        this.playerAvatar = this.buildAvatar(-4.35, 0x00f0ff, false);
        this.aiAvatar = this.buildAvatar(4.35, 0xb44cff, true);
        this.scene.add(this.playerAvatar.group);
        this.scene.add(this.aiAvatar.group);

        // Duel 3D Move Objects
        this.playerMoves = {
            ROCK: this.buildRockObject(0x00f0ff),
            PAPER: this.buildPaperObject(0x00f0ff),
            SCISSORS: this.buildScissorsObject(0x00f0ff)
        };
        this.aiMoves = {
            ROCK: this.buildRockObject(0xb44cff),
            PAPER: this.buildPaperObject(0xb44cff),
            SCISSORS: this.buildScissorsObject(0xb44cff)
        };

        this.playerObjectAnchor = new THREE.Group();
        this.playerObjectAnchor.position.set(-2.2, 0.55, 0.4);
        Object.values(this.playerMoves).forEach((m) => this.playerObjectAnchor.add(m));
        this.scene.add(this.playerObjectAnchor);

        this.aiObjectAnchor = new THREE.Group();
        this.aiObjectAnchor.position.set(2.2, 0.55, 0.4);
        Object.values(this.aiMoves).forEach((m) => this.aiObjectAnchor.add(m));
        this.scene.add(this.aiObjectAnchor);

        // Hand-Tracked AR Overlay Group (follows detected webcam hand)
        this.buildHandArOverlay();

        // Lightweight Background Particles
        this.buildParticles(140);

        this.playerLiveGesture = null;
        this.hideAllMoveObjects();
    }

    buildCircularArena() {
        const THREE = this.THREE;
        this.arenaGroup = new THREE.Group();
        this.arenaGroup.position.y = -1.6;

        // Circular Battle Floor
        const floorGeo = new THREE.CylinderGeometry(5.6, 6.0, 0.28, 48);
        const floorMat = new THREE.MeshStandardMaterial({
            color: 0x0a102b,
            metalness: 0.72,
            roughness: 0.3,
            transparent: true,
            opacity: 0.84
        });
        const floor = new THREE.Mesh(floorGeo, floorMat);
        floor.receiveShadow = true;
        this.arenaGroup.add(floor);

        // Glowing Concentric Arena Rings
        this.outerArenaRing = this.createRing(5.55, 5.75, 0x00f0ff, 0.75);
        this.outerArenaRing.position.y = 0.16;
        this.arenaGroup.add(this.outerArenaRing);

        this.midArenaRing = this.createRing(3.75, 3.88, 0xb44cff, 0.6);
        this.midArenaRing.position.y = 0.17;
        this.arenaGroup.add(this.midArenaRing);

        this.innerArenaRing = this.createRing(1.5, 1.62, 0x00f0ff, 0.5);
        this.innerArenaRing.position.y = 0.18;
        this.arenaGroup.add(this.innerArenaRing);

        // Shockwave ring for round impacts
        this.impactRing = this.createRing(0.5, 0.7, 0x00ff9d, 0.0);
        this.impactRing.position.y = 0.24;
        this.arenaGroup.add(this.impactRing);

        this.scene.add(this.arenaGroup);
    }

    createRing(innerR, outerR, color, opacity) {
        const THREE = this.THREE;
        const geo = new THREE.RingGeometry(innerR, outerR, 48);
        const mat = new THREE.MeshBasicMaterial({
            color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI / 2;
        return mesh;
    }

    buildAvatar(xPos, accentColor, isAi) {
        const THREE = this.THREE;
        const group = new THREE.Group();
        group.position.set(xPos, -0.3, -0.6);

        const bodyMat = new THREE.MeshStandardMaterial({
            color: 0x111a3b,
            metalness: 0.78,
            roughness: 0.25,
            emissive: accentColor,
            emissiveIntensity: 0.18
        });
        const glowMat = new THREE.MeshStandardMaterial({
            color: accentColor,
            emissive: accentColor,
            emissiveIntensity: 0.85
        });

        // Torso
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.35, 16), bodyMat);
        torso.castShadow = true;
        group.add(torso);

        // Chest Core
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), glowMat);
        core.position.set(0, 0.2, isAi ? -0.35 : 0.35);
        core.position.z = 0.42;
        group.add(core);

        // Head / Helmet (Prism for AI, Visor Dome for Player)
        const headGeo = isAi
            ? new THREE.OctahedronGeometry(0.42, 0)
            : new THREE.SphereGeometry(0.36, 18, 14);
        const head = new THREE.Mesh(headGeo, bodyMat);
        head.position.y = 1.05;
        head.castShadow = true;
        group.add(head);

        // Glowing Visor Strip
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, 0.22), glowMat);
        visor.position.set(0, 1.06, 0.28);
        group.add(visor);

        // Floating Halo Ring
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.58, 0.035, 10, 32), glowMat);
        halo.rotation.x = Math.PI / 2;
        halo.position.y = 1.55;
        group.add(halo);

        // Rotate avatars slightly inward toward arena center
        group.rotation.y = isAi ? -0.45 : 0.45;
        return { group, head, halo, core };
    }

    buildRockObject(color) {
        const THREE = this.THREE;
        const group = new THREE.Group();

        const stone = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.78, 1),
            new THREE.MeshStandardMaterial({
                color: 0x1a264a,
                metalness: 0.65,
                roughness: 0.28,
                emissive: color,
                emissiveIntensity: 0.28,
                flatShading: true
            })
        );
        stone.castShadow = true;
        group.add(stone);

        const cage = new THREE.Mesh(
            new THREE.IcosahedronGeometry(0.88, 0),
            new THREE.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.5 })
        );
        group.add(cage);

        return group;
    }

    buildPaperObject(color) {
        const THREE = this.THREE;
        const group = new THREE.Group();

        const sheet = new THREE.Mesh(
            new THREE.BoxGeometry(1.22, 1.54, 0.08),
            new THREE.MeshStandardMaterial({
                color: 0x112550,
                metalness: 0.45,
                roughness: 0.18,
                emissive: color,
                emissiveIntensity: 0.35,
                transparent: true,
                opacity: 0.88
            })
        );
        sheet.castShadow = true;
        sheet.rotation.z = 0.08;
        group.add(sheet);

        const border = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(1.3, 1.62, 0.12)),
            new THREE.LineBasicMaterial({ color })
        );
        border.rotation.z = 0.08;
        group.add(border);

        return group;
    }

    buildScissorsObject(color) {
        const THREE = this.THREE;
        const group = new THREE.Group();

        const bladeMat = new THREE.MeshStandardMaterial({
            color: 0xe6fbff,
            metalness: 0.85,
            roughness: 0.18,
            emissive: color,
            emissiveIntensity: 0.42
        });

        const bladeA = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.72, 0.09), bladeMat);
        bladeA.rotation.z = 0.46;
        bladeA.position.y = 0.14;
        bladeA.castShadow = true;
        group.add(bladeA);

        const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.72, 0.09), bladeMat);
        bladeB.rotation.z = -0.46;
        bladeB.position.y = 0.14;
        bladeB.castShadow = true;
        group.add(bladeB);

        const handleMat = new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: 0.7
        });
        const ringGeo = new THREE.TorusGeometry(0.23, 0.055, 10, 24);

        const hLeft = new THREE.Mesh(ringGeo, handleMat);
        hLeft.position.set(-0.46, -0.66, 0);
        group.add(hLeft);

        const hRight = new THREE.Mesh(ringGeo, handleMat);
        hRight.position.set(0.46, -0.66, 0);
        group.add(hRight);

        return group;
    }

    buildHandArOverlay() {
        const THREE = this.THREE;
        this.handAnchor = new THREE.Group();
        this.handAnchor.visible = false;

        // Glowing AR tracking rings around the player's hand (player color: cyan/green)
        this.handHalo = new THREE.Mesh(
            new THREE.TorusGeometry(0.85, 0.035, 10, 36),
            new THREE.MeshBasicMaterial({ color: 0x00ff9d, transparent: true, opacity: 0.85 })
        );
        this.handAnchor.add(this.handHalo);

        this.handOuterHalo = new THREE.Mesh(
            new THREE.TorusGeometry(1.08, 0.02, 8, 36),
            new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.55 })
        );
        this.handAnchor.add(this.handOuterHalo);

        this.scene.add(this.handAnchor);
    }

    buildParticles(count) {
        const THREE = this.THREE;
        if (this.particles) {
            this.scene.remove(this.particles);
            this.particles.geometry.dispose();
            this.particles.material.dispose();
        }
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const c1 = new THREE.Color(0x00f0ff);
        const c2 = new THREE.Color(0xb44cff);

        for (let i = 0; i < count; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 18;
            positions[i * 3 + 1] = Math.random() * 6.5 - 1.2;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 12 - 2;
            const c = i % 2 === 0 ? c1 : c2;
            colors[i * 3] = c.r;
            colors[i * 3 + 1] = c.g;
            colors[i * 3 + 2] = c.b;
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
        geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));

        const mat = new THREE.PointsMaterial({
            size: 0.075,
            vertexColors: true,
            transparent: true,
            opacity: 0.72
        });

        this.particles = new THREE.Points(geo, mat);
        this.scene.add(this.particles);
    }

    setLowGraphicsMode(enabled) {
        this.lowGraphics = Boolean(enabled);
        if (!this.enabled) {
            return;
        }
        this.renderer.setPixelRatio(this.lowGraphics ? 1 : Math.min(window.devicePixelRatio || 1, 1.75));
        this.renderer.shadowMap.enabled = !this.lowGraphics;
        this.keyLight.castShadow = !this.lowGraphics;
        this.buildParticles(this.lowGraphics ? 50 : 140);
    }

    updateHandTracking({ handDetected, handPosition, gesture }) {
        if (!this.enabled) {
            return;
        }
        this.handDetected = Boolean(handDetected && handPosition);
        this.handGesture = gesture || "NONE";

        if (this.handDetected) {
            // Map mirrored normalized webcam [0..1] to 3D foreground coordinates
            const worldX = (handPosition.x - 0.5) * 8.2;
            const worldY = (0.5 - handPosition.y) * 4.4 + 0.5;
            this.handTarget.set(worldX, worldY, 2.3);
        }
    }

    hideAllMoveObjects() {
        if (!this.enabled) {
            return;
        }
        Object.values(this.playerMoves).forEach((m) => { m.visible = false; });
        Object.values(this.aiMoves).forEach((m) => { m.visible = false; });
    }

    setPlayerLiveGesture(gesture) {
        if (!this.enabled) {
            return;
        }
        this.playerLiveGesture = gesture && this.playerMoves[gesture] ? gesture : null;
        if (this.mode === "clash" || this.mode === "victory") {
            return;
        }
        Object.entries(this.playerMoves).forEach(([key, mesh]) => {
            mesh.visible = key === this.playerLiveGesture;
        });
    }

    setActiveMoves(playerMove, aiMove) {
        if (!this.enabled) {
            return;
        }
        if (playerMove !== undefined && playerMove !== null) {
            this.playerMove = playerMove;
            Object.entries(this.playerMoves).forEach(([key, mesh]) => {
                mesh.visible = key === this.playerMove;
            });
        }
        if (aiMove !== undefined && aiMove !== null) {
            this.aiMove = aiMove;
            Object.entries(this.aiMoves).forEach(([key, mesh]) => {
                mesh.visible = key === this.aiMove;
            });
        }
    }

    setCountdownMode(active) {
        if (!this.enabled) {
            return;
        }
        this.mode = active ? "countdown" : "idle";
        if (active) {
            // Hide AI move until round resolves; show player's live hand gesture on the LEFT (Player) side
            Object.values(this.aiMoves).forEach((m) => { m.visible = false; });
            this.setPlayerLiveGesture(this.playerLiveGesture);
        }
    }

    triggerClash(playerMove, aiMove, outcome) {
        if (!this.enabled) {
            return;
        }
        this.setActiveMoves(playerMove, aiMove);
        this.roundOutcome = outcome;
        this.mode = "clash";
        this.clashTimer = 0;

        const colorMap = { WIN: 0x00ff9d, LOSE: 0xff3b7f, DRAW: 0xffbe3b };
        this.impactRing.material.color.setHex(colorMap[outcome] || 0x00f0ff);
    }

    triggerVictory(winner) {
        if (!this.enabled) {
            return;
        }
        this.matchWinner = winner;
        this.mode = "victory";
        this.clashTimer = 0;
    }

    resetArena() {
        if (!this.enabled) {
            return;
        }
        this.mode = "idle";
        this.roundOutcome = null;
        this.matchWinner = null;
        this.playerLiveGesture = null;
        this.hideAllMoveObjects();
        this.impactRing.material.opacity = 0;
        this.playerObjectAnchor.position.set(-2.2, 0.55, 0.4);
        this.aiObjectAnchor.position.set(2.2, 0.55, 0.4);
        this.playerObjectAnchor.scale.setScalar(1);
        this.aiObjectAnchor.scale.setScalar(1);
    }

    bindResize() {
        window.addEventListener("resize", () => {
            if (!this.enabled) {
                return;
            }
            const w = window.innerWidth;
            const h = window.innerHeight;
            this.camera.aspect = w / h;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(w, h);
        });
    }

    startLoop() {
        this.renderer.setAnimationLoop(() => this.renderFrame());
    }

    renderFrame() {
        if (!this.enabled) {
            return;
        }
        const dt = Math.min(this.clock.getDelta(), 0.05);
        const t = this.clock.elapsedTime;

        // Animate circular arena rings & particles
        this.outerArenaRing.rotation.z += dt * 0.2;
        this.midArenaRing.rotation.z -= dt * 0.35;
        this.innerArenaRing.rotation.z += dt * 0.55;
        if (this.particles) {
            this.particles.rotation.y += dt * 0.04;
        }

        // Animate 3D Avatars
        this.playerAvatar.group.position.y = -0.3 + Math.sin(t * 2.0) * 0.1;
        this.aiAvatar.group.position.y = -0.3 + Math.cos(t * 2.0) * 0.1;
        this.playerAvatar.halo.rotation.z += dt * 0.9;
        this.aiAvatar.halo.rotation.z -= dt * 1.1;
        this.aiAvatar.head.rotation.y += dt * 0.8;

        // Hand-Tracked 3D AR Halo (stays cleanly in camera space; 3D gesture object renders on Player left pedestal)
        this.handAnchor.visible = this.handDetected;
        if (this.handDetected) {
            this.handAnchor.position.lerp(this.handTarget, 0.25);
            this.handHalo.rotation.z += dt * 1.8;
            this.handOuterHalo.rotation.z -= dt * 1.2;
            const hasGesture = this.handGesture && this.handGesture !== "NONE";
            const pulse = hasGesture ? 1.12 + Math.sin(t * 8) * 0.08 : 0.88;
            this.handHalo.scale.setScalar(pulse);
        }

        // Smooth camera movement
        if (!this.xrSession) {
            const camX = Math.sin(t * 0.35) * 0.35;
            const camZ = this.mode === "clash" ? 8.4 : (this.mode === "victory" ? 7.8 : 9.2);
            this.camera.position.x += (camX - this.camera.position.x) * 0.04;
            this.camera.position.z += (camZ - this.camera.position.z) * 0.05;
            this.camera.lookAt(0, 0.35, 0);
        }

        // Object Duel Animations
        const hover = Math.sin(t * 2.4) * 0.14;
        if (this.mode === "countdown") {
            this.playerObjectAnchor.rotation.y += dt * 3.0;
            this.aiObjectAnchor.rotation.y -= dt * 3.0;
            this.playerObjectAnchor.position.set(-2.2, 0.55 + hover, 0.4);
            this.aiObjectAnchor.position.set(2.2, 0.55 - hover, 0.4);
            this.playerObjectAnchor.scale.setScalar(this.playerLiveGesture ? 1.16 + Math.sin(t * 9) * 0.06 : 1);
        } else if (this.mode === "clash") {
            this.clashTimer += dt;
            const p = Math.min(this.clashTimer / 0.45, 1);
            const ease = 1 - Math.pow(1 - p, 3);
            this.playerObjectAnchor.position.x = -2.2 + ease * 1.1;
            this.aiObjectAnchor.position.x = 2.2 - ease * 1.1;
            this.playerObjectAnchor.rotation.y += dt * 1.4;
            this.aiObjectAnchor.rotation.y -= dt * 1.4;

            if (this.roundOutcome === "WIN") {
                this.playerObjectAnchor.scale.setScalar(1.22);
                this.aiObjectAnchor.scale.setScalar(0.8);
            } else if (this.roundOutcome === "LOSE") {
                this.playerObjectAnchor.scale.setScalar(0.8);
                this.aiObjectAnchor.scale.setScalar(1.22);
            } else {
                this.playerObjectAnchor.scale.setScalar(1.05);
                this.aiObjectAnchor.scale.setScalar(1.05);
            }

            const wave = Math.min(this.clashTimer / 1.1, 1);
            this.impactRing.scale.setScalar(1 + wave * 4.8);
            this.impactRing.material.opacity = (1 - wave) * 0.85;

            if (this.clashTimer > 2.4) {
                this.mode = "idle";
            }
        } else if (this.mode === "victory") {
            this.clashTimer += dt;
            const winnerAnchor = this.matchWinner === "PLAYER" ? this.playerObjectAnchor : this.aiObjectAnchor;
            const loserAnchor = this.matchWinner === "PLAYER" ? this.aiObjectAnchor : this.playerObjectAnchor;
            winnerAnchor.position.y = 0.9 + Math.abs(Math.sin(t * 4)) * 0.45;
            winnerAnchor.scale.setScalar(1.32);
            winnerAnchor.rotation.y += dt * 2.8;
            loserAnchor.scale.setScalar(0.7);
            this.impactRing.scale.setScalar(1 + ((t * 0.8) % 1) * 4.5);
            this.impactRing.material.color.setHex(this.matchWinner === "PLAYER" ? 0x00ff9d : 0xb44cff);
            this.impactRing.material.opacity = 1 - ((t * 0.8) % 1);
        } else {
            this.playerObjectAnchor.rotation.y += dt * 0.9;
            this.aiObjectAnchor.rotation.y -= dt * 0.9;
            this.playerObjectAnchor.position.set(-2.2, 0.55 + hover, 0.4);
            this.aiObjectAnchor.position.set(2.2, 0.55 - hover, 0.4);
            this.playerObjectAnchor.scale.setScalar(this.playerLiveGesture ? 1.14 : 1);
            this.aiObjectAnchor.scale.setScalar(1);
            this.impactRing.material.opacity = 0;
        }

        this.renderer.render(this.scene, this.camera);
    }
}
