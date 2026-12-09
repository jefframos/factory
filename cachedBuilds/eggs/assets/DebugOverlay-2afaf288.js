const de=["x","y","z","w"];function y(r){return!!r&&typeof r=="object"&&typeof r.getHexString=="function"&&typeof r.set=="function"}function C(r){return!!r&&typeof r=="object"&&!y(r)&&typeof r.r=="number"&&typeof r.g=="number"&&typeof r.b=="number"}function S(r){return typeof r=="string"&&/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(r)}function w(r){if(Array.isArray(r))return r.length>=2&&r.length<=4&&r.every(t=>typeof t=="number")?r.map((t,i)=>i):null;if(!r||typeof r!="object"||y(r))return null;const e=de.filter(t=>typeof r[t]=="number");return e.length>=2&&e[0]==="x"&&e[1]==="y"?e:null}function _(r){if(!r||typeof r!="object"||Array.isArray(r))return!1;const e=Object.getPrototypeOf(r);return e===Object.prototype||e===null}function z(r){let e=r.trim().replace(/^#/,"").toLowerCase();return e.length===3&&(e=e.split("").map(t=>t+t).join("")),/^[0-9a-f]{6}$/.test(e)?`#${e}`:"#000000"}function le(r){return`#${(Math.max(0,Math.floor(r))&16777215).toString(16).padStart(6,"0")}`}function N(r){return Math.round(Math.min(1,Math.max(0,r))*255).toString(16).padStart(2,"0")}function he(r){return y(r)?`#${r.getHexString()}`:typeof r=="number"?le(r):typeof r=="string"?z(r):C(r)?`#${N(r.r)}${N(r.g)}${N(r.b)}`:"#000000"}function E(r,e=0){if(e>6)return;if(typeof r=="number")return Number.isFinite(r)?r:void 0;if(typeof r=="string"||typeof r=="boolean")return r;if(y(r))return`#${r.getHexString()}`;if(Array.isArray(r))return r.map(i=>E(i,e+1)??null);const t=w(r);if(t){const i={};return t.forEach(s=>{i[s]=r[s]}),i}if(r&&typeof r=="object"){const i={};for(const[s,n]of Object.entries(r)){if(typeof n=="function")continue;const o=E(n,e+1);o!==void 0&&(i[s]=o)}return i}}function $(r,e,t,i=0){if(i>6||r===null||r===void 0)return!1;const s=r[e];if(typeof s=="number")return typeof t=="number"&&Number.isFinite(t)?(r[e]=t,!0):S(t)?(r[e]=parseInt(z(t).slice(1),16),!0):!1;if(typeof s=="boolean")return typeof t=="boolean"?(r[e]=t,!0):!1;if(typeof s=="string")return typeof t=="string"?(r[e]=t,!0):!1;if(y(s))return S(t)?(s.set(z(t)),!0):!1;if(Array.isArray(s)){if(!Array.isArray(t))return!1;for(let n=0;n<t.length;n++)n<s.length&&s[n]!==null&&typeof s[n]==typeof t[n]?!$(s,n,t[n],i+1)&&typeof t[n]!="object"&&(s[n]=t[n]):s[n]=F(t[n]);return s.length=t.length,!0}if(s&&typeof s=="object"){if(!t||typeof t!="object"||Array.isArray(t))return!1;if(C(s)&&S(t)){const o=parseInt(z(t).slice(1),16);return s.r=(o>>16&255)/255,s.g=(o>>8&255)/255,s.b=(o&255)/255,!0}let n=!1;for(const[o,l]of Object.entries(t))o in s&&(n=$(s,o,l,i+1)||n);return n}return!1}function F(r){return r===void 0?r:JSON.parse(JSON.stringify(r))}function M(r,e){return JSON.stringify(r)===JSON.stringify(e)}function B(r){if(!Number.isFinite(r)||r<=0)return 3;const e=r.toString();if(e.includes("e-"))return Math.min(8,parseInt(e.split("e-")[1],10));const t=e.indexOf(".");return t<0?0:Math.min(8,e.length-t-1)}function Q(r,e,t){if(!e||e<=0)return r;const i=t??0,s=Math.round((r-i)/e)*e+i;return parseFloat(s.toFixed(B(e)))}function b(r,e,t){return e!==void 0&&r<e?e:t!==void 0&&r>t?t:r}function L(r){return r.replace(/[_-]+/g," ").replace(/([a-z0-9])([A-Z])/g,"$1 $2").replace(/\s+/g," ").trim().replace(/^./,e=>e.toUpperCase())}function ee(r,e=3){if(typeof r=="number")return Number.isInteger(r)?String(r):r.toFixed(e);if(r==null||typeof r=="string"||typeof r=="boolean")return String(r);const t=w(r);if(t)return t.map(i=>ee(r[i],e)).join(", ");if(y(r))return`#${r.getHexString()}`;try{return JSON.stringify(E(r))}catch{return String(r)}}const D=new Set,ce="http://www.w3.org/2000/svg";function v(r,e=14){const t=document.createElementNS(ce,"svg");return t.setAttribute("width",String(e)),t.setAttribute("height",String(e)),t.setAttribute("viewBox","0 0 24 24"),t.setAttribute("fill","none"),t.setAttribute("stroke","currentColor"),t.setAttribute("stroke-width","2.2"),t.setAttribute("stroke-linecap","round"),t.setAttribute("stroke-linejoin","round"),t.innerHTML=r,t}const p={chevronDown:'<path d="M6 9l6 6 6-6"/>',minus:'<path d="M5 12h14"/>',square:'<rect x="5" y="5" width="14" height="14" rx="2"/>',close:'<path d="M6 6l12 12M18 6L6 18"/>',check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',plus:'<path d="M12 5v14M5 12h14"/>'};function d(r,e,t){const i=document.createElement(r);return e&&(i.className=e),t!==void 0&&(i.textContent=t),i}function te(r,e){r.classList.add("is-scrub"),r.addEventListener("pointerdown",t=>{if(t.button!==0)return;const i=t.clientX,s=e.get(),n=e.step??Math.max(Math.abs(s)*.005,.01);let o=!1,l=s;r.setPointerCapture(t.pointerId);const h=c=>{const u=c.clientX-i;if(!o&&Math.abs(u)<4)return;o=!0;const g=c.shiftKey?10:c.altKey?.1:1,m=s+u*n*g,x=b(Q(m,e.step?e.step*(c.altKey?.1:1):void 0),e.min,e.max);x!==l&&(l=x,e.set(x,!1))},a=()=>{r.removeEventListener("pointermove",h),r.removeEventListener("pointerup",a),r.removeEventListener("pointercancel",a),o&&e.set(l,!0)};r.addEventListener("pointermove",h),r.addEventListener("pointerup",a),r.addEventListener("pointercancel",a)})}function ie(r,e){const t=d("input",r);t.type="text",t.inputMode="decimal",t.spellcheck=!1,t.autocomplete="off";const i=()=>{const s=parseFloat(t.value.replace(",","."));Number.isFinite(s)&&e.set(b(s,e.min,e.max),!0),t.value=e.format(e.get())};return t.addEventListener("change",i),t.addEventListener("focus",()=>t.select()),t.addEventListener("keydown",s=>{if(s.key==="Enter"){t.blur();return}if(s.key==="Escape"){t.value=e.format(e.get()),t.blur();return}if(s.key==="ArrowUp"||s.key==="ArrowDown"){s.preventDefault();const n=(e.step??.1)*(s.shiftKey?10:1)*(s.key==="ArrowUp"?1:-1),o=b(Q(e.get()+n,e.step),e.min,e.max);e.set(o,!0),t.value=e.format(o)}}),t}class K{constructor(e,t){this.owner=null,this.row=d("div","dbo-row"),this.labelEl=d("div","dbo-label",e),this.labelEl.title=t??e,this.ctrlEl=d("div","dbo-ctrl"),this.row.append(this.labelEl,this.ctrlEl)}name(e){return this.labelEl.textContent=e,this.labelEl.title=e,this}listen(e=!0){return e?D.add(this):D.delete(this),this}setDisabled(e){return this.row.classList.toggle("is-disabled",e),this}show(e=!0){return this.row.style.display=e?"":"none",this}hide(){return this.show(!1)}refreshIfVisible(){if(!this.row.isConnected||this.row.getClientRects().length===0)return;const e=document.activeElement;e&&this.row.contains(e)&&e instanceof HTMLInputElement&&e.type!=="range"||this.refresh()}destroy(){D.delete(this),this.row.remove(),this.owner=null}}class f extends K{constructor(e,t,i,s){super(e,s.tooltip),this.target=t,this.key=i,this.persistId=null,this.changeHandlers=[],this.finishHandlers=[],this.defaultSnapshot=void 0,this.hasDefault=!1,this.persistable=s.persist??!0,s.onChange&&this.changeHandlers.push(s.onChange),s.onFinishChange&&this.finishHandlers.push(s.onFinishChange),s.disabled&&this.setDisabled(!0),s.listen&&this.listen(),this.labelEl.addEventListener("dblclick",()=>{this.hasDefault&&this.resetToDefault("user")})}getValue(){return this.target[this.key]}setValue(e){return this.write(e),this.refresh(),this.emit("code"),this}onChange(e){return this.changeHandlers.push(e),this}onFinishChange(e){return this.finishHandlers.push(e),this}serialize(){return E(this.target[this.key])}deserialize(e){return $(this.target,this.key,e)}captureDefault(){this.defaultSnapshot=F(this.serialize()),this.hasDefault=!0,this.labelEl.title=`${this.labelEl.textContent??""}  ·  double-click to reset`}get defaultValue(){return this.defaultSnapshot}isModified(){return this.hasDefault&&!M(this.serialize(),this.defaultSnapshot)}resetToDefault(e="code"){!this.hasDefault||!this.isModified()||(this.deserialize(F(this.defaultSnapshot)),this.refresh(),this.emit(e))}updateModifiedMarker(){this.row.classList.toggle("is-modified",this.persistId!==null&&this.isModified())}emit(e,t=!0){var s;const i=this.getValue();for(const n of this.changeHandlers)try{n(i)}catch(o){console.error("[DebugOverlay] onChange handler failed",o)}if(t)for(const n of this.finishHandlers)try{n(i)}catch(o){console.error("[DebugOverlay] onFinishChange handler failed",o)}(s=this.owner)==null||s.handleControlChange(this,e)}write(e){this.target[this.key]=e}commit(e,t=!0){this.write(e),this.refresh(),this.emit("user",t)}}class se extends f{constructor(e,t,i,s={}){super(e,t,i,s),this.options=s;const{min:n,max:o}=s,l=s.step??(n!==void 0&&o!==void 0?ue(o-n):void 0);this.options={...s,step:l},this.decimals=s.decimals??(l!==void 0?B(l):3);const h=(a,c)=>this.commit(a,c);if(n!==void 0&&o!==void 0){const a=d("input","dbo-range");a.type="range",a.min=String(n),a.max=String(o),a.step=l!==void 0?String(l):"any",a.addEventListener("input",()=>h(parseFloat(a.value),!1)),a.addEventListener("change",()=>h(parseFloat(a.value),!0)),this.range=a,this.ctrlEl.append(a)}this.field=ie(this.range?"dbo-input is-num":"dbo-input",{get:()=>this.getValue(),set:h,format:a=>this.format(a),step:l,min:n,max:o}),this.ctrlEl.append(this.field),te(this.labelEl,{get:()=>this.getValue(),set:h,step:l,min:n,max:o}),this.refresh()}refresh(){const e=Number(this.getValue());if(this.range){this.range.value=String(e);const{min:t=0,max:i=1}=this.options,s=i>t?(b(e,t,i)-t)/(i-t)*100:0;this.range.style.setProperty("--fill",`${s}%`)}document.activeElement!==this.field&&(this.field.value=this.format(e))}deserialize(e){return typeof e!="number"||!Number.isFinite(e)?!1:$(this.target,this.key,b(e,this.options.min,this.options.max))}format(e){return Number.isFinite(e)?e.toFixed(this.decimals):String(e)}}function ue(r){return r>0?Math.pow(10,Math.floor(Math.log10(r))-2):.01}class re extends f{constructor(e,t,i,s={}){super(e,t,i,s),this.row.classList.add("is-toggle"),this.input=d("input","dbo-switch"),this.input.type="checkbox",this.input.addEventListener("change",()=>this.commit(this.input.checked)),this.ctrlEl.style.justifyContent="flex-end",this.ctrlEl.append(this.input),this.row.addEventListener("click",n=>{n.target!==this.input&&this.commit(!this.getValue())}),this.refresh()}refresh(){this.input.checked=!!this.getValue()}}class P extends f{constructor(e,t,i,s={}){super(e,t,i,s),this.swatch=d("input","dbo-swatch"),this.swatch.type="color",this.swatch.addEventListener("input",()=>this.commit(this.swatch.value,!1)),this.swatch.addEventListener("change",()=>this.commit(this.swatch.value,!0)),this.hex=d("input","dbo-input is-hex"),this.hex.type="text",this.hex.spellcheck=!1,this.hex.maxLength=7,this.hex.addEventListener("change",()=>{S(this.hex.value)||S(`#${this.hex.value}`)?this.commit(z(this.hex.value)):this.refresh()}),this.hex.addEventListener("keydown",n=>{n.key==="Enter"&&this.hex.blur()}),this.ctrlEl.append(this.swatch,this.hex),this.refresh()}getValue(){return he(this.target[this.key])}refresh(){const e=this.getValue();this.swatch.value=e,document.activeElement!==this.hex&&(this.hex.value=e)}write(e){const t=this.target[this.key];y(t)?t.set(e):typeof t=="number"?this.target[this.key]=parseInt(e.slice(1),16):C(t)?$(this.target,this.key,e):this.target[this.key]=e}}function pe(r){if(Array.isArray(r))return r.map(t=>({label:String(t),value:t}));const e=r;return Object.entries(e).filter(([t,i])=>!(/^\d+$/.test(t)&&typeof i=="string"&&e[i]===Number(t))).map(([t,i])=>({label:t,value:i}))}class be extends f{constructor(e,t,i,s,n={}){super(e,t,i,n),this.buttons=[],this.choices=pe(s);const o=n.style??"auto",l=this.choices.reduce((a,c)=>a+c.label.length,0);if(o==="buttons"||o==="auto"&&this.choices.length<=4&&l<=26){const a=d("div","dbo-seg");this.choices.forEach(c=>{const u=d("button","",c.label);u.type="button",u.title=c.label,u.addEventListener("click",()=>this.commit(c.value)),this.buttons.push(u),a.append(u)}),this.ctrlEl.append(a)}else{const a=d("select","dbo-select");this.choices.forEach((c,u)=>{const g=d("option","",c.label);g.value=String(u),a.append(g)}),a.addEventListener("change",()=>{const c=this.choices[parseInt(a.value,10)];c&&this.commit(c.value)}),this.select=a,this.ctrlEl.append(a)}this.refresh()}refresh(){const e=this.indexOf(this.getValue());this.select&&(this.select.value=String(e)),this.buttons.forEach((t,i)=>t.classList.toggle("is-active",i===e))}deserialize(e){const t=this.choices.find(i=>M(E(i.value),e));return t?(this.target[this.key]=t.value,!0):!1}indexOf(e){const t=this.choices.findIndex(i=>i.value===e);return t>=0?t:this.choices.findIndex(i=>M(E(i.value),E(e)))}}class ne extends f{constructor(e,t,i,s={}){super(e,t,i,s),this.input=d("input","dbo-input"),this.input.type="text",this.input.spellcheck=!1,this.input.addEventListener("input",()=>this.commit(this.input.value,!1)),this.input.addEventListener("change",()=>this.commit(this.input.value,!0)),this.input.addEventListener("keydown",n=>{n.key==="Enter"&&this.input.blur()}),this.ctrlEl.append(this.input),this.refresh()}refresh(){document.activeElement!==this.input&&(this.input.value=String(this.getValue()??""))}}const fe=["X","Y","Z","W"];class oe extends f{constructor(e,t,i,s={}){super(e,t,i,s),this.options=s,this.fields=[],this.components=w(t[i])??["x","y","z"],this.decimals=s.decimals??(s.step!==void 0?B(s.step):3),this.components.length>=3&&this.row.classList.add("is-stacked");const n=d("div","dbo-vec");this.components.forEach((o,l)=>{const h=d("div","dbo-vec-field"),a=d("div","dbo-axis",fe[l]);a.dataset.axis=String(l);const c=()=>Number(this.getValue()&&this.getValue()[o])||0,u=(m,x)=>{this.getValue()[o]=m,this.refresh(),this.emit("user",x)},g=ie("",{get:c,set:u,format:m=>m.toFixed(this.decimals),step:s.step,min:s.min,max:s.max});te(a,{get:c,set:u,step:s.step??.01,min:s.min,max:s.max}),this.fields.push(g),h.append(a,g),n.append(h)}),this.ctrlEl.append(n),this.refresh()}refresh(){const e=this.getValue();this.components.forEach((t,i)=>{const s=this.fields[i];s&&document.activeElement!==s&&(s.value=Number((e==null?void 0:e[t])??0).toFixed(this.decimals))})}}class H extends K{constructor(e,t,i={}){super(e,i.tooltip),this.read=t,this.options=i,this.lastText="",this.output=d("div","dbo-monitor"),this.ctrlEl.append(this.output),this.listen(),this.refresh()}refresh(){let e;try{const t=this.read();e=this.options.format?this.options.format(t):ee(t,this.options.decimals??3)}catch{e="-"}e!==this.lastText&&(this.lastText=e,this.output.textContent=e,this.output.title=e)}}class U extends K{constructor(e){super(""),this.buttons=[],this.row.classList.add("is-full"),this.labelEl.remove(),this.ctrlEl.classList.add("dbo-btns");for(const t of e){const i=d("button",`dbo-btn${t.variant&&t.variant!=="default"?` is-${t.variant}`:""}`,t.label);i.type="button",i.title=t.tooltip??t.label,i.addEventListener("click",()=>{try{t.action()}catch(s){console.error(`[DebugOverlay] button "${t.label}" failed`,s)}}),this.buttons.push(i),this.ctrlEl.append(i)}}name(e){return this.buttons[0]&&(this.buttons[0].textContent=e),this}refresh(){}}function j(r,e,t,i={}){var o;const s=e[t],n=typeof t=="string"?(o=i.ranges)==null?void 0:o[t]:void 0;return typeof s=="number"?new se(r,e,t,{...i,min:(n==null?void 0:n[0])??i.min,max:(n==null?void 0:n[1])??i.max,step:(n==null?void 0:n[2])??i.step}):typeof s=="boolean"?new re(r,e,t,i):typeof s=="string"?S(s)?new P(r,e,t,i):new ne(r,e,t,i):y(s)||C(s)?new P(r,e,t,i):w(s)&&!Array.isArray(s)?new oe(r,e,t,i):null}class q extends f{constructor(e,t,i,s={}){super(e,t,i,s),this.options=s,this.items=[],this.renderedLength=-1,this.row.className="dbo-folder",this.row.replaceChildren();const n=d("div","dbo-folder-head");n.append(v(p.chevronDown,12),d("span","dbo-folder-title",e)),this.countEl=d("span","dbo-folder-count"),n.append(this.countEl),n.addEventListener("click",()=>this.row.classList.toggle("is-collapsed")),this.body=d("div","dbo-folder-body"),this.row.append(n,this.body),this.row.classList.toggle("is-collapsed",!!s.collapsed),n.firstChild.classList.add("dbo-chev"),s.resizable&&(this.addRow=new U([{label:"+ Add",action:()=>this.addItem()}])),this.refresh()}handleControlChange(e,t){this.emit(t)}setCollapsed(e){return this.row.classList.toggle("is-collapsed",e),this.row.querySelectorAll(".dbo-folder").forEach(t=>t.classList.toggle("is-collapsed",e)),this}refresh(){const e=this.getValue();(Array.isArray(e)?e.length:0)!==this.renderedLength?this.rebuild():this.items.forEach(i=>i.refresh())}destroy(){this.items.forEach(e=>e.destroy()),super.destroy()}addItem(){const e=this.getValue();if(!Array.isArray(e))return;const t=e[e.length-1],i=this.options.createItem?this.options.createItem(e):t&&typeof t.clone=="function"?t.clone():F(t??0);e.push(i),this.refresh(),this.emit("user")}removeItem(e){const t=this.getValue();Array.isArray(t)&&(t.splice(e,1),this.refresh(),this.emit("user"))}rebuild(){var i,s;this.items.forEach(n=>n.destroy()),this.items=[],this.body.replaceChildren();const e=this.getValue(),t=Array.isArray(e)?e.length:0;this.renderedLength=t,this.countEl.textContent=`${t}`;for(let n=0;n<t;n++){const o=e[n],l=((s=(i=this.options).itemLabel)==null?void 0:s.call(i,n,o))??`[${n}]`,h=this.options.resizable?d("div","dbo-array-item"):this.body;if(_(o)&&!w(o)&&!C(o))h.append(this.buildObjectItem(l,o));else{const a=j(l,e,n,{...this.options,persist:!1,onChange:void 0,onFinishChange:void 0,listen:!1});if(a)a.owner=this,this.items.push(a),h.append(a.row);else{const c=new H(l,()=>e[n]);this.items.push(c),h.append(c.row)}}if(this.options.resizable&&h!==this.body){const a=d("button","dbo-array-remove");a.type="button",a.title="Remove",a.append(v(p.close,12)),a.addEventListener("click",()=>this.removeItem(n)),h.append(a),this.body.append(h)}}this.addRow&&this.body.append(this.addRow.row)}buildObjectItem(e,t){const i=d("div","dbo-folder is-collapsed"),s=d("div","dbo-folder-head"),n=v(p.chevronDown,12);n.classList.add("dbo-chev"),s.append(n,d("span","dbo-folder-title",e)),s.addEventListener("click",()=>i.classList.toggle("is-collapsed"));const o=d("div","dbo-folder-body");i.append(s,o);for(const l of Object.keys(t)){const h=j(L(l),t,l,{...this.options,persist:!1,onChange:void 0,onFinishChange:void 0,listen:!1});h&&(h.owner=this,this.items.push(h),o.append(h.row))}return i}}const ge=`
.dbo-root {
    --dbo-bg: rgba(19, 21, 27, 0.94);
    --dbo-bg-raised: rgba(255, 255, 255, 0.045);
    --dbo-bg-hover: rgba(255, 255, 255, 0.09);
    --dbo-border: rgba(255, 255, 255, 0.09);
    --dbo-text: #e8eaf0;
    --dbo-muted: #8e96a8;
    --dbo-accent: #6ea8ff;
    --dbo-accent-soft: rgba(110, 168, 255, 0.2);
    --dbo-on-accent: #0a1222;
    --dbo-danger: #ff6b6b;
    --dbo-warn: #ffb547;
    --dbo-ok: #4fd18b;
    --dbo-row-h: 30px;
    --dbo-radius: 12px;
    --dbo-shadow: 0 10px 30px rgba(0, 0, 0, 0.45), 0 1px 0 rgba(255, 255, 255, 0.04) inset;
    --dbo-panel-w: 320px;

    position: fixed;
    inset: 0;
    z-index: 2147482000;
    pointer-events: none;
    color: var(--dbo-text);
    font: 12px/1.35 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
    -webkit-font-smoothing: antialiased;
    -webkit-tap-highlight-color: transparent;
}
.dbo-root *, .dbo-root *::before, .dbo-root *::after { box-sizing: border-box; }
@media (pointer: coarse) {
    .dbo-root { --dbo-row-h: 40px; font-size: 13px; }
}

/* ---------- launcher ---------- */
.dbo-launcher {
    position: fixed;
    top: calc(12px + env(safe-area-inset-top, 0px));
    left: calc(12px + env(safe-area-inset-left, 0px));
    display: flex;
    align-items: stretch;
    height: 36px;
    pointer-events: auto;
    background: var(--dbo-bg);
    border: 1px solid var(--dbo-border);
    border-radius: 999px;
    box-shadow: var(--dbo-shadow);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
}
.dbo-launcher button {
    appearance: none;
    border: 0;
    background: transparent;
    color: var(--dbo-text);
    font: inherit;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 10px;
    cursor: pointer;
}
.dbo-launcher button:hover { background: var(--dbo-bg-hover); }
.dbo-launcher .dbo-launcher-main { border-radius: 999px 0 0 999px; padding-left: 12px; font-weight: 600; }
.dbo-launcher .dbo-launcher-menu { border-radius: 0 999px 999px 0; border-left: 1px solid var(--dbo-border); color: var(--dbo-muted); padding-right: 12px; }
.dbo-launcher .dbo-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--dbo-ok); box-shadow: 0 0 0 3px rgba(79, 209, 139, 0.2); }
.dbo-root.is-hidden .dbo-launcher .dbo-dot { background: var(--dbo-muted); box-shadow: none; }
.dbo-launcher .dbo-launcher-label { display: flex; flex-direction: column; align-items: flex-start; line-height: 1.05; }
.dbo-launcher .dbo-launcher-fps { font-size: 9px; font-weight: 500; letter-spacing: 0.02em; color: var(--dbo-muted); font-variant-numeric: tabular-nums; }
.dbo-launcher .dbo-launcher-fps[data-level="good"] { color: var(--dbo-ok); }
.dbo-launcher .dbo-launcher-fps[data-level="ok"] { color: #f0b429; }
.dbo-launcher .dbo-launcher-fps[data-level="low"] { color: #ff6b6b; }

/* ---------- panel menu (launcher dropdown) ---------- */
.dbo-menu {
    position: fixed;
    min-width: 220px;
    max-width: calc(100vw - 24px);
    max-height: 60vh;
    overflow-y: auto;
    padding: 6px;
    pointer-events: auto;
    background: var(--dbo-bg);
    border: 1px solid var(--dbo-border);
    border-radius: var(--dbo-radius);
    box-shadow: var(--dbo-shadow);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
}
.dbo-menu[hidden] { display: none; }
.dbo-menu-item {
    appearance: none;
    border: 0;
    background: transparent;
    color: var(--dbo-text);
    font: inherit;
    width: 100%;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: var(--dbo-row-h);
    padding: 0 10px;
    border-radius: 8px;
    cursor: pointer;
    text-align: left;
}
.dbo-menu-item:hover { background: var(--dbo-bg-hover); }
.dbo-menu-item .dbo-check {
    width: 16px; height: 16px; border-radius: 5px; flex: none;
    border: 1.5px solid var(--dbo-muted);
    display: grid; place-items: center;
}
.dbo-menu-item.is-on .dbo-check { background: var(--dbo-accent); border-color: var(--dbo-accent); color: var(--dbo-on-accent); }
.dbo-menu-item .dbo-menu-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dbo-menu-item .dbo-menu-hint { color: var(--dbo-muted); font-size: 11px; }
.dbo-menu-sep { height: 1px; background: var(--dbo-border); margin: 6px 4px; }
.dbo-menu-empty { color: var(--dbo-muted); padding: 8px 10px; }

/* ---------- dock (stack of docked panels) ---------- */
.dbo-stack {
    position: fixed;
    top: calc(58px + env(safe-area-inset-top, 0px));
    left: calc(12px + env(safe-area-inset-left, 0px));
    width: var(--dbo-panel-w);
    max-height: calc(100% - 70px - env(safe-area-inset-top, 0px));
    display: flex;
    flex-direction: column;
    gap: 8px;
    overflow-y: auto;
    overscroll-behavior: contain;
    pointer-events: none;
    scrollbar-width: none;
}
.dbo-stack::-webkit-scrollbar { display: none; }
/* Docked, a panel's no taller than the screen (its own body scrolls), and a wheel over a body that can't scroll any
   further goes on to the stack (contain would stop it there: nothing below the screen's bottom could be reached). */
.dbo-stack .dbo-panel { max-height: calc(100vh - 80px - env(safe-area-inset-top, 0px)); }
.dbo-stack .dbo-body { overscroll-behavior: auto; }
.dbo-root.is-hidden .dbo-stack { display: none; }

/* ---------- panel ---------- */
.dbo-panel {
    pointer-events: auto;
    flex: none;
    display: flex;
    flex-direction: column;
    background: var(--dbo-bg);
    border: 1px solid var(--dbo-border);
    border-radius: var(--dbo-radius);
    box-shadow: var(--dbo-shadow);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    overflow: hidden;
}
.dbo-panel.is-closed { display: none; }
.dbo-panel.is-floating {
    position: fixed;
    width: var(--dbo-panel-w);
    max-height: calc(100% - 24px);
    z-index: 1;
}
.dbo-panel.is-floating.is-front { z-index: 2; }
.dbo-panel.is-dragging { opacity: 0.92; box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55); }

.dbo-header {
    display: flex;
    align-items: center;
    gap: 2px;
    height: 40px;
    padding: 0 6px 0 12px;
    flex: none;
    cursor: grab;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    border-bottom: 1px solid var(--dbo-border);
}
.dbo-panel.is-dragging .dbo-header { cursor: grabbing; }
.dbo-panel.is-minimized .dbo-header { border-bottom-color: transparent; }
.dbo-title {
    flex: 1;
    min-width: 0;
    font-weight: 650;
    font-size: 13px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.dbo-hbtn {
    appearance: none;
    border: 0;
    background: transparent;
    color: var(--dbo-muted);
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    height: 28px;
    min-width: 28px;
    padding: 0 8px;
    border-radius: 8px;
    display: inline-grid;
    place-items: center;
    cursor: pointer;
    position: relative;
    flex: none;
}
.dbo-hbtn.is-icon { padding: 0; }
.dbo-hbtn:hover { background: var(--dbo-bg-hover); color: var(--dbo-text); }
.dbo-hbtn:disabled { opacity: 0.35; cursor: default; background: transparent; color: var(--dbo-muted); }
.dbo-hbtn.is-apply.is-dirty { background: var(--dbo-accent); color: var(--dbo-on-accent); }
.dbo-hbtn.is-apply.is-dirty:hover { filter: brightness(1.08); }
.dbo-hbtn svg { display: block; }
@media (pointer: coarse) {
    .dbo-header { height: 46px; }
    .dbo-hbtn { height: 34px; min-width: 34px; }
}

.dbo-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 4px 0 8px;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.15) transparent;
}
.dbo-panel.is-minimized .dbo-body { display: none; }
.dbo-empty { color: var(--dbo-muted); padding: 10px 12px; }

