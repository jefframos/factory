import{a6 as v,j as g,V as d,K as p,a2 as m,r as b}from"./index-65b1bf5f.js";const x=[{value:"solid",label:"Solid"},{value:"stripes",label:"Stripes"},{value:"checks",label:"Checks"},{value:"dots",label:"Dots"},{value:"diagonal",label:"Diagonal"},{value:"bolt",label:"Lightning"},{value:"stars",label:"Star"},{value:"sport",label:"Sport"}],w=[{value:"solid",label:"Plain"},{value:"runner",label:"Velocity panels"},{value:"court",label:"Court chevrons"},{value:"checks",label:"Checker skate"},{value:"bolt",label:"Electric zigzag"},{value:"speckle",label:"Confetti"}],u=i=>{const n=x.findIndex(a=>a.value===i);if(n<0)throw new Error(`Unknown clothing pattern: ${i}`);return n};function C(i,n){const a=u(n.topPattern??"solid"),s=u(n.pantsPattern??"solid"),r=w.findIndex(t=>t.value===(n.shoePattern??"solid"));if(r<0)throw new Error(`Unknown sneaker design: ${n.shoePattern}`);if(!a&&!s&&!r)return;const l=new v;i.traverse(t=>{t instanceof g&&(t.geometry.computeBoundingBox(),t.geometry.boundingBox&&l.union(t.geometry.boundingBox))});const h=1.8/Math.max(.01,l.getSize(new d).y);i.traverse(t=>{var c;if(!(t instanceof g))return;const f=[t.material].flat();if(!t.geometry.getAttribute("clothingRegion")){const o=(c=f[0])==null?void 0:c.name,e=o==="shirt"?2:o==="pants"?3:o==="shoes"?4:o==="sole"?6:0;if(!e)return;t.geometry.setAttribute("clothingRegion",new p(new Float32Array(t.geometry.getAttribute("position").count).fill(e),1))}for(const o of f)o instanceof m&&(o.onBeforeCompile=e=>{e.uniforms.clothingPatterns={value:new d(a,s,r)},e.uniforms.clothingScale={value:h},e.uniforms.shoeAccent={value:new b(n.shoeAccent??"#16bfc9")},e.vertexShader=`
                    attribute float clothingRegion;
                    varying float vClothingRegion;
                    varying vec3 vClothingPosition;
                    uniform float clothingScale;
                `+e.vertexShader,e.vertexShader=e.vertexShader.replace("#include <begin_vertex>",`
                    #include <begin_vertex>
                    vClothingPosition = position * clothingScale;
                    vClothingRegion = clothingRegion;
                `),e.fragmentShader=`
                    uniform vec3 clothingPatterns;
                    uniform vec3 shoeAccent;
                    varying float vClothingRegion;
                    varying vec3 vClothingPosition;
                    float shoeMark(float kind, vec3 point) {
                        vec2 side = vec2(point.z, point.y);
                        if (kind < 1.5) {
                            float panel = abs(side.y - side.x * 0.45 - 0.065);
                            return 1.0 - smoothstep(0.022, 0.027, panel);
                        }
                        if (kind < 2.5) {
                            float chevron = abs(side.x + abs(side.y - 0.12) * 1.1 - 0.08);
                            return 1.0 - smoothstep(0.017, 0.022, chevron);
                        }
                        if (kind < 3.5) return step(0.0, sin(side.x * 160.0) * sin(side.y * 160.0));
                        if (kind < 4.5) {
                            float zigzag = abs(side.y - 0.12 + (abs(fract(side.x * 8.0) - 0.5) - 0.25) * 0.16);
                            return 1.0 - smoothstep(0.015, 0.02, zigzag);
                        }
                        return 1.0 - smoothstep(0.16, 0.23, length(fract(side * 65.0) - 0.5));
                    }
                    float clothingMark(float kind, vec3 point) {
                        vec2 p = vec2(point.x + point.z * 0.6, point.y) * 13.0;
                        if (kind < 0.5) return 0.0;
                        if (kind < 1.5) {
                            float wave = sin(p.y * 6.283185);
                            return smoothstep(-fwidth(wave), fwidth(wave), wave);
                        }
                        if (kind < 2.5) {
                            float wave = sin(p.x * 6.283185) * sin(p.y * 6.283185);
                            return smoothstep(-fwidth(wave), fwidth(wave), wave);
                        }
                        if (kind < 3.5) {
                            float distanceToDot = length(fract(p) - 0.5);
                            return 1.0 - smoothstep(0.23 - fwidth(distanceToDot), 0.23 + fwidth(distanceToDot), distanceToDot);
                        }
                        if (kind < 4.5) {
                            float wave = sin((p.x + p.y) * 6.283185);
                            return smoothstep(-fwidth(wave), fwidth(wave), wave);
                        }
                        vec2 badge = vec2(point.x, point.y - 1.17);
                        float front = smoothstep(0.08, 0.12, point.z);
                        if (kind < 5.5) {
                            vec2 q = badge / vec2(0.09, 0.15);
                            float center = q.y > 0.0 ? 0.25 : -0.25;
                            float bolt = max(abs(q.x + q.y * 0.48 - center) - 0.36, abs(q.y) - 1.0);
                            return (1.0 - smoothstep(-0.035, 0.035, bolt)) * front;
                        }
                        if (kind < 6.5) {
                            float angle = atan(badge.x, badge.y);
                            float radius = mix(0.055, 0.12, pow(0.5 + 0.5 * cos(angle * 5.0), 2.0));
                            return (1.0 - smoothstep(radius - 0.003, radius + 0.003, length(badge))) * front;
                        }
                        return (1.0 - smoothstep(0.022, 0.026, abs(abs(point.y - 1.2) - 0.055)));
                    }
                `+e.fragmentShader,e.fragmentShader=e.fragmentShader.replace("#include <color_fragment>",`
                    #include <color_fragment>
                    float region = floor(vClothingRegion + 0.5);
                    if (region == 2.0 || region == 3.0) {
                        float kind = region == 2.0 ? clothingPatterns.x : clothingPatterns.y;
                        float mark = clothingMark(kind, vClothingPosition);
                        vec3 accent = kind > 4.5 && kind < 6.5
                            ? vec3(1.0, 0.76, 0.12) : mix(diffuseColor.rgb, vec3(1.0), 0.85);
                        diffuseColor.rgb = mix(diffuseColor.rgb, accent, mark);
                    }
                    if ((region == 4.0 || region == 6.0) && clothingPatterns.z > 0.5) {
                        vec3 p = vClothingPosition;
                        if (region == 6.0) {
                            float tread = step(0.55, fract(p.z * 65.0)) * (1.0 - smoothstep(0.025, 0.035, p.y));
                            diffuseColor.rgb = mix(vec3(0.88, 0.9, 0.92), shoeAccent * 0.28, tread);
                        } else {
                            float mark = shoeMark(clothingPatterns.z, p);
                            diffuseColor.rgb = mix(diffuseColor.rgb, shoeAccent, mark);
                            float toe = smoothstep(0.19, 0.23, p.z);
                            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.55, toe);
                            float sole = 1.0 - smoothstep(0.05, 0.065, p.y);
                            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.92, 0.95), sole);
                        }
                    }
                `)},o.customProgramCacheKey=()=>`clothing-patterns-v3:${a}:${s}:${r}`,o.needsUpdate=!0)})}export{x as C,w as S,C as a};
