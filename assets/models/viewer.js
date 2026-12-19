import { createSky } from './sky.js';
import { freeCamera } from './free-camera.js?v=4';
import { photoMode } from './photo-mode.js';
import { reveal } from './reveal.js';
import { solarControls } from '../../js/solar-controls.js?v=2';
import { finishExterior, setSunlight } from '../../js/exterior-materials.js?v=7';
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
const backdrop = createSky();
// Rear asphalt from 20260709-Rey-SKP, group 537, [Blacktop Old 02].
// The 27 coplanar faces share this perimeter (plan X, Y, elevation in metres).
// Keep the modelled ends of all three branches and the jog at the playground.
const roadEdge = [
    [-6.95135, 29.99035, -1.41426],
    [-4.21632, 32.52971, -1.82758],
    [2.83035, 39.07140, -2.89244],
    [6.80590, 42.76206, -3.49320],
    [11.24280, 46.87863, -4.16355],
    [11.58095, 46.57626, -4.18006],
    [11.95513, 46.24166, -4.19833],
    [13.82759, 44.56733, -4.28975],
    [16.83200, 46.58628, -4.70054],
    [18.44703, 47.65331, -4.92033],
    [22.37405, 50.28829, -5.45704],
    [22.79920, 50.57356, -5.51515],
    [24.86287, 51.95825, -5.79719],
    [25.26319, 52.22686, -5.85190],
    [25.52324, 52.40135, -5.88744],
    [25.54152, 52.37222, -5.88762],
];
const roadOutside = [
    [-6.94176, 29.94878, -1.41288],
    [-8.05657, 28.91411, -1.24443],
    [-42.88369, 8.12738, 3.37052],
    [-43.90710, 9.84570, 3.37541],
    [-44.91970, 11.57047, 3.37886],
    [-10.46309, 32.13605, -1.18699],
    [8.31867, 49.56767, -4.02495],
    [-41.05702, 93.72098, -1.61427],
    [-35.77827, 99.67085, -2.47087],
    [14.56680, 54.65070, -4.92887],
    [85.90849, 102.42490, -14.67385],
    [89.50591, 95.20618, -14.62489],
    [29.45828, 54.99509, -6.42263],
];
const lotSides = [
    // Meet the rear parking slab inside its edge, above the underside.
    [32.0923, 41.9693, -5.63],
    [32.6818, 41.9753, -5.63],
    [36.3053, 44.1851, -5.63],
    [40.4058, 45.1795, -5.63],
    [45.8097, 37.1572, -5.63],
    [46.9546, 36.8282, -5.63],
    [33.9, 26.4],
    [31.7, 24.6],
    [31.5, 24],
    [49.3, 0],
    [38.5, -1.4],
    [26.6, -2.5],
    [0, 0],
];
const bearing = (52.25 * Math.PI) / 180;
function grade(x, y) {
    const front = -0.064 * x;
    const fall = Math.max(0, y - 4) * 0.098;
    return T.MathUtils.clamp(front - fall, -5.64, 0.18);
}
// Cut the lot and road out of the surroundings together. Sharing the road
// perimeter keeps the sloping asphalt flush with the terrain on both sides.
const positions = [];
const indices = [];
const asphalt = [];
function surface(perimeter, hole = [], isAsphalt = false) {
    const offset = positions.length / 3;
    const xy = ([x, y]) => new T.Vector2(x, y);
    const triangles = T.ShapeUtils.triangulateShape(perimeter.map(xy), hole.length ? [hole.map(xy)] : []);
    for (const [x, y, z] of [...perimeter, ...hole]) {
        positions.push(x - 15.65, y - 20.7, z === undefined ? grade(x, y) + 0.65 : z + 1);
        asphalt.push(Number(isAsphalt));
    }
    for (const [a, b, c] of triangles) indices.push(offset + a, offset + b, offset + c);
}
surface(
    [[-296, -296], [-296, 296], [296, 296], [296, -296]],
    [roadEdge[0], ...roadOutside, roadEdge.at(-1), ...lotSides],
);
// Extend the outer edge beyond free-camera range without changing grades near the lot.
surface(
    [[-900, -900], [-900, 900], [900, 900], [900, -900]],
    [[-296, -296], [-296, 296], [296, 296], [296, -296]],
);
surface([...roadEdge, ...roadOutside.slice().reverse()], [], true);
// The GLB slab is inset from the paving and the road drops below it at
// the low corner. Lap the terrain under the paving, keeping the asphalt fixed.
const underPaving = roadEdge
    .slice(1)
    .reverse()
    .map(([x, y]) => [x, y - 0.5, -5.615]);