/* ---------- folders ---------- */
.dbo-folder-head {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    padding: 0 12px;
    cursor: pointer;
    user-select: none;
    -webkit-user-select: none;
    font-weight: 600;
}
.dbo-folder-head:hover { background: var(--dbo-bg-raised); }
.dbo-chev { color: var(--dbo-muted); transition: transform 0.15s ease; flex: none; }
.dbo-folder.is-collapsed > .dbo-folder-head .dbo-chev { transform: rotate(-90deg); }
.dbo-folder.is-collapsed > .dbo-folder-body { display: none; }
.dbo-folder-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dbo-folder-count { color: var(--dbo-muted); font-weight: 500; font-size: 11px; }
.dbo-folder-body { margin-left: 14px; border-left: 1px solid var(--dbo-border); }
.dbo-body > .dbo-folder { border-top: 1px solid var(--dbo-border); margin-top: 4px; padding-top: 2px; }
.dbo-body > .dbo-folder:first-child { border-top: 0; margin-top: 0; }
.dbo-body > .dbo-folder > .dbo-folder-head {
    font-size: 10.5px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--dbo-muted);
}
.dbo-body > .dbo-folder > .dbo-folder-body { margin-left: 0; border-left: 0; }
@media (pointer: coarse) { .dbo-folder-head { height: 38px; } }

