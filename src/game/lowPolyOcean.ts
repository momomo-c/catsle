import * as THREE from 'three';
import { ISLAND_PALETTE } from './palette';

export interface LowPolyOceanHandle {
  group: THREE.Group;
  update: (elapsed: number) => void;
  setThemeColors: (shallow: THREE.Color, deep: THREE.Color, bioGlow: number) => void;
  updateShoreData: (data: Uint8Array) => void;
  dispose: () => void;
}

interface FishSchool {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
  radius: number;
  speed: number;
  phase: number;
}

/**
 * Creates a clear, translucent pastel mint-turquoise low-poly ocean:
 * - Shallow turquoise (#A3E3D7) -> Calm emerald blue (#66BDBE)
 * - Gentle low-poly waves with matte pastel sheen (no harsh mirror glare)
 * - Thin white shoreline foam hugging the smooth island coastline
 * - Small pixel-crisp sun sparkles on wave crests
 * - Faint low-poly fish shadows swimming lazily in shallow water
 */
export function createLowPolyOcean(
  shoreTextureData: Uint8Array,
  shoreTextureSize: number,
  worldSpan: number,
): LowPolyOceanHandle {
  const group = new THREE.Group();

  const shoreMap = new THREE.DataTexture(
    shoreTextureData,
    shoreTextureSize,
    shoreTextureSize,
    THREE.RGBAFormat,
  );
  shoreMap.minFilter = THREE.LinearFilter;
  shoreMap.magFilter = THREE.LinearFilter;
  shoreMap.wrapS = THREE.ClampToEdgeWrapping;
  shoreMap.wrapT = THREE.ClampToEdgeWrapping;
  shoreMap.needsUpdate = true;

  // Low-poly wave grid (large enough to blend seamlessly into horizon fog)
  const oceanGeo = new THREE.PlaneGeometry(240, 240, 120, 120);
  oceanGeo.rotateX(-Math.PI / 2);

  const uniforms = {
    uTime: { value: 0 },
    uShoreMap: { value: shoreMap },
    uWorldSpan: { value: worldSpan },
    uHalfSpan: { value: worldSpan * 0.5 },
    uShallowColor: { value: new THREE.Color(ISLAND_PALETTE.shallowSea) },
    uDeepColor: { value: new THREE.Color(ISLAND_PALETTE.deepSea) },
    uFoamColor: { value: new THREE.Color('#FFFDF7') },
    uBioGlow: { value: 0.0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: ISLAND_PALETTE.shallowSea,
    roughness: 0.55,
    metalness: 0.0,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uShoreMap = uniforms.uShoreMap;
    shader.uniforms.uWorldSpan = uniforms.uWorldSpan;
    shader.uniforms.uHalfSpan = uniforms.uHalfSpan;
    shader.uniforms.uShallowColor = uniforms.uShallowColor;
    shader.uniforms.uDeepColor = uniforms.uDeepColor;
    shader.uniforms.uFoamColor = uniforms.uFoamColor;
    shader.uniforms.uBioGlow = uniforms.uBioGlow;

    shader.vertexShader =
      `
      uniform float uTime;
      varying vec3 vOceanWorldPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec4 wPosPre = modelMatrix * vec4(transformed, 1.0);
      float w1 = sin(wPosPre.x * 0.36 + uTime * 0.95) * cos(wPosPre.z * 0.32 + uTime * 0.78);
      float w2 = sin((wPosPre.x - wPosPre.z) * 0.55 + uTime * 1.15);
      transformed.y += w1 * 0.042 + w2 * 0.018;
      vOceanWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      `,
    );

    shader.fragmentShader =
      `
      uniform float uTime;
      uniform sampler2D uShoreMap;
      uniform float uWorldSpan;
      uniform float uHalfSpan;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform float uBioGlow;
      varying vec3 vOceanWorldPos;

      float oHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float oNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(oHash(i + vec2(0.0, 0.0)), oHash(i + vec2(1.0, 0.0)), u.x),
          mix(oHash(i + vec2(0.0, 1.0)), oHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec2 shoreUv = (vOceanWorldPos.xz + vec2(uHalfSpan)) / uWorldSpan;
      float inBounds = step(0.0, shoreUv.x) * step(shoreUv.x, 1.0) * step(0.0, shoreUv.y) * step(shoreUv.y, 1.0);
      vec4 sData = texture2D(uShoreMap, clamp(shoreUv, 0.0, 1.0));
      float shoreProx = sData.r * inBounds;
      float depthFactor = mix(1.0, sData.g, inBounds);

      // Pastel mint shallow -> calm emerald-blue deep water
      vec3 seaCol = mix(uShallowColor, uDeepColor, smoothstep(0.05, 0.72, depthFactor));

      // Gentle stylized wave highlight bands
      float ripple = oNoise(vOceanWorldPos.xz * 0.45 + vec2(uTime * 0.14, uTime * 0.10));
      seaCol += vec3(0.035, 0.055, 0.05) * smoothstep(0.6, 0.85, ripple);

      // Thin white foam line hugging the rounded shoreline
      float foamWave = sin(shoreProx * 32.0 + uTime * 1.85 + ripple * 2.2);
      float outerLine = smoothstep(0.86, 0.94, shoreProx) * smoothstep(0.35, 0.82, foamWave) * 0.55;
      float innerLine = smoothstep(0.925, 0.985, shoreProx + (ripple - 0.5) * 0.035);
      float foam = clamp(max(innerLine, outerLine), 0.0, 1.0);

      diffuseColor.rgb = mix(seaCol, uFoamColor, foam);
      diffuseColor.a = mix(mix(0.54, 0.90, smoothstep(0.0, 0.65, depthFactor)), 0.96, foam);
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      // Small pixel-crisp sun sparkles & optional bioluminescent night glow
      vec2 sparkGrid = floor(vOceanWorldPos.xz * 3.2);
      float sparkSeed = oHash(sparkGrid);
      float glintPulse = sin(uTime * 2.4 + sparkSeed * 25.0) * 0.5 + 0.5;
      float spark = step(0.968, sparkSeed) * smoothstep(0.72, 0.95, glintPulse);
      totalEmissiveRadiance += vec3(1.0, 0.98, 0.92) * spark * 0.48;
      float bioWave = sin(vOceanWorldPos.x * 0.4 + uTime * 1.4) * cos(vOceanWorldPos.z * 0.4 - uTime * 1.1) * 0.5 + 0.5;
      totalEmissiveRadiance += vec3(0.32, 0.92, 0.88) * uBioGlow * (0.28 + bioWave * 0.42 + shoreProx * 0.45);
      `,
    );
  };

  const oceanMesh = new THREE.Mesh(oceanGeo, material);
  oceanMesh.position.y = 0.08;
  oceanMesh.receiveShadow = true;
  oceanMesh.renderOrder = 2;
  group.add(oceanMesh);

  // Faint swimming fish shadows beneath translucent shallow water
  const fishGeo = new THREE.ConeGeometry(0.11, 0.36, 4);
  fishGeo.rotateX(Math.PI / 2);
  fishGeo.scale(0.65, 0.35, 1.0);
  const fishMat = new THREE.MeshBasicMaterial({
    color: '#468E8F',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  const schools: FishSchool[] = [];
  const schoolConfigs = [
    { cx: 10.2, cz: 7.5, r: 1.4, speed: 0.42 },
    { cx: -10.5, cz: 8.8, r: 1.6, speed: -0.36 },
    { cx: 12.2, cz: -3.2, r: 1.3, speed: 0.38 },
  ];

  for (let s = 0; s < schoolConfigs.length; s++) {
    const cfg = schoolConfigs[s];
    const sg = new THREE.Group();
    for (let f = 0; f < 3; f++) {
      const fish = new THREE.Mesh(fishGeo, fishMat);
      fish.position.set((f - 1) * 0.28, -0.22, f * 0.24);
      fish.renderOrder = 1;
      sg.add(fish);
    }
    group.add(sg);
    schools.push({
      group: sg,
      centerX: cfg.cx,
      centerZ: cfg.cz,
      radius: cfg.r,
      speed: cfg.speed,
      phase: s * 2.1,
    });
  }

  return {
    group,
    update(elapsed: number) {
      uniforms.uTime.value = elapsed;
      for (const sc of schools) {
        const a = elapsed * sc.speed + sc.phase;
        const x = sc.centerX + Math.cos(a) * sc.radius;
        const z = sc.centerZ + Math.sin(a) * sc.radius;
        sc.group.position.set(x, 0, z);
        const heading = a + (sc.speed > 0 ? Math.PI / 2 : -Math.PI / 2);
        sc.group.rotation.y = -heading + Math.PI / 2;
      }
    },
    setThemeColors(shallow: THREE.Color, deep: THREE.Color, bioGlow: number) {
      uniforms.uShallowColor.value.copy(shallow);
      uniforms.uDeepColor.value.copy(deep);
      uniforms.uBioGlow.value = bioGlow;
    },
    updateShoreData(data: Uint8Array) {
      shoreTextureData.set(data);
      shoreMap.needsUpdate = true;
    },
    dispose() {
      oceanGeo.dispose();
      material.dispose();
      shoreMap.dispose();
      fishGeo.dispose();
      fishMat.dispose();
    },
  };
}
