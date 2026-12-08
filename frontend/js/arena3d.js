/**
 * Three.js 3D AR Arena featuring holographic pedestals, neon lighting,
 * particle field, and animated 3D Rock, Paper, and Scissors objects.
 */
class Arena3D {
    constructor(canvas) {
        this.canvas = canvas;
        this.enabled = Boolean(window.THREE && canvas);
        this.mode = "idle"; // idle | charging | clash
        this.playerMove = "ROCK";
        this.aiMove = "SCISSORS";
        this.outcome = null;
        this.clashTimer = 0;
        this.chargeIntensity = 0;

        if (!this.enabled) {
            return;
        }

        try {
            this.initScene();
            this.bindResize();
            this.animate();
        } catch (err) {
            console.warn("Three.js initialization failed:", err);
            this.enabled = false;
        }
    }

    initScene() {
        const width = window.innerWidth;
        const height = window.innerHeight;

        this.scene = new THREE.Scene();
        this.scene.fog = new THREE.FogExp2(0x05081a, 0.036);

        this.camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
        this.camera.position.set(0, 2.55, 8.2);
        this.camera.lookAt(0, 0.4, 0);

        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: true
        });
        this.renderer.setSize(width, height);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setClearColor(0x000000, 0);

        this.clock = new THREE.Clock();

        // Futuristic Lighting
        const ambient = new THREE.AmbientLight(0x4b6bff, 0.85);
        this.scene.add(ambient);

        this.playerLight = new THREE.PointLight(0x00f0ff, 2.8, 14);
        this.playerLight.position.set(-3.4, 2.8, 2.5);
        this.scene.add(this.playerLight);

        this.aiLight = new THREE.PointLight(0xb44cff, 2.8, 14);
        this.aiLight.position.set(3.4, 2.8, 2.5);
        this.scene.add(this.aiLight);

        const rimLight = new THREE.DirectionalLight(0x9be7ff, 1.2);
        rimLight.position.set(0, 6, -4);
        this.scene.add(rimLight);

        // Arena Floor Grid & Concentric Rings
        this.grid = new THREE.GridHelper(32, 36, 0x00f0ff, 0x1d2b64);
        this.grid.position.y = -1.65;
        this.grid.material.opacity = 0.35;
        this.grid.material.transparent = true;
        this.scene.add(this.grid);

        this.centerRing = this.createGlowRing(1.55, 1.65, 0x00f0ff, 0.35);
        this.centerRing.position.y = -1.62;
        this.scene.add(this.centerRing);

        this.shockwaveRing = this.createGlowRing(0.4, 0.56, 0xffffff, 0.0);
        this.shockwaveRing.position.y = 0.25;
        this.shockwaveRing.rotation.x = 0;
        this.scene.add(this.shockwaveRing);

        // Player (Left) & AI (Right) Pedestals
        this.playerPedestal = this.createPedestal(-3.0, 0x00f0ff);
        this.aiPedestal = this.createPedestal(3.0, 0xb44cff);
        this.scene.add(this.playerPedestal.group);
        this.scene.add(this.aiPedestal.group);

        // 3D Move Objects for both sides
        this.playerSlots = {
            ROCK: this.buildRockMesh(0x00f0ff),
            PAPER: this.buildPaperMesh(0x00f0ff),
            SCISSORS: this.buildScissorsMesh(0x00f0ff)
        };
        this.aiSlots = {
            ROCK: this.buildRockMesh(0xb44cff),
            PAPER: this.buildPaperMesh(0xb44cff),
            SCISSORS: this.buildScissorsMesh(0xb44cff)
        };

        this.playerAnchor = new THREE.Group();
        this.playerAnchor.position.set(-3.0, 0.45, 0);
        Object.values(this.playerSlots).forEach((mesh) => this.playerAnchor.add(mesh));
        this.scene.add(this.playerAnchor);

        this.aiAnchor = new THREE.Group();
        this.aiAnchor.position.set(3.0, 0.45, 0);
        Object.values(this.aiSlots).forEach((mesh) => this.aiAnchor.add(mesh));
        this.scene.add(this.aiAnchor);

        this.createParticles();
        this.setActiveMoves("ROCK", "SCISSORS");
    }

    createGlowRing(innerR, outerR, color, opacity) {
        const geo = new THREE.RingGeometry(innerR, outerR, 64);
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

    createPedestal(xPos, color) {
        const group = new THREE.Group();
        group.position.set(xPos, -1.5, 0);

        const baseGeo = new THREE.CylinderGeometry(1.05, 1.32, 0.28, 32);
        const baseMat = new THREE.MeshStandardMaterial({
            color: 0x0b1230,
            metalness: 0.75,
            roughness: 0.25,
            emissive: color,
            emissiveIntensity: 0.2
        });
        const base = new THREE.Mesh(baseGeo, baseMat);
        group.add(base);

        const outerRing = this.createGlowRing(1.22, 1.34, color, 0.7);
        outerRing.position.y = 0.16;
        group.add(outerRing);

        const innerRing = this.createGlowRing(0.76, 0.85, color, 0.55);
        innerRing.position.y = 0.18;
        group.add(innerRing);

        return { group, outerRing, innerRing };
    }

    buildRockMesh(accentColor) {
        const group = new THREE.Group();

        const coreGeo = new THREE.DodecahedronGeometry(0.95, 1);
        const coreMat = new THREE.MeshStandardMaterial({
            color: 0x162244,
            metalness: 0.65,
            roughness: 0.25,
            emissive: accentColor,
            emissiveIntensity: 0.28,
            flatShading: true
        });
        const core = new THREE.Mesh(coreGeo, coreMat);
        group.add(core);

        const wireGeo = new THREE.IcosahedronGeometry(1.06, 0);
        const wireMat = new THREE.MeshBasicMaterial({
            color: accentColor,
            wireframe: true,
            transparent: true,
            opacity: 0.55
        });
        const wire = new THREE.Mesh(wireGeo, wireMat);
        group.add(wire);

        // Orbiting crystal shards
        for (let i = 0; i < 4; i++) {
            const shardGeo = new THREE.OctahedronGeometry(0.18, 0);
            const shardMat = new THREE.MeshStandardMaterial({
                color: accentColor,
                emissive: accentColor,
                emissiveIntensity: 0.7
            });
            const shard = new THREE.Mesh(shardGeo, shardMat);
            const angle = (i / 4) * Math.PI * 2;
            shard.position.set(Math.cos(angle) * 1.32, Math.sin(angle * 2) * 0.35, Math.sin(angle) * 1.32);
            group.add(shard);
        }
        return group;
    }

    buildPaperMesh(accentColor) {
        const group = new THREE.Group();

        const plateGeo = new THREE.BoxGeometry(1.5, 1.9, 0.09);
        const plateMat = new THREE.MeshStandardMaterial({
            color: 0x10224a,
            metalness: 0.45,
            roughness: 0.15,
            emissive: accentColor,
            emissiveIntensity: 0.35,
            transparent: true,
            opacity: 0.86
        });
        const plate = new THREE.Mesh(plateGeo, plateMat);
        plate.rotation.z = 0.08;
        group.add(plate);

        const frameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.62, 2.02, 0.14));
        const frameMat = new THREE.LineBasicMaterial({ color: accentColor });
        const frame = new THREE.LineSegments(frameGeo, frameMat);
        frame.rotation.z = 0.08;
        group.add(frame);

        // Holographic data lines across the sheet
        for (let i = -2; i <= 2; i++) {
            const barGeo = new THREE.BoxGeometry(1.05, 0.06, 0.12);
            const barMat = new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.72 });
            const bar = new THREE.Mesh(barGeo, barMat);
            bar.position.y = i * 0.28;
            bar.rotation.z = 0.08;
            group.add(bar);
        }
        return group;
    }

    buildScissorsMesh(accentColor) {
        const group = new THREE.Group();

        const bladeGeo = new THREE.BoxGeometry(0.24, 2.05, 0.1);
        const bladeMat = new THREE.MeshStandardMaterial({
            color: 0xdff8ff,
            metalness: 0.85,
            roughness: 0.15,
            emissive: accentColor,
            emissiveIntensity: 0.45
        });

        const bladeA = new THREE.Mesh(bladeGeo, bladeMat);
        bladeA.rotation.z = 0.46;
        bladeA.position.y = 0.18;
        group.add(bladeA);

        const bladeB = new THREE.Mesh(bladeGeo, bladeMat);
        bladeB.rotation.z = -0.46;
        bladeB.position.y = 0.18;
        group.add(bladeB);

        const ringGeo = new THREE.TorusGeometry(0.28, 0.06, 12, 32);
        const ringMat = new THREE.MeshStandardMaterial({
            color: accentColor,
            emissive: accentColor,
            emissiveIntensity: 0.65
        });

        const handleLeft = new THREE.Mesh(ringGeo, ringMat);
        handleLeft.position.set(-0.55, -0.78, 0);
        group.add(handleLeft);

        const handleRight = new THREE.Mesh(ringGeo, ringMat);
        handleRight.position.set(0.55, -0.78, 0);
        group.add(handleRight);

        const pivotGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.22, 16);
        const pivot = new THREE.Mesh(pivotGeo, ringMat);
        pivot.rotation.x = Math.PI / 2;
        pivot.position.y = 0.05;
        group.add(pivot);

        return group;
    }

    createParticles() {
        const count = 220;
        const positions = new Float32Array(count * 3);
        const colors = new Float32Array(count * 3);
        const cyan = new THREE.Color(0x00f0ff);
        const purple = new THREE.Color(0xb44cff);

        for (let i = 0; i < count; i++) {
            positions[i * 3] = (Math.random() - 0.5) * 20;
            positions[i * 3 + 1] = Math.random() * 7 - 1.5;
            positions[i * 3 + 2] = (Math.random() - 0.5) * 14 - 2;

            const c = i % 2 === 0 ? cyan : purple;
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
            opacity: 0.78
        });

        this.particles = new THREE.Points(geo, mat);
        this.scene.add(this.particles);
    }

    setActiveMoves(playerMove, aiMove) {
        if (!this.enabled) {
            return;
        }
        this.playerMove = playerMove || this.playerMove;
        this.aiMove = aiMove || this.aiMove;

        Object.entries(this.playerSlots).forEach(([key, mesh]) => {
            mesh.visible = key === this.playerMove;
        });
        Object.entries(this.aiSlots).forEach(([key, mesh]) => {
            mesh.visible = key === this.aiMove;
        });
    }

    setCharging(active, previewPlayerMove = null) {
        if (!this.enabled) {
            return;
        }
        this.mode = active ? "charging" : "idle";
        this.chargeIntensity = active ? 1 : 0;
        if (previewPlayerMove && this.playerSlots[previewPlayerMove]) {
            this.setActiveMoves(previewPlayerMove, this.aiMove);
        }
    }

    triggerClash(playerMove, aiMove, outcome) {
        if (!this.enabled) {
            return;
        }
        this.setActiveMoves(playerMove, aiMove);
        this.outcome = outcome;
        this.mode = "clash";
        this.clashTimer = 0;

        const colorMap = { WIN: 0x00ff9d, LOSE: 0xff3b7f, DRAW: 0xffbe3b };
        this.shockwaveRing.material.color.setHex(colorMap[outcome] || 0x00f0ff);
    }

    resetToIdle() {
        if (!this.enabled) {
            return;
        }
        this.mode = "idle";
        this.outcome = null;
        this.shockwaveRing.material.opacity = 0;
        this.playerAnchor.position.set(-3.0, 0.45, 0);
        this.aiAnchor.position.set(3.0, 0.45, 0);
        this.playerAnchor.scale.setScalar(1);
        this.aiAnchor.scale.setScalar(1);
    }

    bindResize() {
        window.addEventListener("resize", () => {
            if (!this.enabled) {
                return;
            }
            const width = window.innerWidth;
            const height = window.innerHeight;
            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
            this.renderer.setSize(width, height);
        });
    }

    animate() {
        if (!this.enabled) {
            return;
        }
        requestAnimationFrame(() => this.animate());

        const dt = Math.min(this.clock.getDelta(), 0.05);
        const elapsed = this.clock.elapsedTime;

        // Ambient rotation & float
        this.particles.rotation.y += dt * 0.04;
        this.centerRing.rotation.z += dt * 0.35;
        this.playerPedestal.outerRing.rotation.z -= dt * 0.4;
        this.aiPedestal.outerRing.rotation.z += dt * 0.4;

        const hoverY = Math.sin(elapsed * 2.2) * 0.16;
        const spinSpeed = this.mode === "charging" ? 3.2 : 0.9;

        this.playerAnchor.rotation.y += dt * spinSpeed;
        this.aiAnchor.rotation.y -= dt * spinSpeed;

        if (this.mode === "charging") {
            // Cycle AI hologram rapidly while charging
            const cycle = ["ROCK", "PAPER", "SCISSORS"][Math.floor(elapsed * 7) % 3];
            Object.entries(this.aiSlots).forEach(([k, m]) => {
                m.visible = k === cycle;
            });
            this.playerAnchor.position.set(-2.75, 0.55 + hoverY * 0.5, 0);
            this.aiAnchor.position.set(2.75, 0.55 - hoverY * 0.5, 0);
            this.playerAnchor.scale.setScalar(1.06 + Math.sin(elapsed * 12) * 0.05);
            this.aiAnchor.scale.setScalar(1.06 + Math.cos(elapsed * 12) * 0.05);
        } else if (this.mode === "clash") {
            this.clashTimer += dt;
            const t = Math.min(this.clashTimer / 0.45, 1);
            const ease = 1 - Math.pow(1 - t, 3);

            // Lunge toward center then settle
            const offset = ease < 0.7 ? ease * 1.45 : (1.015 - (ease - 0.7) * 0.5);
            this.playerAnchor.position.x = -3.0 + offset * 1.4;
            this.aiAnchor.position.x = 3.0 - offset * 1.4;
            this.playerAnchor.position.y = 0.55 + hoverY * 0.4;
            this.aiAnchor.position.y = 0.55 + hoverY * 0.4;

            if (this.outcome === "WIN") {
                this.playerAnchor.scale.setScalar(1.24);
                this.aiAnchor.scale.setScalar(0.82);
            } else if (this.outcome === "LOSE") {
                this.playerAnchor.scale.setScalar(0.82);
                this.aiAnchor.scale.setScalar(1.24);
            } else {
                this.playerAnchor.scale.setScalar(1.05);
                this.aiAnchor.scale.setScalar(1.05);
            }

            // Expanding shockwave ring
            const waveProgress = Math.min(this.clashTimer / 1.1, 1);
            this.shockwaveRing.scale.setScalar(1 + waveProgress * 5.2);
            this.shockwaveRing.material.opacity = (1 - waveProgress) * 0.85;

            if (this.clashTimer > 2.5) {
                this.mode = "idle";
            }
        } else {
            this.playerAnchor.position.set(-3.0, 0.45 + hoverY, 0);
            this.aiAnchor.position.set(3.0, 0.45 - hoverY, 0);
            this.playerAnchor.scale.setScalar(1);
            this.aiAnchor.scale.setScalar(1);
            this.shockwaveRing.material.opacity = 0;
        }

        this.renderer.render(this.scene, this.camera);
    }
}

window.Arena3D = Arena3D;
