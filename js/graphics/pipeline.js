import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

// Depth-based contact shading, a small highlight bloom and filmic output.
// The scene is rendered once. Low quality bypasses the post-processing pass.
const vertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const fragment = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform mat4 inverseProjection;
  uniform vec2 texel;
  uniform float projectionScale;
  uniform float aspect;
  uniform float aoStrength;
  uniform int samples;
  varying vec2 vUv;

  vec3 viewPoint(vec2 uv, float depth) {
    vec4 p = inverseProjection * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  vec3 pointAt(vec2 uv) { return viewPoint(uv, texture2D(tDepth, uv).x); }
  float randomPixel(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }
  float contactShade(vec2 uv, float depth) {
    vec3 p = viewPoint(uv, depth);
    float distanceFade = 1.0 - smoothstep(48.0, 105.0, -p.z);
    if (depth > 0.99999 || distanceFade < 0.01) return 1.0;
    vec3 dx1 = pointAt(uv + vec2(texel.x, 0.0)) - p;
    vec3 dx2 = p - pointAt(uv - vec2(texel.x, 0.0));
    vec3 dy1 = pointAt(uv + vec2(0.0, texel.y)) - p;
    vec3 dy2 = p - pointAt(uv - vec2(0.0, texel.y));
    vec3 dx = abs(dx1.z) < abs(dx2.z) ? dx1 : dx2;
    vec3 dy = abs(dy1.z) < abs(dy2.z) ? dy1 : dy2;
    vec3 n = cross(dx, dy);
    float nl = length(n);
    if (nl < 0.0000001) return 1.0;
    n /= nl;
    if (dot(n, -p) < 0.0) n = -n;
    float rotation = randomPixel(gl_FragCoord.xy) * 6.2831853;
    float occ = 0.0;
    for (int i = 0; i < 12; i++) {
      if (i >= samples) break;
      float fi = float(i) + 0.5;
      float radius = (i < 6 ? 0.85 : 2.15);
      float r = sqrt(fract(fi / 6.0));
      float a = rotation + fi * 2.39996323;
      float pixels = projectionScale * radius / max(0.4, -p.z);
      vec2 offset = vec2(cos(a) / aspect, sin(a)) * pixels * r;
      vec2 qUV = clamp(uv + offset, texel, 1.0 - texel);
      float qDepth = texture2D(tDepth, qUV).x;
      vec3 v = viewPoint(qUV, qDepth) - p;
      float len = length(v);
      float facing = max(0.0, dot(n, v) / max(0.001, len) - 0.08);
      occ += facing * (1.0 - smoothstep(radius * 0.12, radius, len));
    }
    return 1.0 - min(0.48, occ * (2.5 / float(samples)) * aoStrength * distanceFade);
  }
  vec3 bright(vec2 uv) {
    vec3 c = texture2D(tColor, uv).rgb;
    float l = max(max(c.r, c.g), c.b);
    return c * smoothstep(1.05, 2.1, l);
  }
  void main() {
    vec3 color = texture2D(tColor, vUv).rgb;
    float depth = texture2D(tDepth, vUv).x;
    color *= contactShade(vUv, depth);
    vec2 b = texel * 4.0;
    vec3 bloom = bright(vUv + vec2(b.x, 0.0)) + bright(vUv - vec2(b.x, 0.0))
      + bright(vUv + vec2(0.0, b.y)) + bright(vUv - vec2(0.0, b.y));
    color += bloom * 0.018;
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(luma), color, 1.035);
    gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class RenderPipeline {
  constructor(renderer) {
    this.renderer = renderer;
    this.mode = 'high';
    this.target = null;
    this.size = new T.Vector2();
    this.screenScene = new T.Scene();
    this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new T.ShaderMaterial({
      uniforms: {
        tColor: { value: null }, tDepth: { value: null },
        inverseProjection: { value: new T.Matrix4() },
        texel: { value: new T.Vector2(1, 1) },
        projectionScale: { value: 1 }, aspect: { value: 1 },
        aoStrength: { value: 1.05 }, samples: { value: 8 },
      },
      vertexShader: vertex, fragmentShader: fragment,
      depthTest: false, depthWrite: false,
    });
    this.screenScene.add(new T.Mesh(new T.PlaneGeometry(2, 2), this.material));
    renderer.info.autoReset = false;
  }

  setQuality(mode) {
    if (this.mode !== mode) { this.mode = mode; this.disposeTarget(); }
    this.material.uniforms.samples.value = mode === 'hd' ? 12 : 8;
    this.material.uniforms.aoStrength.value = mode === 'hd' ? 1.12 : 1.0;
    this.resize();
  }

  disposeTarget() {
    if (!this.target) return;
    this.target.depthTexture?.dispose();
    this.target.dispose();
    this.target = null;
  }

  resize() {
    this.renderer.getDrawingBufferSize(this.size);
    const w = Math.max(1, Math.floor(this.size.x)), h = Math.max(1, Math.floor(this.size.y));
    if (this.mode === 'low') { this.disposeTarget(); return; }
    if (this.target?.width === w && this.target?.height === h) return;
    this.disposeTarget();
    const hdr = this.renderer.extensions.has('EXT_color_buffer_float');
    const target = new T.WebGLRenderTarget(w, h, {
      type: hdr ? T.HalfFloatType : T.UnsignedByteType,
      format: T.RGBAFormat, minFilter: T.LinearFilter, magFilter: T.LinearFilter,
      depthBuffer: true, stencilBuffer: false,
    });
    target.texture.colorSpace = T.LinearSRGBColorSpace;
    target.texture.generateMipmaps = false;
    target.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType);
    target.depthTexture.format = T.DepthFormat;
    target.samples = Math.min(this.renderer.capabilities.maxSamples || 0, this.mode === 'hd' ? 4 : 2);
    this.target = target;
    const u = this.material.uniforms;
    u.tColor.value = target.texture; u.tDepth.value = target.depthTexture;
    u.texel.value.set(1 / w, 1 / h); u.aspect.value = w / h;
  }

  render(scene, camera, foreground=null, nearCamera=null) {
    const r = this.renderer;
    r.info.reset();
    const draw=()=>{
      r.render(scene,camera);
      if(!foreground)return;
      const previous=r.autoClear;
      try{
        r.autoClear=false;
        r.clearDepth();
        r.render(foreground,nearCamera);
      }finally{r.autoClear=previous;}
    };
    if (this.mode === 'low' || !this.target) {
      r.setRenderTarget(null);
      draw();
      return;
    }
    const u = this.material.uniforms;
    u.inverseProjection.value.copy(camera.projectionMatrixInverse);
    u.projectionScale.value = camera.projectionMatrix.elements[5] * 0.5;
    r.setRenderTarget(this.target);
    draw();
    r.setRenderTarget(null);
    r.render(this.screenScene, this.camera);
  }
}