/* ---------- rows ---------- */
.dbo-row {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 38%) minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    min-height: var(--dbo-row-h);
    padding: 2px 12px;
}
.dbo-row.is-stacked { grid-template-columns: minmax(0, 1fr); gap: 3px; padding-top: 4px; padding-bottom: 4px; }
.dbo-row.is-full { grid-template-columns: minmax(0, 1fr); }
.dbo-row.is-modified::before {
    content: '';
    position: absolute;
    left: 4px;
    top: 8px;
    bottom: 8px;
    width: 3px;
    border-radius: 3px;
    background: var(--dbo-accent);
}
.dbo-row.is-disabled { opacity: 0.45; pointer-events: none; }
.dbo-label {
    color: var(--dbo-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    user-select: none;
    -webkit-user-select: none;
}
.dbo-row.is-modified .dbo-label { color: var(--dbo-text); }
.dbo-label.is-scrub { cursor: ew-resize; touch-action: none; }
.dbo-ctrl { display: flex; align-items: center; gap: 6px; min-width: 0; }

.dbo-input, .dbo-select {
    appearance: none;
    -webkit-appearance: none;
    height: calc(var(--dbo-row-h) - 6px);
    min-width: 0;
    width: 100%;
    margin: 0;
    padding: 0 8px;
    background: var(--dbo-bg-raised);
    border: 1px solid var(--dbo-border);
    border-radius: 7px;
    color: var(--dbo-text);
    font: inherit;
    font-variant-numeric: tabular-nums;
    outline: none;
}
.dbo-input:focus, .dbo-select:focus { border-color: var(--dbo-accent); background: var(--dbo-bg-hover); }
.dbo-input.is-num { width: 64px; flex: none; text-align: right; padding: 0 6px; }
.dbo-input[readonly] { color: var(--dbo-muted); }
.dbo-select {
    cursor: pointer;
    padding-right: 26px;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%238e96a8' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 9px center;
}
.dbo-select option { background: #1b1e26; color: var(--dbo-text); }

/* slider */
.dbo-range {
    -webkit-appearance: none;
    appearance: none;
    flex: 1;
    min-width: 0;
    height: calc(var(--dbo-row-h) - 4px);
    margin: 0;
    background: transparent;
    cursor: pointer;
    touch-action: pan-y;
    --fill: 0%;
}
.dbo-range:focus { outline: none; }
.dbo-range::-webkit-slider-runnable-track {
    height: 4px;
    border-radius: 4px;
    background: linear-gradient(to right, var(--dbo-accent) var(--fill), rgba(255, 255, 255, 0.12) var(--fill));
}
.dbo-range::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 14px;
    height: 14px;
    margin-top: -5px;
    border-radius: 50%;
    background: #fff;
    border: 0;
    box-shadow: 0 0 0 3px var(--dbo-accent-soft), 0 1px 3px rgba(0, 0, 0, 0.4);
    transition: transform 0.1s ease;
}
.dbo-range:active::-webkit-slider-thumb { transform: scale(1.15); }
.dbo-range::-moz-range-track { height: 4px; border-radius: 4px; background: rgba(255, 255, 255, 0.12); }
.dbo-range::-moz-range-progress { height: 4px; border-radius: 4px; background: var(--dbo-accent); }
.dbo-range::-moz-range-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    border: 0;
    box-shadow: 0 0 0 3px var(--dbo-accent-soft), 0 1px 3px rgba(0, 0, 0, 0.4);
}
@media (pointer: coarse) {
    .dbo-range::-webkit-slider-thumb { width: 22px; height: 22px; margin-top: -9px; }
    .dbo-range::-moz-range-thumb { width: 22px; height: 22px; }
}

