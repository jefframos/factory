import{e as s,B as r,f as o,V as t,g as n,h as u,i as l}from"./index-da398d40.js";const e={zenith:"#1a7fff",horizon:"#9fd4ff",cover:.4,softness:.12,scale:1.6,wind:[.012,.004],sun:[.45,.75,-.25],radius:300},f=`
    varying vec3 vDirection;
    void main() {
        vDirection = position;
        vec4 world = modelMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewMatrix * world;
        gl_Position.z = gl_Position.w; // (always at the back)
    }
`,c=`
    uniform vec3 uZenith;
    uniform vec3 uHorizon;
    uniform vec3 uSun;
    uniform float uTime;
    uniform float uCover;
    uniform float uSoftness;
    uniform float uScale;
    uniform vec2 uWind;
    varying vec3 vDirection;

    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
    }
    float fbm(vec2 p) {
        float sum = 0.0, amp = 0.5;
        for (int i = 0; i < 5; i++) { sum += amp * noise(p); p = p * 2.03 + vec2(1.7, 9.2); amp *= 0.5; }
        return sum;
    }

    void main() {
        vec3 dir = normalize(vDirection);
        float up = max(dir.y, 0.0);
        vec3 sky = mix(uHorizon, uZenith, pow(smoothstep(0.0, 0.65, up), 0.8));
        // (A soft glow round the sun.)
        float sun = max(dot(dir, normalize(uSun)), 0.0);
        sky += vec3(1.0, 0.95, 0.8) * (pow(sun, 64.0) * 0.6 + pow(sun, 6.0) * 0.12);
        // (Clouds on a flat layer overhead: the view ray's crossing, so they shrink and crowd towards the horizon.)
        if (dir.y > 0.0) {
            vec2 layer = dir.xz / (dir.y + 0.12) * uScale + uWind * uTime;
            float shape = fbm(layer);
            float edge = 1.0 - uCover;
            float cloud = smoothstep(edge, edge + uSoftness, shape);
            // (Lit from above: a sample a step towards the sun, thicker there means shade underneath.)
            float toward = fbm(layer + normalize(uSun.xz + 0.0001) * 0.08);
            float shade = clamp((toward - shape) * 4.0 + 0.6, 0.0, 1.0);
            vec3 colour = mix(vec3(0.80, 0.86, 0.95), vec3(1.0), shade);
            float fade = smoothstep(0.02, 0.22, dir.y);
            sky = mix(sky, colour, cloud * fade * 0.95);
        }
        gl_FragColor = vec4(sky, 1.0);
        #include <colorspace_fragment>
    }
`;class d{constructor(){this.material=new s({vertexShader:f,fragmentShader:c,side:r,depthWrite:!1,fog:!1,uniforms:{uZenith:{value:new o(e.zenith)},uHorizon:{value:new o(e.horizon)},uSun:{value:new t(...e.sun)},uTime:{value:0},uCover:{value:e.cover},uSoftness:{value:e.softness},uScale:{value:e.scale},uWind:{value:new n(...e.wind)}}}),this.mesh=new u(new l(e.radius,32,16),this.material),this.mesh.name="sky",this.mesh.frustumCulled=!1,this.mesh.renderOrder=-1e3}update(i,a){this.mesh.position.copy(a.position),this.material.uniforms.uTime.value+=i}dispose(){this.mesh.geometry.dispose(),this.material.dispose()}}export{e as SKY,d as Sky};