surface([...roadEdge, lotSides[0], ...underPaving]);
const skirt = new T.BufferGeometry();
skirt.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
skirt.setAttribute('isAsphalt', new T.Float32BufferAttribute(asphalt, 1));
skirt.setIndex(indices);
skirt.computeVertexNormals();
const ground = new T.Mesh(skirt, new T.MeshStandardMaterial({ roughness: 0.98, side: T.DoubleSide }));
ground.rotation.order = 'YXZ';
ground.rotation.x = -Math.PI / 2;
ground.rotation.y = Math.PI / 2 - bearing;
ground.receiveShadow = true;
ground.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, backdrop.uniforms);
    shader.vertexShader =
        'attribute float isAsphalt; varying float rearRoad; varying vec2 planXY;\n' +
        shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nrearRoad=isAsphalt; planXY=position.xy+vec2(15.65,20.70);',
        );
    shader.fragmentShader =
        backdrop.shader +
        'varying float rearRoad; varying vec2 planXY;\n' +
        shader.fragmentShader.replace(
            '#include <color_fragment>',
            `#include <color_fragment>
 vec2 p = planXY;
 float s = abs(p.y+5.6+clamp(min(.095*p.x,4.94-.092*p.x),0.,2.5));
 float t = abs(p.y-.70*(p.x-52.)+5.6)*.82;
 float street = mix(s,t,smoothstep(51.,53.,p.x));
 float n = fract(sin(dot(floor(p*32.), vec2(41.32,19.89)))*4873.);
 vec3 base = vec3(.54,.553,.563)*(.987+.026*n);
 vec3 asphalt = vec3(.165,.176,.206)+.035*n;
 vec3 pavement = vec3(.57,.54,.49)*(.94+.08*n);
 vec3 road = mix(asphalt,pavement,smoothstep(3.92,4.06,street));
 road += vec3(.26)*(1.-smoothstep(.02,.10,abs(street-3.8)));
 vec3 surroundings = mix(road,base,smoothstep(5.6,5.9,street));
 diffuseColor.rgb *= mix(surroundings,asphalt,rearRoad);
 `,
        ).replace(
            '#include <opaque_fragment>',
            `// Keep the site and nearby streets solid. Fade distant ground into
             // the same sky colour on both sides of the 360-degree seam.
             float reach = length(planXY-vec2(15.65,20.70));
             float mist = smoothstep(40.,173.,reach)*smoothstep(27.,152.,length(vViewPosition));
             vec3 ray = normalize(-vViewPosition)*mat3(viewMatrix);
             outgoingLight = mix(outgoingLight,skyRadiance(ray,0.),mist);
             #include <opaque_fragment>`,
        );
};
sc.add(ground);
const plan = (x, y, z) =>
    new T.Vector3(
        x * Math.sin(bearing) - y * Math.cos(bearing),
        z,
        -x * Math.cos(bearing) - y * Math.sin(bearing),
    );
const sky = backdrop.mesh;
sc.add(sky);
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
        ground.visible = true;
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

const boomButton = document.querySelector('#boom');
let arm, cabinet, boomAxis, boomTap;
let raised = false, progress = 0, lastMotion = 0;
function toggleBarrier() {
    if (!arm) return;
    raised = !raised;
    boomButton.textContent = raised ? '放下欄杆' : '升起欄杆';
    lastMotion = performance.now();
}
boomButton.onclick = toggleBarrier;
function moveBarrier(ms) {
    if (!arm || progress === Number(raised)) return;
    const step = reducedMotion.matches ? 1 : Math.max(0, ms - lastMotion) / 1150;
    lastMotion = ms;
    progress = T.MathUtils.clamp(progress + (raised ? step : -step), 0, 1);
    const eased = progress * progress * (3 - 2 * progress);
    arm.quaternion.setFromAxisAngle(boomAxis, eased * T.MathUtils.degToRad(88));
    r.shadowMap.needsUpdate = true;
    draw();
}
function hitsBarrier(e) {
    if (!arm || !cabinet) return false;
    const ray = new T.Raycaster();
    ray.setFromCamera({ x: 2 * e.clientX / innerWidth - 1, y: 1 - 2 * e.clientY / innerHeight }, cam);
    const hit = ray.intersectObjects([arm, cabinet], false)[0];
    if (!hit) return false;
    // Only test occlusion when the ray actually crosses the barrier.
    ray.far = hit.distance;
    return (ray.intersectObject(arm.parent)[0]?.distance ?? Infinity) >= hit.distance - .01;
}

