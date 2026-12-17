import {
  DepthTexture, Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, SRGBColorSpace,
  Vector2, WebGLRenderTarget, type PerspectiveCamera, type WebGLRenderer,
} from 'three';

// Focus on the *teaching action*. Keep both participants and the ball sharp,
// then soften only more distant scenery. Diagram, labels and touch controls
// never pass through this shader. A single on-demand pass serves close shots.
export function closeLens(renderer: WebGLRenderer) {
  const screen = new Scene(), camera = new OrthographicCamera(-1,1,1,-1,0,1);
  const size = new Vector2();
  const target = new WebGLRenderTarget(1,1,{
    colorSpace: SRGBColorSpace,
    samples: Math.min(4,renderer.capabilities.maxSamples),
    depthTexture:new DepthTexture(1,1),
  });
  const lens = new ShaderMaterial({
    depthWrite:false, depthTest:false,
    uniforms:{
      colorImage:{value:target.texture}, zImage:{value:target.depthTexture},
      size:{value:size}, range:{value:new Vector2()}, focus:{value:5}, intensity:{value:1},
    },
    vertexShader:`
      varying vec2 vUv;
      void main() { vUv=uv; gl_Position=vec4(position.xy,0.,1.); }
    `,
    fragmentShader:`
      varying vec2 vUv;
      uniform sampler2D colorImage, zImage;
      uniform vec2 size, range;
      uniform float focus, intensity;
      float linearDepth(vec2 uv) {
        float z=texture2D(zImage,uv).x;
        return range.x*range.y / (range.y - z*(range.y-range.x));
      }
      void main() {
        float distanceToEye=linearDepth(vUv);
        float blur=smoothstep(focus+1.15,focus+9.,distanceToEye)*intensity;
        vec3 base=texture2D(colorImage,vUv).rgb;
        if (blur>.025) {
          vec2 radius=blur*vec2(size.y / size.x,1.)*.0062;
          vec3 sum=base;
          // A spiral avoids the horizontal echoes that rings leave on field
          // stripes. Exclude foreground samples to keep a sharp helmet rim.
          float weight=1.;
          vec2 p=vec2(.924,.382);
          mat2 spin=mat2(-.73737,.67549,-.67549,-.73737);
          for(int i=0; i<12; ++i) {
            vec2 tap=vUv+radius*p*sqrt((float(i)+.5)/12.);
            float w=smoothstep(focus+.35,focus+1.15,linearDepth(tap));
            sum+=w*texture2D(colorImage,tap).rgb;
            weight+=w;
            p=spin*p;
          }
          base=sum/weight;
        }
        vec2 off=vUv-.5;
        base*=1.035-.44*dot(off,off);
        base=pow(max(base,vec3(0.)),vec3(1.028,1.038,1.036));
        gl_FragColor=vec4(base,1.);
        #include <colorspace_fragment>
      }
    `,
  });
  const quad = new Mesh(new PlaneGeometry(2,2),lens);
  screen.add(quad);
  return {
    draw(scene: Scene, eye: PerspectiveCamera, distance: number, intensity: number) {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x,size.y);
      lens.uniforms.range.value.set(eye.near,eye.far);
      lens.uniforms.focus.value=distance;
      lens.uniforms.intensity.value=intensity;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene,eye);
      } finally {
        renderer.setRenderTarget(null);
      }
      renderer.render(screen,camera);
    },
    dispose(){
      target.dispose();
      lens.dispose();
      quad.geometry.dispose();
    },
  };
}
