import * as THREE from 'three';

export function buildTown(scene) {
  const solids = [];
  const colliders = [];

  // --------------------------------------------------
  // NIGHT ATMOSPHERE: VOLUMETRIC FOG, STARS & MOON
  // --------------------------------------------------

  const fogColor = new THREE.Color(0x0b1220);
  const moonDir = new THREE.Vector3(-0.42, 0.52, -0.74).normalize();

  scene.background = fogColor;
  scene.fog = new THREE.FogExp2(fogColor.getHex(), 0.0115);

  // Night sky dome with Rayleigh horizon glow & Mie moon halo
  const skyGeo = new THREE.SphereGeometry(240, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uMoonDir: { value: moonDir },
      uZenithColor: { value: new THREE.Color(0x030712) },
      uHorizonColor: { value: new THREE.Color(0x162238) },
      uGroundColor: { value: new THREE.Color(0x090d16) },
      uMoonColor: { value: new THREE.Color(0xc8dcff) }
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uMoonDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uMoonColor;
      varying vec3 vWorldPos;

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;

        vec3 sky = h >= 0.0
          ? mix(uHorizonColor, uZenithColor, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizonColor, uGroundColor, pow(clamp(-h, 0.0, 1.0), 0.7));

        // Moon disc & cool atmospheric scattering halo
        float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
        float halo = pow(moonDot, 10.0) * 0.28 + pow(moonDot, 80.0) * 0.55;
        float disc = smoothstep(0.9968, 0.9985, moonDot);

        sky += uMoonColor * (halo + disc * 1.9);

        // Subtle horizon mist band
        float band = exp(-abs(h) * 7.5);
        sky = mix(sky, uHorizonColor * 1.15, band * 0.35);

        gl_FragColor = vec4(sky, 1.0);
      }
    `
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));

  // Procedural starfield
  const starCount = 700;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.85 + 0.12); // keep above horizon
    const r = 215;
    starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    starPos[i * 3 + 1] = r * Math.cos(phi);
    starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdde8ff,
    size: 0.7,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.85,
    fog: false
  });
  scene.add(new THREE.Points(starGeo, starMat));

  // Cool moonlight fill (gentle so shadows stay moody)
  const moonLight = new THREE.DirectionalLight(0x88a8e0, 0.65);
  moonLight.position.copy(moonDir.clone().multiplyScalar(80));
  scene.add(moonLight);

  const nightAmbient = new THREE.HemisphereLight(0x2c4166, 0x16120e, 0.55);
  scene.add(nightAmbient);

  // Low-lying volumetric ground mist
  const mistCanvas = document.createElement('canvas');
  mistCanvas.width = 256;
  mistCanvas.height = 256;
  const mctx = mistCanvas.getContext('2d');
  const mGrad = mctx.createRadialGradient(128, 128, 8, 128, 128, 128);
  mGrad.addColorStop(0, 'rgba(38, 56, 86, 0.28)');
  mGrad.addColorStop(0.55, 'rgba(24, 38, 62, 0.11)');
  mGrad.addColorStop(1, 'rgba(11, 18, 32, 0.0)');
  mctx.fillStyle = mGrad;
  mctx.fillRect(0, 0, 256, 256);
  const mistTex = new THREE.CanvasTexture(mistCanvas);

  const mistMat = new THREE.MeshBasicMaterial({
    map: mistTex,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide
  });

  const mistGeo = new THREE.PlaneGeometry(46, 46);
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(mistGeo, mistMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(
      (Math.random() - 0.5) * 160,
      0.28 + Math.random() * 0.45,
      (Math.random() - 0.5) * 160
    );
    scene.add(m);
  }

  // --------------------------------------------------
  // SHARED MATERIALS & PROCEDURAL TEXTURES
  // --------------------------------------------------

  const mat = (color, roughness = 0.9, metalness = 0) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness });

  const sandHex = ['#6f5e4d', '#7c6955', '#5e4e3f', '#87735d', '#544537'];
  const plaster = mat(0x7a6c5a, 0.92);
  const trim = mat(0x8e7f6b, 0.85);
  const dark = mat(0x1b1612, 0.96);
  const wood = mat(0x3b2a1c, 0.92);
  const oldWood = mat(0x281c13, 0.96);
  const teal = mat(0x194e52, 0.55, 0.15);
  const gold = mat(0x8c6d2f, 0.4, 0.55);
  const red = mat(0x5c241c, 0.88);
  const leaf = mat(0x1e3819, 0.85);
  const stone = mat(0x4b4640, 0.96);
  const sandbagMat = mat(0x6e604b, 0.98);
  const barrelMat = mat(0x3a2f2a, 0.75, 0.35);

  const litWindowMat = new THREE.MeshStandardMaterial({
    color: 0xffd082,
    emissive: 0xff9d33,
    emissiveIntensity: 1.35,
    roughness: 0.4
  });

  const lanternGlowMat = new THREE.MeshStandardMaterial({
    color: 0xffdd99,
    emissive: 0xff8c22,
    emissiveIntensity: 2.2
  });

  function createStuccoMaps(baseHex) {
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = 128;
    colorCanvas.height = 128;
    const cctx = colorCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = 128;
    bumpCanvas.height = 128;
    const bctx = bumpCanvas.getContext('2d');

    cctx.fillStyle = baseHex;
    cctx.fillRect(0, 0, 128, 128);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, 128, 128);

    for (let i = 0; i < 900; i++) {
      const x = Math.random() * 128;
      const y = Math.random() * 128;
      const s = Math.random() * 3 + 1;
      const bright = Math.random() > 0.5;
      cctx.fillStyle = bright ? 'rgba(200,210,230,0.06)' : 'rgba(10,12,18,0.12)';
      cctx.fillRect(x, y, s, s);
      bctx.fillStyle = bright ? 'rgba(210,210,210,0.25)' : 'rgba(50,50,50,0.25)';
      bctx.fillRect(x, y, s, s);
    }

    const map = new THREE.CanvasTexture(colorCanvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.colorSpace = THREE.SRGBColorSpace;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    return { map, bumpMap };
  }

  // Procedural stone/paving tile texture generator
  function createTileMaps({
    baseColor = [62, 56, 49],
    groutColor = '#1c1814',
    cols = 4,
    rows = 4,
    grout = 4,
    stagger = true,
    repeatX = 1,
    repeatY = 1
  }) {
    const size = 256;
    const colorCanvas = document.createElement('canvas');
    colorCanvas.width = size;
    colorCanvas.height = size;
    const cctx = colorCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d');

    // Dark recessed grout base
    cctx.fillStyle = groutColor;
    cctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#202020';
    bctx.fillRect(0, 0, size, size);

    const tileW = size / cols;
    const tileH = size / rows;

    for (let r = 0; r < rows; r++) {
      const offsetX = stagger && r % 2 === 1 ? tileW * 0.5 : 0;
      for (let c = -1; c <= cols; c++) {
        const x = c * tileW + offsetX + grout * 0.5;
        const y = r * tileH + grout * 0.5;
        const w = tileW - grout;
        const h = tileH - grout;

        // Slight per-tile shade variation
        const delta = Math.floor((Math.random() - 0.5) * 26);
        const rr = Math.min(255, Math.max(0, baseColor[0] + delta));
        const gg = Math.min(255, Math.max(0, baseColor[1] + delta));
        const bb = Math.min(255, Math.max(0, baseColor[2] + delta));
        cctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        cctx.fillRect(x, y, w, h);

        // Raised tile face in bump map
        const bumpVal = Math.min(255, Math.max(120, 200 + delta));
        bctx.fillStyle = `rgb(${bumpVal},${bumpVal},${bumpVal})`;
        bctx.fillRect(x, y, w, h);

        // Subtle inner bevel highlight
        cctx.strokeStyle = 'rgba(255,245,225,0.08)';
        cctx.lineWidth = 1.5;
        cctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
      }
    }

    // Fine stone grain across tiles
    for (let i = 0; i < 1600; i++) {
      const px = Math.random() * size;
      const py = Math.random() * size;
      const ps = Math.random() * 2 + 1;
      const light = Math.random() > 0.5;
      cctx.fillStyle = light ? 'rgba(220,225,240,0.05)' : 'rgba(10,10,14,0.08)';
      cctx.fillRect(px, py, ps, ps);
    }

    const map = new THREE.CanvasTexture(colorCanvas);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeatX, repeatY);
    map.colorSpace = THREE.SRGBColorSpace;

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(repeatX, repeatY);

    return { map, bumpMap };
  }

  const wallMaterials = sandHex.map(hex => {
    const { map, bumpMap } = createStuccoMaps(hex);
    return new THREE.MeshStandardMaterial({
      map,
      bumpMap,
      bumpScale: 0.04,
      roughness: 0.96
    });
  });

  // Tiled ground for courtyards / outer floor
  const outerTileMaps = createTileMaps({
    baseColor: [48, 44, 39],
    groutColor: '#151210',
    cols: 4,
    rows: 4,
    grout: 5,
    stagger: false,
    repeatX: 70,
    repeatY: 70
  });
  const outerTileMat = new THREE.MeshStandardMaterial({
    map: outerTileMaps.map,
    bumpMap: outerTileMaps.bumpMap,
    bumpScale: 0.09,
    roughness: 0.72,
    metalness: 0.08
  });

  // Staggered stone paving tiles for roads & avenues
  const roadTileMaps = createTileMaps({
    baseColor: [74, 65, 56],
    groutColor: '#1d1915',
    cols: 4,
    rows: 6,
    grout: 5,
    stagger: true,
    repeatX: 4,
    repeatY: 42
  });
  const roadMat = new THREE.MeshStandardMaterial({
    map: roadTileMaps.map,
    bumpMap: roadTileMaps.bumpMap,
    bumpScale: 0.11,
    roughness: 0.68,
    metalness: 0.1
  });

  // Cross-street tiles (rotated repeat proportions)
  const crossTileMaps = createTileMaps({
    baseColor: [72, 63, 54],
    groutColor: '#1d1915',
    cols: 6,
    rows: 4,
    grout: 5,
    stagger: true,
    repeatX: 42,
    repeatY: 3
  });
  const crossRoadMat = new THREE.MeshStandardMaterial({
    map: crossTileMaps.map,
    bumpMap: crossTileMaps.bumpMap,
    bumpScale: 0.11,
    roughness: 0.68,
    metalness: 0.1
  });

  // Shared geometries for fast rendering
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
  const domeGeo = new THREE.SphereGeometry(1, 12, 8);
  const winGeo = new THREE.PlaneGeometry(0.95, 1.3);

  function addMesh(geo, material, sx, sy, sz, x, y, z, parent = scene, cast = true) {
    const m = new THREE.Mesh(geo, material);
    m.scale.set(sx, sy, sz);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  function registerSolid(o) {
    solids.push(o);
    o.updateWorldMatrix(true, false);
    colliders.push(new THREE.Box3().setFromObject(o));
    return o;
  }

  // --------------------------------------------------
  // EXPANDED TILED GROUND & ROAD NETWORK
  // --------------------------------------------------

  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    outerTileMat
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = 0.005;
  outerGround.receiveShadow = true;
  scene.add(outerGround);

  // Main North-South Boulevard
  addMesh(boxGeo, roadMat, 18, 0.04, 210, 0, 0.015, 0, scene, false);
  // Main East-West Boulevard
  addMesh(boxGeo, crossRoadMat, 210, 0.04, 16, 0, 0.016, 0, scene, false);
  // Secondary cross streets
  for (const offset of [-52, -26, 26, 52]) {
    addMesh(boxGeo, crossRoadMat, 190, 0.03, 9, 0, 0.01, offset, scene, false);
    addMesh(boxGeo, roadMat, 9, 0.03, 190, offset, 0.01, 0, scene, false);
  }

  // --------------------------------------------------
  // BUILDING GENERATOR (120+ BUILDINGS)
  // --------------------------------------------------

  function buildHouse(x, z, rot, w, h, d, idx, detailed = false) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    scene.add(g);

    const wallMat = wallMaterials[idx % wallMaterials.length];
    const body = addMesh(boxGeo, wallMat, w, h, d, 0, h / 2, 0, g, detailed);
    registerSolid(body);

    // Roof rim & parapet
    addMesh(boxGeo, trim, w + 0.35, 0.25, d + 0.35, 0, h + 0.05, 0, g, false);
    addMesh(boxGeo, plaster, w + 0.2, 0.35, 0.22, 0, h + 0.3, d / 2 - 0.1, g, false);
    addMesh(boxGeo, plaster, w + 0.2, 0.35, 0.22, 0, h + 0.3, -d / 2 + 0.1, g, false);

    // Front door recess
    addMesh(boxGeo, wood, 1.5, 2.3, 0.14, 0, 1.15, d / 2 + 0.03, g, false);

    // Lit or dark windows on front facade
    const winCount = Math.max(2, Math.floor(w / 2.2));
    for (let k = 0; k < winCount; k++) {
      const wx = -((winCount - 1) * 1.5) / 2 + k * 1.5;
      const isLit = (idx * 7 + k * 13) % 5 === 0 || (idx + k) % 4 === 0;
      const wMat = isLit ? litWindowMat : dark;
      addMesh(winGeo, wMat, 0.85, 1.15, 1, wx, h - 1.55, d / 2 + 0.06, g, false);
      if (h >= 6.5) {
        const lowerLit = (idx * 3 + k * 5) % 4 === 0;
        addMesh(winGeo, lowerLit ? litWindowMat : dark, 0.85, 1.1, 1, wx, h - 3.6, d / 2 + 0.06, g, false);
      }
    }

    // Domes on select buildings
    if (detailed && idx % 3 === 1) {
      addMesh(domeGeo, idx % 2 === 0 ? teal : trim, 1.25, 1.05, 1.25, 0, h + 0.45, 0, g, false);
      addMesh(cylGeo, gold, 0.06, 0.65, 0.06, 0, h + 1.65, 0, g, false);
    }

    // Balcony on select hero buildings
    if (detailed && idx % 4 === 0) {
      addMesh(boxGeo, wood, 1.6, 0.14, 0.8, 0, h - 2.2, d / 2 + 0.4, g, false);
      addMesh(boxGeo, oldWood, 1.6, 0.65, 0.08, 0, h - 1.85, d / 2 + 0.78, g, false);
    }
  }

  let buildingCount = 0;

  // Inner Hero Avenue (detailed)
  for (let z = -34; z <= 34; z += 8.5) {
    if (Math.abs(z) < 9) continue; // keep East-West avenue open
    buildHouse(-14.5, z, Math.PI / 2, 6.8, 4.8 + (buildingCount % 3) * 1.4, 5.2, buildingCount++, true);
    buildHouse(14.5, z, -Math.PI / 2, 6.8, 5.2 + (buildingCount % 3) * 1.2, 5.2, buildingCount++, true);
  }

  // Outer City Grid Districts (brings total well past 100 buildings)
  const blockCenters = [-78, -64, -39, -18, 18, 39, 64, 78];
  for (const bx of blockCenters) {
    for (const bz of blockCenters) {
      // Keep main central combat crossroads open
      if (Math.abs(bx) < 20 && Math.abs(bz) < 40) continue;
      // Leave roads clear
      if (Math.abs(bx) < 12 || Math.abs(bz) < 12) continue;

      const jitterX = ((buildingCount * 17) % 5) - 2;
      const jitterZ = ((buildingCount * 23) % 5) - 2;
      const w = 6.2 + (buildingCount % 4) * 1.1;
      const d = 5.4 + ((buildingCount + 2) % 3) * 1.0;
      const h = 4.2 + (buildingCount % 5) * 1.6;
      const rot = (Math.floor(buildingCount) % 4) * (Math.PI / 2);

      buildHouse(bx + jitterX, bz + jitterZ, rot, w, h, d, buildingCount++, false);

      // Add a tight neighboring structure on alternating blocks for dense skyline
      if (buildingCount % 2 === 0) {
        buildHouse(
          bx + (jitterX > 0 ? -5.8 : 5.8),
          bz + (jitterZ > 0 ? -4.8 : 4.8),
          (rot + Math.PI / 2) % (Math.PI * 2),
          5.2,
          4.0 + (buildingCount % 4) * 1.3,
          4.8,
          buildingCount++,
          false
        );
      }
    }
  }

  // --------------------------------------------------
  // 4 SKYLINE MINARETS (Night Landmarks)
  // --------------------------------------------------

  for (const [x, z] of [[-32, 42], [32, 42], [-32, -42], [32, -42]]) {
    const shaft = addMesh(cylGeo, sandHex[2] ? wallMaterials[2] : stone, 1.4, 18, 1.4, x, 9, z, scene, true);
    registerSolid(shaft);
    addMesh(cylGeo, trim, 1.9, 0.45, 1.9, x, 14.5, z, scene, false);
    addMesh(cylGeo, wallMaterials[0], 1.0, 3.8, 1.0, x, 19.2, z, scene, false);
    addMesh(domeGeo, teal, 1.3, 1.25, 1.3, x, 21.5, z, scene, false);
    // Warm beacon glow on top
    addMesh(domeGeo, lanternGlowMat, 0.25, 0.25, 0.25, x, 23.2, z, scene, false);
  }

  // --------------------------------------------------
  // TACTICAL COVER (Sandbags, Stone Walls, Crates, Barrels, Stalls)
  // --------------------------------------------------

  function sandbagBarricade(x, z, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);

    const wall = addMesh(boxGeo, sandbagMat, 3.2, 1.05, 0.75, 0, 0.52, 0, g, true);
    registerSolid(wall);
    // Top stacked sandbag ridge
    for (let i = -1; i <= 1; i++) {
      addMesh(boxGeo, plaster, 0.92, 0.28, 0.62, i * 1.02, 1.12, 0, g, false);
    }
  }

  function stoneWallCover(x, z, length = 4.5, rotY = 0) {
    const w = addMesh(boxGeo, stone, length, 1.35, 0.55, x, 0.675, z, scene, true);
    w.rotation.y = rotY;
    registerSolid(w);
  }

  function crateCluster(x, z) {
    const c1 = addMesh(boxGeo, wood, 1.15, 1.15, 1.15, x, 0.575, z, scene, true);
    registerSolid(c1);
    const c2 = addMesh(boxGeo, oldWood, 0.9, 0.9, 0.9, x + 0.95, 0.45, z + 0.25, scene, true);
    registerSolid(c2);
    // Stacked top crate
    addMesh(boxGeo, wood, 0.85, 0.85, 0.85, x + 0.1, 1.55, z, scene, true);
  }

  function barrelPair(x, z) {
    const b1 = addMesh(cylGeo, barrelMat, 0.34, 1.05, 0.34, x, 0.525, z, scene, true);
    registerSolid(b1);
    addMesh(cylGeo, red, 0.34, 1.05, 0.34, x + 0.75, 0.525, z + 0.2, scene, true);
  }

  function marketStall(x, z, canopyMat, rotY = 0) {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);

    const counter = addMesh(boxGeo, wood, 2.8, 0.95, 1.25, 0, 0.475, 0, g, true);
    registerSolid(counter);

    for (const dx of [-1.3, 1.3]) {
      for (const dz of [-0.6, 0.6]) {
        addMesh(cylGeo, oldWood, 0.05, 2.6, 0.05, dx, 1.3, dz, g, false);
      }
    }
    const roof = addMesh(boxGeo, canopyMat, 3.2, 0.12, 2.1, 0, 2.6, 0, g, false);
    roof.rotation.x = 0.08;
  }

  // Place cover along the central avenue (leaving (0,0,0) spawn clear)
  [
    [-4.8, 9, 0.15], [4.8, 13, -0.15], [-5.2, 22, 0.2], [5.2, 27, -0.1],
    [-4.5, -11, -0.2], [4.5, -16, 0.18], [-14, 4, Math.PI / 2], [14, -4, Math.PI / 2],
    [-22, 18, 0], [22, 18, 0], [-22, -18, 0], [22, -18, 0]
  ].forEach(([x, z, r]) => sandbagBarricade(x, z, r));

  [
    [-7.5, 15, 4.2, 0], [7.5, -9, 4.5, 0], [-20, 0, 4.0, Math.PI / 2], [20, 0, 4.0, Math.PI / 2],
    [0, 32, 5.5, 0], [0, -32, 5.5, 0]
  ].forEach(([x, z, len, r]) => stoneWallCover(x, z, len, r));

  [
    [-6.5, 5], [6.5, 8], [-7.5, 29], [7.5, 21], [-6.5, -21], [6.5, -25],
    [-19, 10], [19, 12], [-19, -12], [19, -10]
  ].forEach(([x, z]) => crateCluster(x, z));

  [
    [-3.5, 18], [3.8, 20], [-4.2, -19], [4.0, -7], [-11, 28], [11, -28]
  ].forEach(([x, z]) => barrelPair(x, z));

  marketStall(-9.5, 11, red, Math.PI / 2);
  marketStall(9.5, 16, teal, -Math.PI / 2);
  marketStall(-9.5, -13, gold, Math.PI / 2);
  marketStall(9.5, -14, red, -Math.PI / 2);

  // Central courtyard fountain
  const fBase = addMesh(cylGeo, trim, 1.9, 0.7, 1.9, 8.5, 0.35, -3.5, scene, true);
  registerSolid(fBase);
  addMesh(cylGeo, teal, 1.55, 0.08, 1.55, 8.5, 0.72, -3.5, scene, false);
  addMesh(cylGeo, plaster, 0.22, 1.5, 0.22, 8.5, 1.25, -3.5, scene, false);

  // --------------------------------------------------
  // PALM TREES (60+ across avenues & outer city)
  // --------------------------------------------------

  const frondGeo = new THREE.BoxGeometry(0.42, 0.08, 3.1);

  function addPalm(x, z, scale = 1) {
    const trunk = addMesh(
      cylGeo,
      wood,
      0.22 * scale,
      5.4 * scale,
      0.28 * scale,
      x,
      2.7 * scale,
      z,
      scene,
      false
    );
    trunk.rotation.z = ((x + z) % 5 - 2) * 0.03;
    registerSolid(trunk);

    const crown = new THREE.Group();
    crown.position.set(x, 5.3 * scale, z);
    scene.add(crown);

    for (let k = 0; k < 7; k++) {
      const f = new THREE.Mesh(frondGeo, leaf);
      const angle = (k / 7) * Math.PI * 2;
      f.scale.setScalar(scale);
      f.position.set(Math.sin(angle) * 1.25 * scale, -0.15 * scale, Math.cos(angle) * 1.25 * scale);
      f.rotation.order = 'YXZ';
      f.rotation.y = angle;
      f.rotation.x = 0.32;
      crown.add(f);
    }
  }

  // Avenue palms
  for (let z = -44; z <= 44; z += 11) {
    if (Math.abs(z) < 8) continue;
    addPalm(-9.8, z, 0.95 + (Math.abs(z) % 3) * 0.12);
    addPalm(9.8, z + 3, 1.0 + (Math.abs(z) % 2) * 0.15);
  }
  for (let x = -48; x <= 48; x += 12) {
    if (Math.abs(x) < 14) continue;
    addPalm(x, -9.2, 1.05);
    addPalm(x + 4, 9.2, 0.98);
  }

  // Outer desert & courtyard palms
  for (let i = 0; i < 36; i++) {
    const angle = (i / 36) * Math.PI * 2;
    const radius = 50 + (i % 5) * 11;
    const px = Math.cos(angle) * radius;
    const pz = Math.sin(angle) * radius;
    addPalm(px, pz, 0.9 + (i % 4) * 0.15);
  }

  // --------------------------------------------------
  // STREET LANTERNS (Warm pools of night light)
  // --------------------------------------------------

  const lanternPositions = [
    [-8.5, 4.2, 12],
    [8.5, 4.2, 16],
    [-8.5, 4.2, -12],
    [8.5, 4.2, -16],
    [-26, 4.2, 0],
    [26, 4.2, 0]
  ];

  // Posts + glowing bulbs + 6 real point lights (keeps mobile FPS fast)
  for (const [lx, ly, lz] of lanternPositions) {
    addMesh(cylGeo, dark, 0.08, ly, 0.08, lx, ly / 2, lz, scene, false);
    addMesh(boxGeo, gold, 0.34, 0.45, 0.34, lx, ly + 0.15, lz, scene, false);
    addMesh(boxGeo, lanternGlowMat, 0.24, 0.32, 0.24, lx, ly + 0.15, lz, scene, false);

    const pt = new THREE.PointLight(0xff9d42, 3.2, 18, 1.6);
    pt.position.set(lx, ly + 0.2, lz);
    scene.add(pt);
  }

  // Additional emissive-only boulevard lanterns (no GPU light cost)
  for (let z = -40; z <= 40; z += 16) {
    if (Math.abs(z) < 18) continue;
    for (const side of [-8.5, 8.5]) {
      addMesh(cylGeo, dark, 0.07, 4.0, 0.07, side, 2.0, z, scene, false);
      addMesh(boxGeo, lanternGlowMat, 0.25, 0.32, 0.25, side, 4.15, z, scene, false);
    }
  }

  // --------------------------------------------------
  // OUTER FORTRESS PERIMETER WALL
  // --------------------------------------------------

  const wallHeight = 5.5;
  const bound = 98;
  registerSolid(addMesh(boxGeo, stone, bound * 2, wallHeight, 2.5, 0, wallHeight / 2, -bound, scene, false));
  registerSolid(addMesh(boxGeo, stone, bound * 2, wallHeight, 2.5, 0, wallHeight / 2, bound, scene, false));
  registerSolid(addMesh(boxGeo, stone, 2.5, wallHeight, bound * 2, -bound, wallHeight / 2, 0, scene, false));
  registerSolid(addMesh(boxGeo, stone, 2.5, wallHeight, bound * 2, bound, wallHeight / 2, 0, scene, false));

  return { solids, colliders };
}