function tick(ms) {
    if (!document.hidden) moveBarrier(ms);
    if (flight.active && !document.hidden) flight.tick(ms);
    else if (autoOrbit && focus === 0 && !document.hidden) {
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
const garageView = 8;
const motorcycleView = 9;
const presets = [
    [117, 0, 170, 26, 22],
    [107, 34, 183, 21, 0],
    [304, 12, 178, 26, 0],
    [142.25, 0, 152, 26, 8],
    [142.25, 0, 13.6, 3.43, 1.58],
    [93, 31, 90, 48, 0],
    [75, 30, 10.9, -3.25, 0],
    [57, 1, 15.8, 1.62, 0],
    [142.25, 6, 15, 1.95, 0], // 停車場入口
    [121, 32, 15.4, -4.15, 0], // 機車區
];
let baseFov = cam.fov;
function orbitCamera() {
    // setViewOffset changes cam.aspect, so use the viewport for reproducible framing.
    const aspect = innerWidth / innerHeight;
    // Widen the view before backing into the trees on portrait displays.
    const portrait = focus === 6 ? T.MathUtils.clamp((0.89 - aspect) / 0.43, 0, 1) : 0;
    const a = ((az + intro * -4) * Math.PI) / 180,
        e = (Math.min(88, el + portrait * 14) * Math.PI) / 180;
    const minAspect = focus === garageView ? 0.84 : focus === 4 ? 0.64 : 0.73;
    const d = dist * (focus === 6 ? 1 + portrait * 0.18 : Math.max(1, minAspect / aspect));
    const k = Math.min(lift, d * 0.27);
    const [x, y] = {
        4: [-0.03, -13.7],
        5: [1, 0],
        6: [7.95, 20.6],
        7: [-7.6, -18.45],
        [garageView]: [10.89, -14.35],
        [motorcycleView]: [15.15, 23.05],
    }[focus] || [0, 0];
    const target = plan(x, y, cy - k + intro * 1.2);
    cam.position
        .set(d * Math.cos(e) * Math.sin(a), d * Math.sin(e), -d * Math.cos(e) * Math.cos(a))
        .add(target);
    cam.position.y = Math.max(focus === 6 || focus === motorcycleView ? -3.6 : 0.85, cam.position.y);
    cam.lookAt(target);
    baseFov =
        focus === 6
            ? 43 + portrait * 25
            : focus === 7 || focus === garageView || focus === motorcycleView
              ? 36
              : focus === 4
                ? 50.5 + intro * 27
                : 29 + intro * 0.35;
    // Recompute the shifted lens at the new FOV. The central ray keeps
    // the same slope k / d, even in the entrance and facade views.
    cam.fov = photo.fov(baseFov);
    const sy = (k * innerHeight) / (d * 2 * Math.tan((cam.fov * Math.PI) / 360));
    // Keep the building below the sliders on narrow portrait displays.
    const panel = document.querySelector('#xs-panel');
    const inset =
        !photo.active && !panel.hidden && innerWidth <= 630 && innerHeight > innerWidth
            ? Math.max(0, panel.getBoundingClientRect().bottom - 34)
            : 0;
    const viewHeight = innerHeight - inset;
    const scale = viewHeight / innerHeight;
    // Keep the garage sign clear of the open solar panel on desktop.
    const shift = focus === garageView && !photo.active && innerWidth >= 1024 ? panel.offsetWidth / 2 : 0;
    cam.setViewOffset(innerWidth, viewHeight, shift, -sy * scale - inset, innerWidth, innerHeight);
    return d;
}
// A fixed close-up near plane cannot resolve millimetre offsets at tower
// distances. Use the clearance to the whole site, not the orbit target, so
// nearby balconies, trees and the garage stay visible in free flight.
const siteBounds = new T.Box3();
const terrainRay = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
function updateDepthRange() {
    const minNear = flight.active ? .055 : .14;
    let near = Math.min(24, siteBounds.distanceToPoint(cam.position) * .1);
    // The surrounding road extends beyond the GLB and reaches Y = 4.38 m.
    // Only sample that low-poly surface when it can approach the near plane.
    if (near > minNear && cam.position.y < 4.4 + 2 * near) {
        terrainRay.ray.origin.set(cam.position.x, 5, cam.position.z);
        const terrain = terrainRay.intersectObject(ground, false)[0];
        if (terrain) near = Math.min(near, (cam.position.y - terrain.point.y) * .5);
    }
    near = Math.max(minNear, near);
    if (cam.near !== near) {
        cam.near = near;
        cam.updateProjectionMatrix();
    }
}
function draw() {
    if (!ready) return;
    if (flight.active) {
        cam.fov = photo.fov(baseFov);
        flight.project();
    }
    const d = flight.active ? cam.position.length() : orbitCamera();
    updateDepthRange();
    if (r.shadowMap.needsUpdate && d < 75) frame(0);
    mirrors();
    frame(performance.now() * 0.001);
}
const flight = freeCamera(cam, canvas, draw, () => {
    drag.clear();
    setOrbit(false);
    draw();
});
function resize() {
    r.setPixelRatio(Math.min(2, devicePixelRatio));
    r.setSize(innerWidth, innerHeight);
    draw();
    if (photo.active) photo.sync();
}
function illuminate(light) {
    solar = light;
    const { dusk } = light;
    document.body.classList.toggle('night', dusk > 0.5);
    document.querySelector('#time').textContent = dusk > 0.5 ? '☀　日景' : '☾　夜景';
    if (!exterior) return;
    setSunlight({ sun, hemi, exterior }, light);
    for (const [m, day, night] of lights) m.emissive.lerpColors(day, night, dusk);
    backdrop.update(light);
    ground.material.color.set(0xe0e1df).lerp(new T.Color(0x657490), dusk);
    for (const { lamp, power } of gardenLights) lamp.intensity = power * dusk;
    r.shadowMap.needsUpdate = true;
    draw();
}
function view(i) {
    focus = i;
    boomButton.hidden = i !== motorcycleView || !arm;
    setOrbit(autoOrbit);
    document.body.classList.toggle('close', i === 4 || i === 3 || i >= 6);
    [az, el, dist, cy, lift] = presets[i];
    document.querySelectorAll('nav button').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
    draw();
    if (photo.active) photo.sync();
}
document.querySelectorAll('nav button').forEach((b, i) => (b.onclick = () => view(i)));
const drag = new Map();
const solarHost = document.querySelector('.xs-solar');
const controls = solarControls(solarHost, illuminate);
const photo = photoMode(canvas, cam, draw, takeControl);
solarHost.addEventListener('panelresize', draw);
// The date and time inputs handle their own keys while the panel is open.
solarHost.addEventListener('keydown', (e) => {
    if (flight.active && document.querySelector('#xs-panel').hidden) flight.key(e);
}, true);
document.querySelector('#time').onclick = () => controls.setMinute(solar.dusk > 0.5 ? 540 : 1200);
const hideUI = document.querySelector('#hide-ui');
const viewTools = document.querySelector('#view-tools');
const uiHint = document.querySelector('#ui-hint');
let uiHidden = false, hintTimer, restoreTimer, tapStart;
function setUIHidden(hidden) {
    clearTimeout(hintTimer);
    clearTimeout(restoreTimer);
    restoreTimer = null;
    tapStart = null;
    uiHidden = hidden;
    document.body.classList.toggle('ui-hidden', hidden);
    window.frameElement?.dispatchEvent(new CustomEvent('modelui', { detail: { hidden } }));
    uiHint.hidden = !hidden;
    if (hidden) {
        window.focus();
        hintTimer = setTimeout(() => { uiHint.hidden = true; }, 1700);
    }
    // Restore or remove the space reserved for the solar panel.
    if (!document.querySelector('#xs-panel').hidden && (innerWidth <= 630 || focus === garageView)) draw();
}
hideUI.onclick = () => setUIHidden(true);
window.addEventListener('keydown', (e) => {
    if (viewTools.hidden || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (key !== 'h' && key !== 'p' && key !== 'g' && !(uiHidden && key === 'escape')) return;
    if (e.target.isContentEditable || e.target.matches?.('textarea, select, input:not([type=range]):not([type=number])')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (key === 'g') toggleBarrier();
    else if (key === 'p') photo.capture();
    else setUIHidden(!uiHidden);
}, true);
window.onresize = resize;
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
    if (uiHidden) {
        // A single tap restores the UI. Leave double taps for camera navigation.
        tapStart = !restoreTimer && !drag.size && e.button === 0 ? e : null;
        clearTimeout(restoreTimer);
        restoreTimer = null;
    } else takeControl();
    boomTap = !uiHidden && !drag.size && e.button === 0 ? e : null;
    canvas.setPointerCapture(e.pointerId);
    drag.set(e.pointerId, e);
    if (flight.active) flight.down(e, drag.size);
};
canvas.addEventListener('pointerup', (e) => {
    if (boomTap?.pointerId === e.pointerId) {
        boomTap = null;
        if (hitsBarrier(e)) toggleBarrier();
    }
    if (tapStart?.pointerId !== e.pointerId) return;
    tapStart = null;
    restoreTimer = setTimeout(() => setUIHidden(false), 340);
});
canvas.onlostpointercapture = canvas.onpointercancel = canvas.onpointerup = (e) => drag.delete(e.pointerId);
const clamp = T.MathUtils.clamp;
canvas.onpointermove = (e) => {
    const last = drag.get(e.pointerId);
    if (!last) return;
    if (boomTap && Math.hypot(e.clientX - boomTap.clientX, e.clientY - boomTap.clientY) > 5) boomTap = null;
    if (uiHidden) {
        if (tapStart && Math.hypot(e.clientX - tapStart.clientX, e.clientY - tapStart.clientY) < 6) return;
        tapStart = null;
        takeControl();
    }
    const other = [...drag.values()].find((t) => t !== last);
    if (flight.active) {
        drag.set(e.pointerId, e);
        flight.drag(e, last, other);
        return;
    }
    if (other) {
        const len = (p) => Math.max(6, Math.hypot(p.clientX - other.clientX, p.clientY - other.clientY));
        dist = clamp((dist * len(last)) / len(e), focus >= 6 ? 2 : focus === 4 ? 4 : 22, 260);
    } else if (e.shiftKey || e.buttons === 2) {
        cy = clamp(cy + (e.clientY - last.clientY) * dist * 0.0006, focus === motorcycleView ? -4.55 : focus === 6 ? -3.4 : 1.25, 55);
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
    if (flight.active) return flight.wheel(e);
    dist = clamp(dist * Math.exp(e.deltaY * 0.0011), focus >= 6 ? 2 : focus === 4 ? 4 : 22, 260);
    draw();
};
canvas.ondblclick = (e) => {
    if (hitsBarrier(e)) return;
    if (!flight.active) view(0);
    else if (e.pointerType !== 'touch' && !e.sourceCapabilities?.firesTouchEvents) flight.approach(e);
};
window.onkeydown = (e) => {
    if (flight.active) return flight.key(e);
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
        : await loader.loadAsync('./lamour-exterior.glb?v=26');
    gl.scene.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m.name === 'Barrier cabinet') cabinet = o;
        if (m.userData.boomPivot) {
            arm = o;
            const pivot = plan(...m.userData.boomPivot);
            arm.geometry.translate(-pivot.x, -pivot.y, -pivot.z);
            arm.position.copy(pivot);
            boomAxis = plan(...m.userData.boomDirection, 0).cross(cam.up).normalize();
        }
        if (m.userData.lamourGlow)
            lights.push([m, m.emissive.clone(), new T.Color().fromArray(m.userData.lamourGlow)]);
    });
    siteBounds.setFromObject(gl.scene);
    sc.add(gl.scene);
    exterior = finishExterior(gl.scene, { sky: backdrop });
    await exterior.ready;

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
    flight.enable(gl.scene, ground);
    viewTools.hidden = false;
    if (embedded) window.frameElement.dispatchEvent(new Event('modelready'));
    window.ready = true;
    requestAnimationFrame(tick);
}
loadModel().catch(showModelError);
