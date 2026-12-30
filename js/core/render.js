import * as THREE from 'three';

// Scene -> HDR target -> (ambient occlusion, bloom) -> ACES tone map and grade.
const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false });

export class Pipeline {
  constructor(renderer) {
    this.r = renderer;
    renderer.toneMapping = THREE.NoToneMapping;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene();
    this.scene.add(this.quad);

    this.bright = pass(`uniform sampler2D map; uniform vec2 texel; uniform float threshold; varying vec2 vUv;
      void main(){
        vec3 c = (texture2D(map, vUv+texel*vec2(-1,-1)).rgb + texture2D(map, vUv+texel*vec2(1,-1)).rgb
                + texture2D(map, vUv+texel*vec2(-1,1)).rgb + texture2D(map, vUv+texel*vec2(1,1)).rgb) * 0.25;
        float l = max(c.r, max(c.g, c.b));
        gl_FragColor = vec4(min(c * max(l - threshold, 0.0) / max(l, 1e-3), vec3(8.0)), 1.0);
      }`, { map: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 1.1 } });

    this.blur = pass(`uniform sampler2D map; uniform vec2 texel; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(map, vUv).rgb * 4.0;
        for (int x=-1; x<=1; x+=2) for (int y=-1; y<=1; y+=2) c += texture2D(map, vUv + texel*vec2(x,y)*1.5).rgb;
        gl_FragColor = vec4(c / 8.0, 1.0);
      }`, { map: { value: null }, texel: { value: new THREE.Vector2() } });

    this.ssao = pass(`uniform sampler2D depth; uniform mat4 proj, invProj; varying vec2 vUv;
      vec3 viewPos(vec2 uv){ vec4 p = invProj * vec4(uv*2.0-1.0, texture2D(depth, uv).x*2.0-1.0, 1.0); return p.xyz/p.w; }
      void main(){
        vec3 P = viewPos(vUv);
        if (-P.z > 90.0) { gl_FragColor = vec4(1.0); return; }
        vec3 N = normalize(cross(dFdx(P), dFdy(P)));
        float ang = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056,0.00583715)))) * 6.2831;
        float radius = 0.9, occ = 0.0;
        for (int i = 0; i < 10; i++) {
          float k = (float(i)+0.5)/10.0;
          float a = ang + float(i)*2.399963;
          vec2 off = vec2(cos(a), sin(a)) * k * radius * vec2(proj[0][0], proj[1][1]) * 0.5 / -P.z;
          vec3 d = viewPos(vUv + off) - P;
          float l = length(d);
          occ += max(dot(N, d/(l+1e-4)) - 0.08, 0.0) * smoothstep(radius*1.6, radius*0.3, l);
        }
        float ao = clamp(1.0 - occ*0.27, 0.0, 1.0);
        gl_FragColor = vec4(mix(ao, 1.0, smoothstep(50.0, 90.0, -P.z)));
      }`, { depth: { value: null }, proj: { value: new THREE.Matrix4() }, invProj: { value: new THREE.Matrix4() } });

    this.final = pass(`uniform sampler2D map, bloom, ao; uniform float exposure, useBloom, useAO, wet; uniform vec2 aoTexel; varying vec2 vUv;
      vec3 aces(vec3 v){
        const mat3 I = mat3(0.59719,0.07600,0.02840, 0.35458,0.90834,0.13383, 0.04823,0.01566,0.83777);
        const mat3 O = mat3(1.60475,-0.10208,-0.00327, -0.53108,1.10813,-0.07276, -0.07367,-0.00605,1.07602);
        v = I*v; v = (v*(v+0.0245786)-0.000090537) / (v*(0.983729*v+0.4329510)+0.238081); return clamp(O*v, 0.0, 1.0);
      }
      void main(){
        vec3 c = texture2D(map, vUv).rgb;
        if (useAO > 0.5) {
          float a = 0.0;
          for (int x=0; x<2; x++) for (int y=0; y<2; y++) a += texture2D(ao, vUv + (vec2(x,y)-0.5)*aoTexel*1.6).r;
          c *= a * 0.25;
        }
        if (useBloom > 0.5) c += texture2D(bloom, vUv).rgb * (0.55 + wet*0.35);
        c = aces(c * exposure / 0.6);
        c = pow(c, vec3(1.0/2.2));
        float l = dot(c, vec3(0.299,0.587,0.114));
        c = mix(vec3(l), c, 1.08);                                  // gentle grade, warm highlights
        c *= mix(vec3(0.97,0.99,1.03), vec3(1.03,1.0,0.96), l);
        vec2 q = vUv - 0.5;
        c *= 1.0 - dot(q,q)*0.28;
        c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898,78.233)))*43758.5453) - 0.5) / 255.0;
        gl_FragColor = vec4(c, 1.0);
      }`, { map: { value: null }, bloom: { value: null }, ao: { value: null }, exposure: { value: 1 }, useBloom: { value: 1 }, useAO: { value: 0 }, wet: { value: 0 }, aoTexel: { value: new THREE.Vector2() } });

    this.targets = null;
  }

  configure(w, h, tier) {
    this.dispose();
    this.tier = tier;
    const opts = { type: THREE.HalfFloatType, depthBuffer: false };
    const main = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: tier.msaa });
    if (tier.ssao) main.depthTexture = new THREE.DepthTexture(w, h);
    const q = (d) => new THREE.WebGLRenderTarget(Math.max(1, w / d | 0), Math.max(1, h / d | 0), opts);
    this.targets = {
      main,
      a: tier.bloom ? q(4) : null, b: tier.bloom ? q(4) : null,
      c: tier.bloom ? q(10) : null, d: tier.bloom ? q(10) : null,
      ao: tier.ssao ? new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false }) : null,
    };
  }

  dispose() {
    if (!this.targets) return;
    for (const t of Object.values(this.targets)) { t?.depthTexture?.dispose(); t?.dispose(); }
    this.targets = null;
  }

  draw(mat, target) {
    this.quad.material = mat;
    this.r.setRenderTarget(target);
    this.r.render(this.scene, this.cam);
  }

  render(scene, camera, exposure, wet) {
    const t = this.targets, r = this.r;
    r.setRenderTarget(t.main);
    r.render(scene, camera);
    r.shadowMap.needsUpdate = false;
    const f = this.final.uniforms;
    if (t.a) {
      const blur = (src, dst) => {
        this.blur.uniforms.map.value = src.texture;
        this.blur.uniforms.texel.value.set(1 / src.width, 1 / src.height);
        this.draw(this.blur, dst);
      };
      this.bright.uniforms.map.value = t.main.texture;
      this.bright.uniforms.texel.value.set(1 / t.main.width, 1 / t.main.height);
      this.draw(this.bright, t.a);
      blur(t.a, t.b); blur(t.b, t.c); blur(t.c, t.d); blur(t.d, t.c); blur(t.c, t.a); blur(t.a, t.b);
      f.bloom.value = t.b.texture;
    }
    if (t.ao) {
      const u = this.ssao.uniforms;
      u.depth.value = t.main.depthTexture;
      u.proj.value.copy(camera.projectionMatrix);
      u.invProj.value.copy(camera.projectionMatrixInverse);
      this.draw(this.ssao, t.ao);
      f.ao.value = t.ao.texture;
      f.aoTexel.value.set(1 / t.ao.width, 1 / t.ao.height);
    }
    f.map.value = t.main.texture;
    f.useBloom.value = t.a ? 1 : 0;
    f.useAO.value = t.ao ? 1 : 0;
    f.exposure.value = exposure;
    f.wet.value = wet;
    this.draw(this.final, null);
  }
}
