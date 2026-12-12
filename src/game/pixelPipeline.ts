import * as THREE from 'three';
import type { GraphicsSettings } from './palette';

/**
 * Low-resolution WebGLRenderTarget + NearestFilter upscaling composite pass
 * with 4x4 Bayer Matrix ordered dithering aligned to the low-res pixel grid.
 */
export class PixelRenderPipeline {
  private renderer: THREE.WebGLRenderer;
  private isSoftwareGl: boolean;
  private renderTarget: THREE.WebGLRenderTarget;
  private quadScene: THREE.Scene;
  private quadCamera: THREE.OrthographicCamera;
  private quadMesh: THREE.Mesh;
  private compositeMaterial: THREE.ShaderMaterial;

  private lowResWidth = 960;
  private lowResHeight = 540;
  private cssWidth = 1920;
  private cssHeight = 1080;
  private currentAntialias = false;
  private currentScale = 0.5;

  constructor(
    renderer: THREE.WebGLRenderer,
    cssWidth: number,
    cssHeight: number,
    settings: GraphicsSettings,
    isSoftwareGl: boolean,
  ) {
    this.renderer = renderer;
    this.isSoftwareGl = isSoftwareGl;
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
    this.currentScale = settings.resolutionScale;
    this.currentAntialias = settings.antialiasing;

    this.computeLowResDimensions();
    this.renderTarget = this.createTarget(this.lowResWidth, this.lowResHeight, this.currentAntialias);

    this.compositeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uLowResSize: { value: new THREE.Vector2(this.lowResWidth, this.lowResHeight) },
        uDitheringEnabled: { value: settings.ditheringEnabled ? 1.0 : 0.0 },
        uDitherStrength: { value: settings.ditherStrength },
        uQuantizeSteps: { value: settings.quantizeSteps },
        uSaturation: { value: settings.saturation },
        uBrightness: { value: settings.brightness },
        uContrast: { value: settings.contrast },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uLowResSize;
        uniform float uDitheringEnabled;
        uniform float uDitherStrength;
        uniform float uQuantizeSteps;
        uniform float uSaturation;
        uniform float uBrightness;
        uniform float uContrast;
        varying vec2 vUv;

        // Static 4x4 Bayer ordered dithering matrix normalized to [-0.5, +0.5]
        float bayer4x4(vec2 pixelCoord) {
          int x = int(mod(pixelCoord.x, 4.0));
          int y = int(mod(pixelCoord.y, 4.0));
          int idx = y * 4 + x;
          float m = 0.0;
          if (idx == 0) m = 0.0;
          else if (idx == 1) m = 8.0;
          else if (idx == 2) m = 2.0;
          else if (idx == 3) m = 10.0;
          else if (idx == 4) m = 12.0;
          else if (idx == 5) m = 4.0;
          else if (idx == 6) m = 14.0;
          else if (idx == 7) m = 6.0;
          else if (idx == 8) m = 3.0;
          else if (idx == 9) m = 11.0;
          else if (idx == 10) m = 1.0;
          else if (idx == 11) m = 9.0;
          else if (idx == 12) m = 15.0;
          else if (idx == 13) m = 7.0;
          else if (idx == 14) m = 13.0;
          else m = 5.0;
          return (m / 16.0) - 0.5;
        }

        // Soft filmic pastel tone mapping (keeps milky brightness without harsh blowout)
        vec3 softPastelTonemap(vec3 c) {
          c = max(c, vec3(0.0));
          return c / (c + vec3(0.85)) * 1.15;
        }

        vec3 linearToSrgb(vec3 c) {
          vec3 lo = c * 12.92;
          vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
          return mix(lo, hi, step(vec3(0.0031308), c));
        }

        void main() {
          // Snap sampling strictly to low-res texel center so pixels remain razor-sharp
          vec2 lowCoord = floor(vUv * uLowResSize);
          vec2 snappedUv = (lowCoord + 0.5) / uLowResSize;
          vec3 col = texture2D(tDiffuse, snappedUv).rgb;

          // Linear -> pastel filmic -> sRGB
          col = softPastelTonemap(col);
          col = linearToSrgb(clamp(col, 0.0, 1.0));

          // Brightness, Contrast, Saturation adjustments
          col *= uBrightness;
          col = (col - 0.5) * uContrast + 0.5;
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(luma), col, uSaturation);
          col = clamp(col, 0.0, 1.0);

          // Subtle static 4x4 Bayer ordered dithering + quantization on the low-res pixel grid
          if (uDitheringEnabled > 0.5) {
            float steps = max(4.0, uQuantizeSteps);
            float threshold = bayer4x4(lowCoord);
            col += threshold * (uDitherStrength / steps);
            col = floor(clamp(col, 0.0, 1.0) * steps + 0.5) / steps;
          }

          gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this.quadScene = new THREE.Scene();
    this.quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMesh = new THREE.Mesh(quadGeo, this.compositeMaterial);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);
  }

  private computeLowResDimensions() {
    // Use CSS viewport dimensions directly (independent of devicePixelRatio)
    // so Retina/HiDPI displays never wash out the intended pixel staircase effect.
    this.lowResWidth = Math.max(64, Math.round(this.cssWidth * this.currentScale));
    this.lowResHeight = Math.max(64, Math.round(this.cssHeight * this.currentScale));
  }

  private createTarget(w: number, h: number, antialias: boolean): THREE.WebGLRenderTarget {
    const samples = antialias && !this.isSoftwareGl ? 4 : 0;
    const rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
      samples,
    });
    rt.texture.generateMipmaps = false;
    return rt;
  }

  public resize(cssWidth: number, cssHeight: number) {
    this.cssWidth = Math.max(1, cssWidth);
    this.cssHeight = Math.max(1, cssHeight);
    this.rebuildTargetIfNeeded();
  }

  public updateSettings(settings: GraphicsSettings) {
    this.currentScale = settings.resolutionScale;
    const needsRebuild =
      this.currentAntialias !== settings.antialiasing ||
      Math.max(64, Math.round(this.cssWidth * this.currentScale)) !== this.lowResWidth ||
      Math.max(64, Math.round(this.cssHeight * this.currentScale)) !== this.lowResHeight;

    this.currentAntialias = settings.antialiasing;

    if (needsRebuild) {
      this.rebuildTargetIfNeeded();
    }

    const u = this.compositeMaterial.uniforms;
    u.uDitheringEnabled.value = settings.ditheringEnabled ? 1.0 : 0.0;
    u.uDitherStrength.value = settings.ditherStrength;
    u.uQuantizeSteps.value = settings.quantizeSteps;
    u.uSaturation.value = settings.saturation;
    u.uBrightness.value = settings.brightness;
    u.uContrast.value = settings.contrast;
  }

  private rebuildTargetIfNeeded() {
    this.computeLowResDimensions();
    this.renderTarget.dispose();
    this.renderTarget = this.createTarget(this.lowResWidth, this.lowResHeight, this.currentAntialias);
    this.compositeMaterial.uniforms.tDiffuse.value = this.renderTarget.texture;
    this.compositeMaterial.uniforms.uLowResSize.value.set(this.lowResWidth, this.lowResHeight);
  }

  public getLowResSize(): { width: number; height: number } {
    return { width: this.lowResWidth, height: this.lowResHeight };
  }

  public render(scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.quadScene, this.quadCamera);
  }

  public dispose() {
    this.renderTarget.dispose();
    this.quadMesh.geometry.dispose();
    this.compositeMaterial.dispose();
  }
}