/* toggle */
.dbo-switch {
    -webkit-appearance: none;
    appearance: none;
    position: relative;
    width: 34px;
    height: 20px;
    margin: 0;
    flex: none;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.14);
    cursor: pointer;
    transition: background 0.15s ease;
    outline: none;
}
.dbo-switch::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 16px;
    height: 16px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
    transition: transform 0.15s ease;
}
.dbo-switch:checked { background: var(--dbo-accent); }
.dbo-switch:checked::after { transform: translateX(14px); }
.dbo-switch:focus-visible { box-shadow: 0 0 0 3px var(--dbo-accent-soft); }
.dbo-row.is-toggle { cursor: pointer; }
@media (pointer: coarse) {
    .dbo-switch { width: 44px; height: 26px; }
    .dbo-switch::after { width: 22px; height: 22px; }
    .dbo-switch:checked::after { transform: translateX(18px); }
}

/* color */
.dbo-swatch {
    -webkit-appearance: none;
    appearance: none;
    width: 34px;
    height: calc(var(--dbo-row-h) - 6px);
    flex: none;
    padding: 0;
    margin: 0;
    border: 1px solid var(--dbo-border);
    border-radius: 7px;
    background: none;
    cursor: pointer;
}
.dbo-swatch::-webkit-color-swatch-wrapper { padding: 0; }
.dbo-swatch::-webkit-color-swatch { border: 0; border-radius: 6px; }
.dbo-swatch::-moz-color-swatch { border: 0; border-radius: 6px; }
.dbo-input.is-hex { text-transform: lowercase; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; }

