import { reveal } from './reveal.js';
import { solarControls } from '../../js/solar-controls.js';
import { finishExterior, setSunlight } from '../../js/exterior-materials.js?v=5';
import * as T from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
const canvas = r.domElement;
document.body.prepend(canvas);
r.shadowMap.enabled = true;
r.shadowMap.type = T.PCFSoftShadowMap;
r.shadowMap.autoUpdate = false;
const sc = new T.Scene();
const cam = new T.PerspectiveCamera(29, 1, 0.14, 700);
const sun = new T.DirectionalLight(0xfff3e0, 2.25);
sun.position.set(0, 100, 0);
sun.target.position.y = 24;
sc.add(sun, sun.target);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -55, right: 55, top: 56, bottom: -56, near: 1, far: 475 });
sun.shadow.camera.updateProjectionMatrix();
sun.shadow.normalBias = 0.019;
sun.shadow.bias = -0.00011;
sun.shadow.radius = 2;
const hemi = new T.HemisphereLight(0xfffdff, 0xb3bacd, 2.3);
sc.add(hemi);
// The public viewer extends the sloping streets beyond the survey boundary.
// Keep this illustrative context out of the georeferenced map layer.
const outline = [
    [-7, 30.1],
    [10.9, 46.6],
    [11.5, 46.6],
    [13.5, 44.8],
    [14.1, 44.8],
    [25.5, 52.2],
    [32.1, 42],
    [32.7, 42],
    [36.3, 44.2],
    [40.4, 45.2],
    [45.8, 37.2],
    [47.1, 36.8],
    [33.9, 26.4],
    [31.7, 24.6],
    [31.5, 24],
    [49.3, 0],
    [38.5, -1.4],
    [26.6, -2.5],
    [0, 0],
];
const verge = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, y)));
const outer = new T.Shape(
    [
        [-296, -296],
        [-296, 296],
        [296, 296],
        [296, -296],
    ].map(([x, y]) => new T.Vector2(x, y)),
);
outer.holes.push(verge);
const skirt = new T.ShapeGeometry(outer);
const bearing = (52.25 * Math.PI) / 180;
function grade(x, y) {
    const front = -0.064 * x;
    const fall = Math.max(0, y - 4) * 0.098;
    return T.MathUtils.clamp(front - fall, -5.64, 0.18);
}
// Street height is measured relative to 1F rather than the foot of the retaining wall.
const points = skirt.attributes.position;
for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
        y = points.getY(i);
    points.setXYZ(i, x - 15.65, y - 20.7, grade(x, y) + 0.65);
}
skirt.computeVertexNormals();
const ground = new T.Mesh(skirt, new T.MeshStandardMaterial({ roughness: 0.98, side: T.DoubleSide }));
ground.rotation.order = 'YXZ';
ground.rotation.x = -Math.PI / 2;
ground.rotation.y = Math.PI / 2 - bearing;
ground.receiveShadow = true;
ground.material.onBeforeCompile = (shader) => {
    shader.vertexShader =
        'varying vec2 planXY;\n' +
        shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nplanXY=position.xy+vec2(15.65,20.70);',
        );
    shader.fragmentShader =
        'varying vec2 planXY;\n' +
        shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
 vec2 p = planXY;
 float s = abs(p.y+5.6+clamp(min(.095*p.x,4.94-.092*p.x),0.,2.5));
 float t = abs(p.y-.70*(p.x-52.)+5.6)*.82;
 float street = mix(s,t,smoothstep(51.,53.,p.x));
 float n = fract(sin(dot(floor(p*32.), vec2(41.32,19.89)))*4873.);
 float meadow = clamp(.48+.12*sin(p.x*.73)*sin(p.y*.51)+n*.18,.3,.8);
 vec3 turf = mix(vec3(.115,.182,.084),vec3(.31,.405,.18),meadow);
 vec3 asphalt = vec3(.165,.176,.206)+.035*n;
 vec3 pavement = vec3(.57,.54,.49)*(.94+.08*n);
 vec3 road = mix(asphalt,pavement,smoothstep(3.92,4.06,street));
 road += vec3(.26)*(1.-smoothstep(.02,.10,abs(street-3.8)));
 diffuseColor.rgb *= mix(road,turf,smoothstep(5.6,5.9,street));
 `,
        );
};
sc.add(ground);
sc.fog = new T.Fog(0xf1eeea, 145, 360);
// Match the reflected sky to the horizon. The low garden view borrows a distant
// tree line from the same environment as the lobby glazing.
const sky = new T.Mesh(
    new T.SphereGeometry(525, 40, 24),
    new T.ShaderMaterial({
        depthWrite: false,
        side: T.BackSide,
        uniforms: {
            clouds: { value: null },
            forest: { value: null },
            dusk: { value: 0 },
            sunlight: { value: new T.Vector3() },
            warmth: { value: 0 },
            garden: { value: 0 },
        },
        vertexShader: `
 varying vec3 ray;
 void main(){
   ray=position;
   gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);
 }`,
        fragmentShader: `
 varying vec3 ray;
 uniform sampler2D clouds,forest;
 uniform float dusk,garden,warmth;
 uniform vec3 sunlight;
 void main(){
   vec3 d=normalize(ray);
   float h=clamp(d.y*1.87,0.,1.);
   float a=atan(d.z,d.x)*.159155+.675;
   vec2 uv=d.xz/(.19+max(d.y,0.))*.34;
   float c=texture2D(clouds,uv).b*.68+texture2D(clouds,uv*3.1).b*.32;
   vec3 blue=mix(vec3(.85,.92,.98),vec3(.14,.41,.74),pow(h,.68));
   // Soft western afterglow below a deep blue sky, fixed to the world during orbit.
   float west = pow(max(0.,dot(d,normalize(vec3(-1.,0.,-.19)))),8.);
   float altitude = max(0.,d.y);
   float low = exp(-altitude*18.);
   vec3 evening = mix(vec3(.001,.004,.014),vec3(.042,.148,.33),exp(-altitude*7.8));
   evening += low*vec3(.115,.115,.118);
   evening += west*(low*vec3(1.19,.71,.30)+vec3(.037,.139,.30)*exp(-altitude*6.8));
   float wisps = texture2D(clouds,vec2(a*7.,d.y*10.+sin(a*37.699)*.24)).b;
   evening *= 1.+(wisps-.5)*.55*west;
   evening += vec3(.12,.061,.031)*west*smoothstep(.54,.77,wisps)*exp(-9.*altitude);
   float haze=smoothstep(.52,.81,c)*.39*smoothstep(.0,.17,h);
   vec3 color=mix(mix(blue,vec3(1.),haze),evening*(1.+haze*.25),dusk);
   float toward=max(0.,dot(d,sunlight));
   float horizon=warmth*(1.-dusk)*pow(1.-h,2.);
   color=mix(color,vec3(1.,.47,.20),horizon*(.24+.58*pow(toward,5.)));
   color+=vec3(1.,.81,.51)*smoothstep(0.,.035,sunlight.y)*
          (.42*pow(toward,65.)+1.2*smoothstep(.99996,.99999,toward));
   vec3 trees = texture2D(forest,vec2(a*6.+.421,.531+d.y*2.95)).rgb;
   float hazeBand = smoothstep(-.04,.012,d.y);
   trees = mix(vec3(.085,.14,.083),trees*vec3(.72,.88,.71)*1.24,hazeBand);
   color = mix(color,trees,garden*(1.-smoothstep(.008,.065,d.y))*(1.-dusk));
   // Two staggered rows keep the photographed sky out of the night skyline.
   float front = texture2D(forest,vec2(a*13.+.421,.485+d.y*8.5)).g;
   float back = texture2D(forest,vec2(a*17.+.03,.468+d.y*7.5)).g;
   float canopy = 1.-smoothstep(.036,.22,min(front,back));
   float edge = .017+.018*texture2D(clouds,vec2(a*15.,.28)).b;
   float silhouette = mix(1.,canopy,smoothstep(.007,.02,d.y))*(1.-smoothstep(edge,edge+.002,d.y));
   vec3 leaves = vec3(.006,.014,.01)*(.78+min(.78,4.*front));
   color = mix(color,leaves,silhouette*dusk*smoothstep(0.,.97,garden));
   gl_FragColor=vec4(color,1.);
   #include <colorspace_fragment>
 }`,
    }),
);
sky.frustumCulled = false;
sky.renderOrder = -10;
sc.add(sky);

const plan = (x, y, z) =>
    new T.Vector3(
        x * Math.sin(bearing) - y * Math.cos(bearing),
        z,
        -x * Math.cos(bearing) - y * Math.sin(bearing),
    );
const gardenLights = [
    [-3.13, -15.78, 2.85, 1.5],
    [3.03, -15.78, 2.85, 1.5],
    [-8.3, -17.1, 1.25, 10],
    [6.7, -17.0, 1.35, 12],
    [10.55, 18.5, -2.4, 16],
    [1.2, 18.4, -1.7, 20],
    [14.6, -17.8, 0.85, 18],
].map(([x, y, z, power]) => {
    const lamp = new T.PointLight(0xffc586, 0, 8, 2);
    lamp.position.copy(plan(x, y, z));
    sc.add(lamp);
    return { lamp, power };
});
const reflected = new T.PerspectiveCamera();
const frustum = new T.Frustum();
const mirrorPlanes = {
    front: new T.Plane(plan(0, -1, 0), -13.7),
};
let exterior;
function mirrors() {
    cam.updateMatrixWorld();
    frustum.setFromProjectionMatrix(
        new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );

    for (const [name, mirror] of Object.entries(exterior.mirrors)) {
        const { mesh, xsProjection, xsMirror, xsMirrorMix } = mirror;
        const plane = mirrorPlanes[name];
        const distance = plane.distanceToPoint(cam.position);

        xsMirrorMix.value = 0;
        if (distance <= 0 || !frustum.intersectsObject(mesh)) continue;
        const range = cam.position.distanceTo(mesh.geometry.boundingSphere.center);
        if (range > 68) continue;

        const target = (mirror.target ??= new T.WebGLRenderTarget(1024, 768));
        reflected.position.copy(cam.position).addScaledVector(plane.normal, -2 * distance);
        reflected.up.copy(cam.up).reflect(plane.normal);
        reflected.lookAt(cam.getWorldDirection(new T.Vector3()).reflect(plane.normal).add(reflected.position));
        reflected.projectionMatrix.copy(cam.projectionMatrix);
        reflected.updateMatrixWorld();
        xsProjection.value.multiplyMatrices(reflected.projectionMatrix, reflected.matrixWorldInverse);
        // Keep the plaza and tree reflections, omitting the infinite backdrop at the entrance.
        const showGround = ground.visible;
        ground.visible = false;
        sky.visible = false;
        mesh.visible = false;
        exterior.trim.visible = false;
        r.clippingPlanes = [plane];
        r.setRenderTarget(target);
        exterior.update(reflected, performance.now() * 0.001);
        r.render(sc, reflected);
        r.setRenderTarget(null);
        r.clippingPlanes = [];
        ground.visible = showGround;
        sky.visible = true;
        mesh.visible = true;
        exterior.trim.visible = true;
        xsMirror.value = target.texture;
        xsMirrorMix.value = 0.85;
    }
}
function frame(seconds) {
    exterior.update(cam, seconds);
    r.render(sc, cam);
}
// Orbit the camera only. True north, solar direction and cached shadows stay fixed.
const orbit = document.querySelector('#orbit');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const degreesPerSecond = 5;
let autoOrbit = !reducedMotion.matches;
let orbitTime = 0;
function setOrbit(enabled) {
    autoOrbit = enabled;
    orbitTime = 0;
    orbit.hidden = focus !== 0;
    orbit.setAttribute('aria-pressed', String(enabled));
    orbit.querySelector('span').textContent = enabled ? '暫停旋轉' : '自動旋轉';
}
function takeControl() {
    if (focus === 0 && autoOrbit) setOrbit(false);
}
orbit.onclick = () => setOrbit(!autoOrbit);
document.addEventListener('visibilitychange', () => {
    orbitTime = 0;
});
reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) setOrbit(false);
});

function tick(ms) {
    if (autoOrbit && focus === 0 && !document.hidden) {
        if (orbitTime) {
            const dt = Math.min(100, ms - orbitTime) / 1000;
            az = (az - degreesPerSecond * dt) % 360;
            draw();
        }
        orbitTime = ms;
    }
    requestAnimationFrame(tick);
}
const lights = [];
let intro = 0,
    focus = 0,
    solar,
    ready = false,
    az = 78,
    el = 0,
    dist = 157,
    cy = 27,
    lift = 21;
const presets = [
    [117, 0, 170, 26, 22],
    [107, 34, 183, 21, 0],
    [304, 12, 178, 26, 0],
    [142.25, 0, 152, 26, 8],
    [142.25, 0, 13.6, 3.43, 1.58],
    [93, 31, 90, 48, 0],
    [75, 30, 10.9, -3.25, 0],
    [57, 1, 15.8, 1.62, 0],
];
const horizon = new T.Color(),
    forestEdge = new T.Color();
const draw = () => {
    if (!ready) return;
    // setViewOffset changes cam.aspect, so use the viewport for reproducible framing.
    const aspect = innerWidth / innerHeight;
    // Widen the view before backing into the trees on portrait displays.
    const portrait = focus === 6 ? T.MathUtils.clamp((0.89 - aspect) / 0.43, 0, 1) : 0;
    const a = ((az + intro * -4) * Math.PI) / 180,
        e = (Math.min(88, el + portrait * 14) * Math.PI) / 180;
    const d = dist * (focus === 6 ? 1 + portrait * 0.18 : Math.max(1, (focus === 4 ? 0.64 : 0.73) / aspect));
    const k = Math.min(lift, d * 0.27);
    const [x, y] = { 4: [-0.03, -13.7], 5: [1, 0], 6: [7.95, 20.6], 7: [-7.6, -18.45] }[focus] || [0, 0];
    const target = plan(x, y, cy - k + intro * 1.2);
    cam.position
        .set(d * Math.cos(e) * Math.sin(a), d * Math.sin(e), -d * Math.cos(e) * Math.cos(a))
        .add(target);
    cam.position.y = Math.max(focus === 6 ? -3.6 : 0.85, cam.position.y);
    cam.lookAt(target);
    cam.fov =
        focus === 6
            ? 43 + portrait * 25
            : focus === 7
              ? 36
              : focus === 4
                ? 50.5 + intro * 27
                : 29 + intro * 0.35;
    const sy = (k * innerHeight) / (d * 2 * Math.tan((cam.fov * Math.PI) / 360));
    // Keep the building below the sliders on narrow portrait displays.
    const panel = document.querySelector('#xs-panel');
    const inset =
        !panel.hidden && innerWidth <= 630 && innerHeight > innerWidth
            ? Math.max(0, panel.getBoundingClientRect().bottom - 34)
            : 0;
    const viewHeight = innerHeight - inset;
    const scale = viewHeight / innerHeight;
    cam.setViewOffset(innerWidth, viewHeight, 0, -sy * scale - inset, innerWidth, innerHeight);
    const garden = focus >= 6 && d < 20 && el < 25;
    sky.material.uniforms.garden.value = garden ? 1 : T.MathUtils.clamp((14 - el) / 14, 0, 0.97);
    sc.fog.color.copy(horizon).lerp(forestEdge, sky.material.uniforms.garden.value);
    ground.visible = true;
    sc.fog.near = d + 36;
    sc.fog.far = d + 109;
    if (r.shadowMap.needsUpdate && d < 75) frame(0);
    mirrors();
    frame(performance.now() * 0.001);
};
function resize() {
    r.setPixelRatio(Math.min(2, devicePixelRatio));
    r.setSize(innerWidth, innerHeight);
    draw();
}
function illuminate(light) {
    solar = light;
    const { dusk, warmth, east, up, north } = light;
    document.body.classList.toggle('night', dusk > 0.5);
    document.querySelector('#time').textContent = dusk > 0.5 ? '☀　日景' : '☾　夜景';
    if (!exterior) return;
    setSunlight({ sun, hemi, exterior }, light);
    for (const [m, day, night] of lights) m.emissive.lerpColors(day, night, dusk);
    const skyParams = sky.material.uniforms;
    skyParams.sunlight.value.set(east, up, -north);
    skyParams.warmth.value = warmth;
    skyParams.dusk.value = dusk;
    for (const { lamp, power } of gardenLights) lamp.intensity = power * dusk;
    forestEdge.set(0x52684e).lerp(new T.Color(0x17231e), dusk);
    horizon
        .set(0xedf4fd)
        .lerp(new T.Color(0xffd9b3), warmth * 0.63)
        .lerp(new T.Color(0x495174), dusk);
    ground.material.color.set(0xe0e1df).lerp(new T.Color(0x8994a8), dusk);
    r.shadowMap.needsUpdate = true;
    draw();
}
function view(i) {
    focus = i;
    setOrbit(autoOrbit);
    document.body.classList.toggle('close', i === 4 || i === 3 || i >= 6);
    [az, el, dist, cy, lift] = presets[i];
    document.querySelectorAll('nav button').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
    draw();
}
document.querySelectorAll('nav button').forEach((b, i) => (b.onclick = () => view(i)));
const solarHost = document.querySelector('.xs-solar');
const controls = solarControls(solarHost, illuminate);
solarHost.addEventListener('panelresize', draw);
document.querySelector('#time').onclick = () => controls.setMinute(solar.dusk > 0.5 ? 540 : 1200);
window.onresize = resize;
canvas.oncontextmenu = (e) => e.preventDefault();
const drag = new Map();
canvas.onpointerdown = (e) => {
    takeControl();
    canvas.setPointerCapture(e.pointerId);
    drag.set(e.pointerId, e);
};
canvas.onlostpointercapture = canvas.onpointercancel = canvas.onpointerup = (e) => drag.delete(e.pointerId);
const clamp = T.MathUtils.clamp;
canvas.onpointermove = (e) => {
    const last = drag.get(e.pointerId);
    if (!last) return;
    const other = [...drag.values()].find((t) => t !== last);
    if (other) {
        const len = (p) => Math.max(6, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY));
        dist = clamp((dist * len(last)) / len(e), focus >= 6 ? 2 : focus === 4 ? 4 : 22, 260);
    } else if (e.shiftKey || e.buttons === 2) {
        cy = clamp(cy + (e.clientY - last.clientY) * dist * 0.0006, focus === 6 ? -3.4 : 1.25, 55);
        lift = 0;
    } else {
        az -= (e.clientX - last.clientX) * 0.32;
        el = clamp(el + (e.clientY - last.clientY) * 0.22, -18, 85);
    }
    drag.set(e.pointerId, e);
    draw();
};
canvas.onwheel = (e) => {
    takeControl();
    e.preventDefault();
    dist = clamp(dist * Math.exp(e.deltaY * 0.0011), focus >= 6 ? 2 : focus === 4 ? 4 : 22, 260);
    draw();
};
canvas.ondblclick = () => view(0);
window.onkeydown = (e) => {
    if (e.key === 'Escape') view(0);
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') takeControl();
    if (e.key === 'ArrowLeft') az -= 8;
    if (e.key === 'ArrowRight') az += 8;
    draw();
};
resize();
// The offline export embeds the same GLB and textures used by the website.
async function loadModel() {
    const loader = new GLTFLoader();
    const data = document.getElementById('data');
    const gl = data
        ? await loader.parseAsync(Uint8Array.from(atob(data.textContent), (c) => c.charCodeAt(0)).buffer, '')
        : await loader.loadAsync('./lamour-exterior.glb?v=5');
    gl.scene.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m.userData.lamourGlow)
            lights.push([m, m.emissive.clone(), new T.Color().fromArray(m.userData.lamourGlow)]);
    });
    sc.add(gl.scene);
    const texture = (name) =>
        data
            ? 'data:image/jpeg;base64,' + document.getElementById(name).textContent
            : './light/' + name + '.jpg';
    exterior = finishExterior(gl.scene, { city: texture('city'), forest: texture('forest') });
    await exterior.ready;
    sky.material.uniforms.clouds.value = exterior.skyMaps.noise;
    sky.material.uniforms.forest.value = exterior.skyMaps.trees.value;

    if (window.frameElement?.dataset.night === 'true') controls.setMinute(1200);
    illuminate(solar);
    ready = true;
    const embedded = window.frameElement?.id === 'ext3dFrame';
    const animate = embedded && !reducedMotion.matches;
    intro = animate ? 1 : 0;
    view(embedded && window.frameElement.dataset.scene === 'entrance' ? 4 : 0);
    document.querySelector('output').hidden = true;
    if (animate) {
        try {
            await reveal(r, sc, cam, sky, ground, (amount) => {
                intro = amount;
                draw();
            });
        } catch (error) {
            console.warn('轉場未完成，直接顯示模型', error);
            intro = 0;
            draw();
        }
    }
    if (embedded) window.frameElement.dispatchEvent(new Event('modelready'));
    window.ready = true;
    requestAnimationFrame(tick);
}
loadModel().catch(showModelError);