/* segmented (small enums) */
.dbo-seg {
    display: flex;
    flex: 1;
    min-width: 0;
    gap: 2px;
    padding: 2px;
    background: var(--dbo-bg-raised);
    border: 1px solid var(--dbo-border);
    border-radius: 8px;
}
.dbo-seg button {
    appearance: none;
    border: 0;
    flex: 1 1 0;
    min-width: 0;
    height: calc(var(--dbo-row-h) - 10px);
    padding: 0 6px;
    border-radius: 6px;
    background: transparent;
    color: var(--dbo-muted);
    font: inherit;
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
}
.dbo-seg button:hover { color: var(--dbo-text); }
.dbo-seg button.is-active { background: var(--dbo-accent); color: var(--dbo-on-accent); }

/* buttons */
.dbo-btns { display: flex; gap: 6px; }
.dbo-btn {
    appearance: none;
    flex: 1 1 0;
    min-width: 0;
    height: calc(var(--dbo-row-h) - 4px);
    padding: 0 12px;
    border: 1px solid var(--dbo-border);
    border-radius: 8px;
    background: var(--dbo-bg-hover);
    color: var(--dbo-text);
    font: inherit;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
    transition: transform 0.08s ease, background 0.15s ease;
}
.dbo-btn:hover { background: rgba(255, 255, 255, 0.14); }
.dbo-btn:active { transform: scale(0.97); }
.dbo-btn.is-accent { background: var(--dbo-accent); border-color: transparent; color: var(--dbo-on-accent); }
.dbo-btn.is-danger { background: rgba(255, 107, 107, 0.16); border-color: rgba(255, 107, 107, 0.35); color: #ffb3b3; }

/* vector */
.dbo-vec { display: flex; gap: 4px; flex: 1; min-width: 0; }
.dbo-vec-field {
    display: flex;
    align-items: stretch;
    flex: 1 1 0;
    min-width: 0;
    height: calc(var(--dbo-row-h) - 6px);
    background: var(--dbo-bg-raised);
    border: 1px solid var(--dbo-border);
    border-radius: 7px;
    overflow: hidden;
}
.dbo-vec-field:focus-within { border-color: var(--dbo-accent); }
.dbo-axis {
    width: 18px;
    flex: none;
    display: grid;
    place-items: center;
    font-size: 10px;
    font-weight: 700;
    cursor: ew-resize;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
}
.dbo-axis[data-axis="0"] { color: #ff7b8a; background: rgba(255, 123, 138, 0.13); }
.dbo-axis[data-axis="1"] { color: #62d895; background: rgba(98, 216, 149, 0.13); }
.dbo-axis[data-axis="2"] { color: #6ea8ff; background: rgba(110, 168, 255, 0.15); }
.dbo-axis[data-axis="3"] { color: #c7a1ff; background: rgba(199, 161, 255, 0.14); }
.dbo-vec-field input {
    flex: 1;
    min-width: 0;
    width: 100%;
    border: 0;
    margin: 0;
    padding: 0 6px;
    background: transparent;
    color: var(--dbo-text);
    font: inherit;
    font-variant-numeric: tabular-nums;
    text-align: right;
    outline: none;
}

/* monitor */
.dbo-monitor {
    flex: 1;
    min-width: 0;
    color: var(--dbo-text);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    text-align: right;
}

/* array rows */
.dbo-array-item { display: flex; align-items: center; gap: 4px; }
.dbo-array-item > .dbo-row { flex: 1; min-width: 0; }
.dbo-array-remove {
    appearance: none;
    border: 0;
    background: transparent;
    color: var(--dbo-muted);
    width: 24px;
    height: 24px;
    margin-right: 6px;
    border-radius: 6px;
    display: grid;
    place-items: center;
    cursor: pointer;
    flex: none;
}
.dbo-array-remove:hover { color: var(--dbo-danger); background: rgba(255, 107, 107, 0.12); }

/* toast */
.dbo-toast {
    position: fixed;
    left: 50%;
    bottom: calc(24px + env(safe-area-inset-bottom, 0px));
    transform: translate(-50%, 12px);
    padding: 8px 14px;
    border-radius: 999px;
    background: var(--dbo-bg);
    border: 1px solid var(--dbo-border);
    box-shadow: var(--dbo-shadow);
    font-weight: 600;
    opacity: 0;
    transition: opacity 0.18s ease, transform 0.18s ease;
    pointer-events: none;
    white-space: nowrap;
}
.dbo-toast.is-visible { opacity: 1; transform: translate(-50%, 0); }
.dbo-toast.is-error { color: #ffb3b3; border-color: rgba(255, 107, 107, 0.4); }

/* ---------- phones: panels dock as a bottom sheet, no free dragging ---------- */
@media (max-width: 640px) {
    .dbo-stack {
        top: auto;
        left: calc(8px + env(safe-area-inset-left, 0px));
        right: calc(8px + env(safe-area-inset-right, 0px));
        bottom: calc(8px + env(safe-area-inset-bottom, 0px));
        width: auto;
        max-height: 58%;
    }
    .dbo-panel.is-floating {
        position: relative;
        left: auto !important;
        top: auto !important;
        width: auto;
        max-height: none !important;
    }
    .dbo-header { cursor: default; }
    .dbo-toast { bottom: auto; top: calc(58px + env(safe-area-inset-top, 0px)); }
}
`;class X{constructor(e,t,i,s,n){this.dom=e,this.rootPanel=t,this.parent=i,this.name=s,this.path=n,this.childFolders=new Map,this.controls=[],this.changeListeners=[],this.element=e.element,this.bodyEl=e.body}get panel(){return this.rootPanel??this}folder(e,t={}){let i=this;for(const s of e.split("/").map(n=>n.trim()).filter(Boolean))i=i.childFolder(s,t);return i}getFolder(e){let t=this;for(const i of e.split("/").map(s=>s.trim()).filter(Boolean))t=t==null?void 0:t.childFolders.get(i);return t===this?void 0:t}removeFolder(e){var i;const t=this.getFolder(e);t&&((i=t.parent)==null||i.childFolders.delete(t.name),t.destroy())}remove(e){const t=this.controls.indexOf(e);t>=0&&this.controls.splice(t,1),e instanceof f&&this.panel.unregisterValueControl(e),e.destroy()}clear(){[...this.controls].forEach(e=>this.remove(e)),[...this.childFolders.keys()].forEach(e=>this.removeFolder(e))}setCollapsed(e){return this.path&&(this.element.classList.toggle("is-collapsed",e),this.panel.rememberFolderCollapsed(this.path,e)),this}collapse(){return this.setCollapsed(!0)}expand(){return this.setCollapsed(!1)}collapseAll(){return this.controls.forEach(e=>{e instanceof q&&e.setCollapsed(!0)}),this.childFolders.forEach(e=>{e.collapseAll(),e.collapse()}),this}onChange(e){return this.changeListeners.push(e),this}handleControlChange(e,t){var i;for(const s of this.changeListeners)try{s(e,t)}catch(n){console.error("[DebugOverlay] folder onChange failed",n)}(i=this.parent)==null||i.handleControlChange(e,t)}refresh(){this.refreshTree(),this.panel.syncState()}refreshTree(){this.controls.forEach(e=>e.refresh()),this.childFolders.forEach(e=>e.refreshTree())}number(e,t,i={}){return this.add(new se(this.labelFor(t,i),e,t,i),i.id)}slider(e,t,i,s,n,o){return this.number(e,t,{min:i,max:s,step:n,label:o})}numbers(e,t,i,s,n){return t.map(o=>this.number(e,o,{min:i==null?void 0:i[0],max:i==null?void 0:i[1],step:s,label:n?`${n}.${String(o)}`:void 0}))}toggle(e,t,i={}){return this.add(new re(this.labelFor(t,i),e,t,i),i.id)}color(e,t,i={}){return this.add(new P(this.labelFor(t,i),e,t,i),i.id)}select(e,t,i,s={}){return this.add(new be(this.labelFor(t,s),e,t,i,s),s.id)}enum(e,t,i,s={}){return this.select(e,t,i,s)}text(e,t,i={}){return this.add(new ne(this.labelFor(t,i),e,t,i),i.id)}vector(e,t,i={}){return this.add(new oe(this.labelFor(t,i),e,t,i),i.id)}array(e,t,i={}){return this.add(new q(this.labelFor(t,i),e,t,i),i.id)}auto(e,t,i={}){const s=e[t];if(Array.isArray(s)&&!w(s))return this.array(e,t,i);if(Array.isArray(s))return this.vector(e,t,i);if(_(s)&&!w(s)&&!C(s))return this.object(s,{...i,label:i.label??L(String(t)),persist:i.persist,onChange:void 0});const n=j(this.labelFor(t,i),e,t,i);return n?this.add(n,i.id):null}object(e,t={}){var o,l,h,a;const i=t.label===void 0?L((o=e.constructor)!=null&&o.name&&e.constructor!==Object?e.constructor.name:"Object"):t.label,s=i===null?this:this.folder(i,{collapsed:t.collapsed}),n=t.keys??Object.keys(e).filter(c=>!c.startsWith("_"));for(const c of n){if((l=t.exclude)!=null&&l.includes(c))continue;const u=e[c];if(typeof u=="function"||u===void 0||u===null)continue;const g={label:(h=t.labels)==null?void 0:h[c],ranges:t.ranges,step:t.step,min:t.min,max:t.max,persist:t.persist,listen:t.listen,onChange:t.onChange?m=>t.onChange(c,m):void 0};if(_(u)&&!w(u)&&!C(u)&&!y(u)){const m=s.object(u,{...t,keys:void 0,label:((a=t.labels)==null?void 0:a[c])??L(c),collapsed:!0});t.onChange&&m.onChange(x=>{var Y;return t.onChange(c,(Y=x.getValue)==null?void 0:Y.call(x))});continue}s.auto(e,c,g)}return s}button(e,t,i={}){return this.add(new U([{label:e,action:t,...i}]))}buttons(e){return this.add(new U(e))}monitor(e,t,i={}){return typeof e=="string"&&typeof t=="function"?this.add(new H(i.label??e,t,i)):this.add(new H(i.label??L(String(t)),()=>e[t],i))}monitors(e,t,i){return t.map(s=>this.monitor(e,s,{label:i?`${i}.${String(s)}`:void 0}))}add(e,t){return e.owner=this,this.controls.push(e),this.bodyEl.append(e.row),e instanceof f&&this.panel.registerValueControl(e,this.path,t),e}destroy(){[...this.controls].forEach(e=>this.remove(e)),this.childFolders.forEach(e=>e.destroy()),this.childFolders.clear(),this.element.remove()}childFolder(e,t){const i=this.childFolders.get(e);if(i)return i;const s=this.path?`${this.path}/${e}`:e,n=d("div","dbo-folder"),o=d("div","dbo-folder-head"),l=v(p.chevronDown,12);l.classList.add("dbo-chev"),o.append(l,d("span","dbo-folder-title",e));const h=d("div","dbo-folder-body");n.append(o,h);const a=new X({element:n,body:h},this.panel,this,e,s),c=this.panel.folderCollapsedState(s);return n.classList.toggle("is-collapsed",c??t.collapsed??this.panel.foldersCollapsed),o.addEventListener("click",()=>a.setCollapsed(!n.classList.contains("is-collapsed"))),this.childFolders.set(e,a),this.bodyEl.append(n),a}labelFor(e,t){return t.label??L(String(e))}}function O(r,e,t){const i=d("button",`dbo-hbtn ${r}`);return i.type="button",i.title=e,i.setAttribute("aria-label",e),typeof t=="string"?i.textContent=t:(i.classList.add("is-icon"),i.append(t)),i}class T extends X{constructor(e,t,i={}){super(T.createDom(t),null,null,t,""),this.host=e,this.valueControls=new Map,this.saved={},this.dirty=!1,this.id=i.id??t,this.persist=i.persist??!0,this.foldersCollapsed=i.foldersCollapsed??!1;const s=this.dom;if(s.apply.hidden=!this.persist,!e)return;this.persist&&(this.saved=e.store.load(this.id)??{});const n=e.getPanelUi(this.id);this.element.classList.toggle("is-minimized",n.minimized??!!i.minimized),this.element.classList.toggle("is-closed",n.closed??!!i.closed),this.syncMinimizeButton(),n.floating&&!e.isCompact()&&this.placeFloating(n.floating.x,n.floating.y),s.revert.addEventListener("click",()=>this.revert()),s.apply.addEventListener("click",()=>this.apply()),s.minimize.addEventListener("click",()=>this.setMinimized(!this.isMinimized)),s.close.addEventListener("click",()=>this.close()),this.element.addEventListener("pointerdown",()=>e.bringToFront(this)),s.header.addEventListener("dblclick",o=>{o.target.closest("button")||(this.isFloating?this.dock():this.setMinimized(!this.isMinimized))}),this.setupDrag(s.header),e.stackEl.append(this.element),this.updateDirty()}get title(){return this.name}get isOpen(){return!this.element.classList.contains("is-closed")}get isMinimized(){return this.element.classList.contains("is-minimized")}get isFloating(){return this.element.classList.contains("is-floating")}get isDirty(){return this.dirty}get isInert(){return this.host===null}open(){var e,t;return this.element.classList.remove("is-closed"),this.refresh(),(e=this.host)==null||e.updatePanelUi(this.id,{closed:!1}),(t=this.host)==null||t.panelStateChanged(this),this}close(){var e,t;return this.element.classList.add("is-closed"),(e=this.host)==null||e.updatePanelUi(this.id,{closed:!0}),(t=this.host)==null||t.panelStateChanged(this),this}toggleOpen(){return this.isOpen?this.close():this.open()}setMinimized(e){var t,i;return this.element.classList.toggle("is-minimized",e),this.syncMinimizeButton(),e||this.refresh(),(t=this.host)==null||t.updatePanelUi(this.id,{minimized:e}),(i=this.host)==null||i.panelStateChanged(this),this}apply(){if(!this.host||!this.persist)return;const e={...this.saved};if(this.valueControls.forEach((t,i)=>{const s=t.serialize();M(s,t.defaultValue)?delete e[i]:e[i]=F(s)}),Object.keys(e).length===0)this.host.store.clear(this.id);else if(!this.host.store.save(this.id,e)){this.host.toast(`${this.title}: too much data to fit in cookies`,!0);return}this.saved=e,this.updateDirty(),this.host.toast(`${this.title} saved`)}revert(){var e;this.valueControls.forEach(t=>t.resetToDefault("revert")),this.host&&this.persist&&this.host.store.clear(this.id),this.saved={},this.updateDirty(),(e=this.host)==null||e.toast(`${this.title} reverted to defaults`)}dock(){var e;this.element.classList.remove("is-floating"),this.element.style.left="",this.element.style.top="",this.element.style.maxHeight="",(e=this.host)==null||e.updatePanelUi(this.id,{floating:null})}clampToViewport(){if(!this.isFloating)return;const e=parseFloat(this.element.style.left)||0,t=parseFloat(this.element.style.top)||0;this.placeFloating(e,t)}destroy(){super.destroy(),this.valueControls.clear()}handleControlChange(e,t){super.handleControlChange(e,t),e instanceof f&&e.updateModifiedMarker(),this.updateDirty()}registerValueControl(e,t,i){if(e.captureDefault(),!e.persistable||!this.host)return;const s=i??(t?`${t}/${String(e.key)}`:String(e.key));let n=s;for(let o=2;this.valueControls.has(n);o++)n=`${s}~${o}`;e.persistId=n,this.valueControls.set(n,e),this.persist&&n in this.saved&&e.deserialize(F(this.saved[n]))&&(e.refresh(),queueMicrotask(()=>{e.owner&&e.emit("restore")})),e.updateModifiedMarker(),this.updateDirty()}syncState(){this.valueControls.forEach(e=>e.updateModifiedMarker()),this.updateDirty()}unregisterValueControl(e){e.persistId!==null&&this.valueControls.get(e.persistId)===e&&(this.valueControls.delete(e.persistId),this.updateDirty())}folderCollapsedState(e){var t,i;return(i=(t=this.host)==null?void 0:t.getPanelUi(this.id).collapsedFolders)==null?void 0:i[e]}rememberFolderCollapsed(e,t){if(!this.host)return;const i={...this.host.getPanelUi(this.id).collapsedFolders??{},[e]:t};this.host.updatePanelUi(this.id,{collapsedFolders:i})}updateDirty(){let e=!1,t=!1;this.valueControls.forEach((s,n)=>{const o=s.serialize();M(o,s.defaultValue)||(t=!0);const l=n in this.saved?this.saved[n]:s.defaultValue;M(o,l)||(e=!0)}),this.dirty=e;const i=this.dom;i.apply.classList.toggle("is-dirty",e),i.apply.disabled=!e,i.apply.title=e?"Save these values (cookie) - they load automatically next time":"Nothing to save",i.revert.disabled=!t&&Object.keys(this.saved).length===0}syncMinimizeButton(){const e=this.dom.minimize,t=this.isMinimized;e.replaceChildren(v(t?p.square:p.minus,13)),e.title=t?"Expand":"Minimize",e.setAttribute("aria-label",e.title)}placeFloating(e,t){const i=this.element.offsetWidth||320,s=b(e,80-i,window.innerWidth-80),n=b(t,0,window.innerHeight-40);this.element.classList.add("is-floating"),this.element.style.left=`${s}px`,this.element.style.top=`${n}px`,this.element.style.maxHeight=`${Math.max(120,window.innerHeight-n-12)}px`}setupDrag(e){e.addEventListener("pointerdown",t=>{if(t.button!==0||t.target.closest("button")||!this.host||this.host.isCompact())return;const i=this.element.getBoundingClientRect(),s=t.clientX,n=t.clientY;let o=!1;e.setPointerCapture(t.pointerId);const l=a=>{const c=a.clientX-s,u=a.clientY-n;!o&&Math.hypot(c,u)<4||(o=!0,this.element.classList.add("is-dragging"),this.placeFloating(i.left+c,i.top+u))},h=()=>{var a;e.removeEventListener("pointermove",l),e.removeEventListener("pointerup",h),e.removeEventListener("pointercancel",h),o&&(this.element.classList.remove("is-dragging"),(a=this.host)==null||a.updatePanelUi(this.id,{floating:{x:parseFloat(this.element.style.left),y:parseFloat(this.element.style.top)}}))};e.addEventListener("pointermove",l),e.addEventListener("pointerup",h),e.addEventListener("pointercancel",h)})}static createDom(e){const t=d("div","dbo-panel"),i=d("div","dbo-header"),s=d("div","dbo-title",e);s.title=`${e} - drag to move, double-click to dock / minimize`;const n=O("is-revert","Revert to the game code defaults (also clears saved values)","Revert"),o=O("is-apply","Save","Apply"),l=O("is-min","Minimize",v(p.minus,13)),h=O("is-close","Close (reopen from the Debug menu)",v(p.close,13));i.append(s,n,o,l,h);const a=d("div","dbo-body");return t.append(i,a),{element:t,body:a,header:i,title:s,revert:n,apply:o,minimize:l,close:h}}}const me="dbo_",xe=3600,J=12,ve=60*60*24*365,ae="daybreak-debug-overlay-ui";function W(r){return r.replace(/[^a-zA-Z0-9_-]/g,"_")}function V(r){try{const e=`${r}=`;for(const t of document.cookie.split(";")){const i=t.trim();if(i.startsWith(e))return i.slice(e.length)}}catch{}return null}function R(r,e,t=ve){try{document.cookie=`${r}=${e}; path=/; max-age=${t}; SameSite=Lax`}catch{}}function G(r){R(r,"",0)}class ye{constructor(e){this.namespace=e}cookieName(e){return`${me}${W(this.namespace)}_${W(e)}`}load(e){const t=this.cookieName(e),i=parseInt(V(`${t}_n`)??"",10);if(!Number.isFinite(i)||i<=0)return null;let s="";for(let n=0;n<i;n++){const o=V(`${t}_${n}`);if(o===null)return null;s+=o}try{const n=JSON.parse(decodeURIComponent(s));return n&&typeof n=="object"&&!Array.isArray(n)?n:null}catch{return null}}save(e,t){const i=this.cookieName(e),s=encodeURIComponent(JSON.stringify(t)),n=[];let o=0;for(;o<s.length;){let l=Math.min(s.length,o+xe);if(l<s.length){const h=s.lastIndexOf("%",l-1);h>=l-2&&(l=h)}n.push(s.slice(o,l)),o=l}return n.length>J?!1:(this.clear(e),n.forEach((l,h)=>R(`${i}_${h}`,l)),R(`${i}_n`,String(n.length)),!0)}clear(e){const t=this.cookieName(e);for(let i=0;i<J;i++)V(`${t}_${i}`)!==null&&G(`${t}_${i}`);G(`${t}_n`)}}function we(){try{const r=window.localStorage.getItem(ae),e=r?JSON.parse(r):null;return e&&typeof e=="object"?e:{}}catch{return{}}}function I(r){try{window.localStorage.setItem(ae,JSON.stringify(r))}catch{}}const ke=60;class k{constructor(){this.frameMs=[],this.lastTime=0;const e=t=>{this.lastTime>0&&(this.frameMs.push(t-this.lastTime),this.frameMs.length>ke&&this.frameMs.shift()),this.lastTime=t,requestAnimationFrame(e)};requestAnimationFrame(e)}static get instance(){return k._instance??(k._instance=new k),k._instance}getAverageFps(){if(this.frameMs.length===0)return 0;const e=this.frameMs.reduce((t,i)=>t+i,0)/this.frameMs.length;return e>0?1e3/e:0}}const Z="daybreak-debug-overlay-style",Ee="daybreak-debug-overlay",Ce="(max-width: 640px)",Le=100,Se=250,Me="`",Fe=["pointerdown","pointerup","pointermove","pointercancel","mousedown","mouseup","mousemove","click","dblclick","contextmenu","touchstart","touchmove","touchend","wheel","keydown","keyup","keypress"];class A{constructor(){this.forced=!1,this.namespace="daybreak",this.ui={},this.panels=new Map,this.inertPanels=new Map,this.lastFpsUpdate=0,this.suppressLauncherClick=!1,this.lastPoll=0}static get instance(){return A._instance||(A._instance=new A),A._instance}initialize(e=!1,t){this.forced||(this.forced=e),t&&this.setNamespace(t),this.isEnabled&&this.ensureDom()}get isEnabled(){if(this.forced)return!0;try{const e=new URLSearchParams(window.location.search).get("debug");return e==="1"||e==="true"}catch{return!1}}setNamespace(e){this._store&&e!==this.namespace&&console.warn("[DebugOverlay] setNamespace after panels were created - existing panels keep the old one."),this.namespace=e,this._store=void 0}panel(e,t={}){const i=t.id??e;if(!this.isEnabled){let o=this.inertPanels.get(i);return o||(o=new T(null,e,t),this.inertPanels.set(i,o)),o}const s=this.panels.get(i);if(s)return s;this.ensureDom();const n=new T(this,e,t);return this.panels.set(i,n),this.panelStateChanged(n),n}getPanel(e){return this.panels.get(e)??this.inertPanels.get(e)}removePanel(e){const t=this.panels.get(e)??this.inertPanels.get(e);t&&(t.destroy(),this.panels.delete(e),this.inertPanels.delete(e),this.updateLauncher(),this.renderMenu())}get isVisible(){return!!this.root&&!this.root.classList.contains("is-hidden")}show(){this.setHidden(!1)}hide(){this.setHidden(!0)}toggle(){this.setHidden(this.isVisible)}get store(){return this._store||(this._store=new ye(this.namespace)),this._store}get stackEl(){return this.ensureDom(),this.stack}getPanelUi(e){var t;return((t=this.ui.panels)==null?void 0:t[e])??{}}updatePanelUi(e,t){this.ui.panels={...this.ui.panels??{},[e]:{...this.getPanelUi(e),...t}},I(this.ui)}toast(e,t=!1){this.toastEl&&(this.toastEl.textContent=e,this.toastEl.classList.toggle("is-error",t),this.toastEl.classList.add("is-visible"),window.clearTimeout(this.toastTimer),this.toastTimer=window.setTimeout(()=>{var i;return(i=this.toastEl)==null?void 0:i.classList.remove("is-visible")},t?3200:1600))}isCompact(){var e;return((e=this.compactQuery)==null?void 0:e.matches)??!1}bringToFront(e){this.panels.forEach(t=>t.element.classList.toggle("is-front",t===e))}panelStateChanged(e){this.updateLauncher(),this.menu&&!this.menu.hidden&&this.renderMenu()}ensureDom(){if(this.root)return;if(!document.getElementById(Z)){const i=d("style");i.id=Z,i.textContent=ge,document.head.append(i)}this.ui=we(),this.compactQuery=window.matchMedia(Ce);const e=d("div","dbo-root");e.id=Ee;for(const i of Fe)e.addEventListener(i,s=>s.stopPropagation());this.stack=d("div","dbo-stack"),this.launcher=this.createLauncher(),this.menu=d("div","dbo-menu"),this.menu.hidden=!0,this.toastEl=d("div","dbo-toast"),e.append(this.stack,this.launcher,this.menu,this.toastEl),document.body.append(e),this.root=e,this.setHidden(!!this.ui.hidden,!1),this.ui.launcher&&this.placeLauncher(this.ui.launcher.x,this.ui.launcher.y),window.addEventListener("keydown",i=>{if(i.key!==Me||i.ctrlKey||i.metaKey||i.altKey)return;const s=i.target;s&&(s.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(s.tagName))||this.toggle()}),window.addEventListener("resize",()=>{this.panels.forEach(i=>i.clampToViewport()),this.ui.launcher&&this.placeLauncher(this.ui.launcher.x,this.ui.launcher.y),this.closeMenu()}),document.addEventListener("pointerdown",()=>this.closeMenu());const t=i=>{requestAnimationFrame(t),i-this.lastFpsUpdate>=Se&&(this.lastFpsUpdate=i,this.updateLauncherFps()),!(i-this.lastPoll<Le||!this.isVisible)&&(this.lastPoll=i,D.forEach(s=>s.refreshIfVisible()))};requestAnimationFrame(t)}createLauncher(){const e=d("div","dbo-launcher"),t=d("button","dbo-launcher-main");t.type="button",t.title="Show / hide debug panels  ( ` )";const i=d("span","dbo-launcher-label");this.launcherFps=d("span","dbo-launcher-fps","-- fps"),i.append(d("span","","Debug"),this.launcherFps),t.append(d("span","dbo-dot"),i),t.addEventListener("click",()=>{this.consumeLauncherClick()||this.toggle()});const s=d("button","dbo-launcher-menu");return s.type="button",s.title="Panels",this.launcherCount=d("span","","0"),s.append(this.launcherCount,v(p.chevronDown,12)),s.addEventListener("click",()=>{var n;this.consumeLauncherClick()||((n=this.menu)!=null&&n.hidden?this.openMenu():this.closeMenu())}),e.append(t,s),this.setupLauncherDrag(e),e}updateLauncherFps(){if(!this.launcherFps)return;const e=Math.round(k.instance.getAverageFps());this.launcherFps.textContent=`${e} fps`,this.launcherFps.dataset.level=e>=50?"good":e>=30?"ok":"low"}setupLauncherDrag(e){e.addEventListener("pointerdown",t=>{if(t.button!==0)return;const i=e.getBoundingClientRect(),s=t.clientX,n=t.clientY;let o=!1;const l=a=>{const c=a.clientX-s,u=a.clientY-n;!o&&Math.hypot(c,u)<5||(o=!0,this.closeMenu(),this.placeLauncher(i.left+c,i.top+u))},h=()=>{window.removeEventListener("pointermove",l,!0),window.removeEventListener("pointerup",h,!0),window.removeEventListener("pointercancel",h,!0),o&&(this.suppressLauncherClick=!0,window.setTimeout(()=>{this.suppressLauncherClick=!1},0),this.ui.launcher={x:parseFloat(e.style.left),y:parseFloat(e.style.top)},I(this.ui))};window.addEventListener("pointermove",l,!0),window.addEventListener("pointerup",h,!0),window.addEventListener("pointercancel",h,!0)})}consumeLauncherClick(){const e=this.suppressLauncherClick;return this.suppressLauncherClick=!1,e}placeLauncher(e,t){if(!this.launcher)return;const i=this.launcher.offsetWidth||120,s=this.launcher.offsetHeight||36;this.launcher.style.left=`${b(e,4,window.innerWidth-i-4)}px`,this.launcher.style.top=`${b(t,4,window.innerHeight-s-4)}px`}setHidden(e,t=!0){var i;(i=this.root)==null||i.classList.toggle("is-hidden",e),e||this.panels.forEach(s=>s.isOpen&&!s.isMinimized&&s.refresh()),t&&(this.ui.hidden=e,I(this.ui))}updateLauncher(){if(this.launcherCount){const e=[...this.panels.values()].filter(t=>t.isOpen).length;this.launcherCount.textContent=`${e}/${this.panels.size}`}}openMenu(){if(!this.menu||!this.launcher)return;this.renderMenu(),this.menu.hidden=!1;const e=this.launcher.getBoundingClientRect(),t=this.menu.getBoundingClientRect(),i=e.bottom+6+t.height<=window.innerHeight;this.menu.style.left=`${b(e.left,8,window.innerWidth-t.width-8)}px`,this.menu.style.top=`${i?e.bottom+6:Math.max(8,e.top-6-t.height)}px`}closeMenu(){this.menu&&(this.menu.hidden=!0)}renderMenu(){const e=this.menu;if(!e)return;e.replaceChildren(),this.panels.size===0&&e.append(d("div","dbo-menu-empty","No debug panels yet")),this.panels.forEach(i=>{const s=i.isMinimized?"minimized":i.isDirty?"unsaved":"";e.append(this.menuItem(i.title,i.isOpen,s,()=>{i.toggleOpen(),i.isOpen&&this.show()}))}),e.append(d("div","dbo-menu-sep"));const t=[...this.panels.values()].some(i=>i.isOpen);e.append(this.menuItem(t?"Close all panels":"Open all panels",null,"",()=>{this.panels.forEach(i=>t?i.close():i.open()),t||this.show()})),e.append(this.menuItem("Collapse all",null,"panels + folders",()=>{this.panels.forEach(i=>{i.collapseAll(),i.setMinimized(!0)})})),e.append(this.menuItem("Reset layout",null,"",()=>{var i,s;this.panels.forEach(n=>{n.dock(),n.setMinimized(!1),n.open()}),this.ui.launcher=null,(i=this.launcher)==null||i.style.removeProperty("left"),(s=this.launcher)==null||s.style.removeProperty("top"),I(this.ui),this.show(),this.closeMenu()}))}menuItem(e,t,i,s){const n=d("button","dbo-menu-item");if(n.type="button",t!==null){const o=d("span","dbo-check");n.classList.toggle("is-on",t),t&&o.append(v(p.check,11)),n.append(o)}return n.append(d("span","dbo-menu-label",e)),i&&n.append(d("span","dbo-menu-hint",i)),n.addEventListener("click",()=>{s(),this.menu&&!this.menu.hidden&&this.renderMenu()}),n}}export{A as DebugOverlay};
