import { createSky } from './sky.js?v=2';
import { turnCompass } from './compass.js';
import { freeCamera } from './free-camera.js?v=5';
import { photoMode } from './photo-mode.js';
import { blendPlan, blendPose, blocked, detour, planPose, unitPose } from './units.js';
import { cutLevel, interiorPlan } from './interior.js?v=17';
import { unitHighlight } from './unit-highlight.js';
import { unitPicker } from './unit-picker.js';
import { reveal } from './reveal.js';
import { solarControls } from '../../js/solar-controls.js?v=3';
import { finishExterior, setSunlight } from '../../js/exterior-materials.js?v=15';
import * as T from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
const r = new T.WebGLRenderer({ antialias: true, alpha: true, stencil: true, preserveDrawingBuffer: true });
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
// Rear asphalt (plan X, Y, elevation in metres): outline of 20260709-Rey-SKP on
// the far side, edge and levels of the landscape model of 20260820 beside the lot,
// 5 cm below its kerb.
// Keep the modelled ends of all three branches and the jog at the playground.
const roadEdge = [
    [-6.720, 30.003, -2.270],
    [-4.109, 32.413, -2.710],
    [2.957, 38.934, -3.840],
    [6.944, 42.613, -4.500],
    [11.708, 47.010, -5.280],
    [14.288, 44.698, -5.204],
    [16.929, 46.439, -5.610],
    [18.545, 47.504, -5.880],
    [22.241, 49.941, -6.490],
    [22.190, 50.010, -6.490],
    [22.870, 50.469, -6.640],
    [24.930, 51.859, -6.645],
    [25.935, 52.536, -6.696],
];
const roadOutside = [
    [-6.94176, 29.94878, -2.205],
    [-8.05657, 28.91411, -2.025],
    [-42.88369, 8.12738, 2.918],
    [-43.90710, 9.84570, 2.930],
    [-44.91970, 11.57047, 2.940],
    [-10.46309, 32.13605, -1.952],
    [8.31867, 49.56767, -4.976],
    [-41.05702, 93.72098, -2.186],
    [-35.77827, 99.67085, -3.096],
    [14.56680, 54.65070, -5.940],
    [85.90849, 102.42490, -16.367],
    [89.50591, 95.20618, -16.341],
    [29.45828, 54.99509, -7.323],
];
const lotSides = [
    // Neighbouring ground and the street kerb beside the lot.
    [32.507, 42.137, -5.630],
    [32.697, 42.253, -5.630],
    [32.735, 42.192, -5.630],
    [34.115, 43.001, -5.630],
    [36.572, 44.591, -5.630],
    [40.782, 45.617, -5.630],
    [44.437, 40.124, -5.630],
    [44.731, 39.536, -5.630],
    [44.845, 39.615, -5.630],
    [45.939, 37.893, -5.630],
    [46.686, 36.935, -5.698],
    [37.803, 29.843, -4.859],
    [33.810, 26.508, -4.470],
    [31.403, 24.497, -4.277],
    [49.534, 0.049, -4.370],
    [38.779, -1.422, -3.619],
    [26.734, -2.468, -2.760],
    [19.439, -1.936, -2.239],
    [19.435, -1.875, -2.239],
    [0.287, 0.037, -0.870],
    [-4.307, 19.771, -1.742],
    [-4.513, 20.994, -1.796],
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
// Looking into one floor. A level plane takes away everything above the cut.
// `open` runs from the closed tower, 0, to the furnished plan, 1.
const layout = interiorPlan(r, sc);
sc.add(layout.root);
const section = { on: false, open: 0, floor: 8, wide: 1, head: 0, foot: 0, home: null, busy: false, tall: 0, rising: null };
const cutPlane = new T.Plane(new T.Vector3(0, -1, 0), 60);
function setSection(open, floor) {
    Object.assign(section, { open, floor });
    layout.root.visible = open > 0;
    if (!open) Object.assign(section, { tall: 0, rising: null }); // It opens at the cut again
    // The walls are back down before the floor closes over them.
    const raised = layout.raise(section.tall * T.MathUtils.smoothstep(open, .7, 1));
    if (!open) return;
    layout.show(floor, open >= .6);
    cutPlane.constant = T.MathUtils.lerp(58.4, cutLevel(floor), T.MathUtils.smoothstep(open, 0, .6)) + raised;
}
// Materials need another program once a clipping plane is in use. Build them
// before the camera moves, so the flight does not stop for the compiler.
async function prepareSection() {
    layout.adopt(sc);
    r.clippingPlanes = [cutPlane];
    r.autoClear = false;
    r.render(new T.Scene(), cam);
    const compiled = r.compileAsync(sc, cam);
    r.autoClear = true;
    r.clippingPlanes = [];
    await compiled;
}
const gardenLights = [
    [-3.13, -15.78, 2.85, 1.5],
    [3.03, -15.78, 2.85, 1.5],
    [-8.3, -17.1, 0.65, 10],
    [6.7, -17.0, 0.9, 12],
    [10.55, 18.5, -2.7, 16],
    [1.2, 18.4, -2.3, 20],
    [14.6, -17.8, 0.2, 18],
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
        if (section.open || distance <= 0 || !frustum.intersectsObject(mesh)) continue;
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
    layout.shade(sc);
    if (section.open) r.clippingPlanes = [cutPlane];
    r.render(sc, cam);
    r.clippingPlanes = [];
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
// The car ramp has a pair of arms that move together, the scooter lot has one.
const gates = {};
let boomTap;
// The garden gates: the one beside the building has two leaves that move together, the one in the west has one.
const doors = {};
let model;
const gateInView = () => gates[{ [garageView]: 'ramp', [motorcycleView]: 'motorcycle' }[focus]];
function nearestGate() {
    const away = (gate) => gate.arms[0].mesh.position.distanceTo(cam.position);
    return Object.values(gates).sort((a, b) => away(a) - away(b))[0];
}
function showBoomButton() {
    const gate = gateInView();
    boomButton.hidden = !gate;
    if (gate) boomButton.textContent = gate.raised ? '放下欄杆' : '升起欄杆';
}
function toggleBarrier(gate = (!flight.active && gateInView()) || nearestGate()) {
    if (!gate) return;
    gate.raised = !gate.raised;
    gate.lastMotion = performance.now();
    if (gate === gateInView()) showBoomButton();
}
boomButton.onclick = () => toggleBarrier(gateInView());
function moveBarrier(ms) {
    let moved = false;
    for (const gate of Object.values(gates)) {
        if (gate.progress === Number(gate.raised)) continue;
        const step = reducedMotion.matches ? 1 : Math.max(0, ms - gate.lastMotion) / 1150;
        gate.lastMotion = ms;
        gate.progress = T.MathUtils.clamp(gate.progress + (gate.raised ? step : -step), 0, 1);
        const eased = gate.progress * gate.progress * (3 - 2 * gate.progress);
        for (const { mesh, axis } of gate.arms) mesh.quaternion.setFromAxisAngle(axis, eased * T.MathUtils.degToRad(88));
        moved = true;
    }
    for (const door of Object.values(doors)) {
        if (door.progress === Number(door.open)) continue;
        const step = reducedMotion.matches ? 1 : Math.max(0, ms - door.lastMotion) / 1500;
        door.lastMotion = ms;
        door.progress = T.MathUtils.clamp(door.progress + (door.open ? step : -step), 0, 1);
        const eased = door.progress * door.progress * (3 - 2 * door.progress);
        // The path rises behind the gate, and the leaves with it.
        for (const { mesh, swing, lift, foot } of door.leaves) {
            mesh.rotation.y = eased * swing;
            mesh.position.y = foot + eased * lift;
        }
        moved = true;
    }
    if (!moved) return;
    r.shadowMap.needsUpdate = true;
    draw();
}
function toggleDoor(door) {
    door.open = !door.open;
    door.lastMotion = performance.now();
}
// The barrier or door under the pointer, if nothing stands in front of it. Gives what a tap on it does.
function hitsBarrier(e) {
    const owner = new Map();
    for (const gate of Object.values(gates))
        for (const mesh of [...gate.arms.map((a) => a.mesh), ...gate.cabinets]) owner.set(mesh, () => toggleBarrier(gate));
    for (const door of Object.values(doors))
        for (const { mesh } of door.leaves)
            for (const part of [mesh, ...mesh.children]) owner.set(part, () => toggleDoor(door));
    if (!owner.size) return null;
    const ray = new T.Raycaster();
    ray.setFromCamera({ x: 2 * e.clientX / innerWidth - 1, y: 1 - 2 * e.clientY / innerHeight }, cam);
    const hit = ray.intersectObjects([...owner.keys()], false)[0];
    if (!hit) return null;
    // Only test occlusion when the ray actually crosses the barrier.
    ray.far = hit.distance;
    // Leaves are pictures on plain faces: a tap goes through them.
    const front = ray.intersectObject(model).find((h) => !h.object.material.alphaTest)?.distance ?? Infinity;
    return front >= hit.distance - .01 ? owner.get(hit.object) : null;
}

function tick(ms) {
    if (!document.hidden) {
        moveBarrier(ms);
        if (section.rising) raiseWalls(ms);
        if (trip) moveToUnit(ms);
    }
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
const unitView = 10; // 選戶，不在下方的視角列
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
const marker = unitHighlight(r);
const unitSpot = { x: 0, y: 0 };
let chosen = null, trip = null;
let framing = null; // Framing between the panels. Kept as is once the choice is cancelled.
let lens = null; // The framing last used, where the next flight starts.
// Fit the unit between the open panels. `fit` also steps back on narrow screens.
function unitFrame() {
    let left = 0, right = innerWidth, top = 0, bottom = innerHeight;
    const list = picker.panel.getBoundingClientRect();
    if (list.width > innerWidth * 0.6) bottom = list.top;
    else if (list.width) left = list.right;
    const light = document.querySelector('#xs-panel').getBoundingClientRect();
    if (light.width && innerWidth >= 1024) right = light.left;
    else if (light.width && innerHeight > innerWidth) top = light.bottom;
    const width = Math.max(right - left, innerWidth * 0.3), height = Math.max(bottom - top, innerHeight * 0.3);
    // A plan fills the picture, so it also stays clear of the note and the
    // buttons, and takes the space beside or below the panel, whichever holds
    // more. On the way out the note is gone, but still counts.
    if (section.on) {
        const note = document.querySelector('#plan-note').getBoundingClientRect();
        const high = note.height && note.top < innerHeight / 2, bar = high && document.querySelector('#pick-bar').getBoundingClientRect();
        section.head = Math.max(high ? note.bottom : 0, document.querySelector('#time').getBoundingClientRect().bottom);
        const walls = bar.height && document.querySelector('#walls').getBoundingClientRect();
        section.foot = bar.height ? innerHeight - (walls.height ? walls.top : bar.top) : note.height && !high ? innerHeight - note.top : 0;
    }
    const low = Math.min(bottom, innerHeight - section.foot);
    const space = (x0, y0) => {
        const w = Math.max(right - x0, innerWidth * 0.3), h = Math.max(low - y0, innerHeight * 0.3);
        return { plan: Math.max(innerHeight / h, (section.wide * innerHeight) / w), x: (innerWidth - x0 - right) / 2, y: (innerHeight - y0 - low) / 2 };
    };
    const head = Math.max(top, section.head);
    const [best] = [space(left, head), ...(left ? [space(0, Math.max(head, list.bottom))] : [])].sort((p, q) => p.plan - q.plan);
    return {
        fit: Math.max(1, innerHeight / height, (1.12 * innerHeight) / width),
        plan: best.plan,
        x: T.MathUtils.lerp((innerWidth - left - right) / 2, best.x, section.open),
        y: T.MathUtils.lerp((innerHeight - top - bottom) / 2, best.y, section.open),
    };
}
function orbitUnit() {
    if (chosen || !framing) framing = unitFrame();
    const area = framing;
    const k = trip ? trip.ease : 1;
    const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
    const d = dist * T.MathUtils.lerp(area.fit, area.plan, section.open);
    const target = plan(unitSpot.x, unitSpot.y, cy);
    cam.position
        .set(d * Math.cos(e) * Math.sin(a), d * Math.sin(e), -d * Math.cos(e) * Math.cos(a))
        .add(target);
    cam.position.y = Math.max(trip ? -3.6 : 0.85, cam.position.y);
    cam.lookAt(target);
    const from = trip?.lens ?? area;
    const x = T.MathUtils.lerp(from.x, area.x, k), y = T.MathUtils.lerp(from.y, area.y, k);
    baseFov = T.MathUtils.lerp(from.fov ?? 29, 29, k);
    cam.fov = photo.fov(baseFov);
    cam.setViewOffset(innerWidth, innerHeight, x, y, innerWidth, innerHeight);
    lens = { x, y, fov: baseFov, d, h: cy, at: { ...unitSpot } };
    return d;
}
function moveToUnit(ms) {
    const { from, to, start, duration, previous } = trip;
    const t = duration ? T.MathUtils.clamp((ms - start) / duration, 0, 1) : 1;
    const k = t * t * t * (t * (6 * t - 15) + 10);
    trip.ease = k;
    const { cut } = trip;
    const pose = (cut ? blendPlan : blendPose)(from, to, k);
    ({ az, el, dist, cy } = pose);
    Object.assign(unitSpot, { x: pose.x, y: pose.y });
    // Slide between floors of one unit. Otherwise fade out, fly, then fade in.
    // A choice cancelled on the way leaves nothing to show.
    let shown = null;
    if (!chosen) marker.clear();
    else if (previous?.id === chosen.id)
        shown = { id: chosen.id, floor: T.MathUtils.lerp(previous.floor, chosen.floor, k), amount: T.MathUtils.lerp(previous.amount, 1, k) };
    else if (previous && k < 0.4) shown = { ...previous, amount: previous.amount * (1 - k / 0.4) };
    else shown = { ...chosen, amount: T.MathUtils.smoothstep(k, 0.55, 1) };
    if (cut) {
        section.wide = T.MathUtils.lerp(cut.wide[0], cut.wide[1], k);
        setSection(T.MathUtils.lerp(cut.open[0], cut.open[1], k), T.MathUtils.lerp(cut.floor[0], cut.floor[1], k));
        layout.pick(cut.home[0], chosen && cut.home[1], T.MathUtils.smoothstep(k, .15, .75));
        // The gold frame gives way to the plan.
        if (shown) shown.amount *= 1 - T.MathUtils.smoothstep(section.open, 0, .25);
    }
    if (shown) marker.show(shown.id, shown.floor, shown.amount);
    trip.shown = shown;
    if (t === 1) {
        trip = null;
        if (section.open && !section.on) setSection(0, section.floor);
        // Have the plan ready by the time someone asks for it.
        if (chosen && hasLayout) layout.load().catch(() => {});
    }
    draw();
}
function goToUnit({ id, floor, side, moved }) {
    if (section.on) return goToPlan(id, floor, moved);
    const preset = unitPose(id, floor, side);
    const previous = trip ? trip.shown : chosen && { id: chosen.id, floor: chosen.floor, amount: 1 };
    let from, start = null;
    if (chosen) from = { ...unitSpot, cy, az, el, dist };
    else {
        // Pick up exactly where the current view is looking from.
        start = lens;
        from = { ...lens.at, cy: lens.h, az, el, dist: lens.d / unitFrame().fit };
        from.via = detour(from);
    }
    let to = preset;
    if (!moved && focus === unitView) {
        // Another floor of the same unit keeps the angle and zoom in use.
        const base = trip ? trip.to : from;
        const old = unitPose(id, chosen.floor, side);
        to = { ...base, cy: base.cy + preset.cy - old.cy, el: base.el + preset.el - old.el };
    }
    const turn = Math.abs((((to.az - from.az) % 360) + 540) % 360 - 180);
    const climb = Math.abs(to.cy - from.cy);
    chosen = { id, floor };
    if (focus !== unitView) {
        focus = unitView;
        lift = 0;
        boomButton.hidden = true;
        setOrbit(autoOrbit);
        document.body.classList.add('close');
        document.querySelectorAll('nav button').forEach((b) => b.setAttribute('aria-pressed', false));
    }
    trip = {
        from, to, previous, lens: start, ease: 0, shown: previous, start: performance.now(),
        // Chosen while the floor is still closing: finish that on the way.
        cut: section.open ? { open: [section.open, 0], floor: [section.floor, floor], wide: [section.wide, section.wide], home: [id, id] } : null,
        duration: reducedMotion.matches || (start && blocked(from, to)) ? 0 : moved ? T.MathUtils.clamp(900 + turn * 8 + climb * 12, 900, 2600) + (from.via ? 1200 : 0) : 450 + Math.min(climb, 40) * 22,
    };
    moveToUnit(trip.start);
    showLayoutButtons();
}
// The furnished plan of one floor. Enter it from the facade, or move on to
// another home or floor while it is open.
function goToPlan(id, floor, moved) {
    const goal = planPose(id, floor);
    const from = { ...unitSpot, cy, az, el, dist };
    const same = section.home === id, shown = chosen?.id ?? null;
    if (!section.open) Object.assign(section, { floor, wide: goal.wide });
    let to = goal;
    if (section.open === 1) {
        // Keep the angle in use. Another floor of the same home keeps the zoom too.
        const base = trip ? trip.to : from;
        if (!same) to = { ...goal, az: base.az, el: base.el };
        else if (!moved) to = { ...base, cy: base.cy + goal.cy - planPose(id, chosen?.floor ?? Math.round(section.floor)).cy };
    }
    const travel = Math.hypot(to.x - from.x, to.y - from.y) + Math.abs(to.cy - from.cy);
    trip = {
        from, to, previous: section.open === 1 ? null : trip ? trip.shown : { ...chosen, amount: 1 }, lens: null, ease: 0, start: performance.now(),
        cut: { open: [section.open, 1], floor: [section.floor, floor], wide: [section.wide, goal.wide], home: [section.open ? shown : id, id] },
        duration: reducedMotion.matches ? 0 : section.open < 1 ? 2600 : T.MathUtils.clamp(520 + travel * 34, 600, 1500),
    };
    trip.shown = trip.previous;
    chosen = { id, floor };
    section.home = id;
    moveToUnit(trip.start);
    showLayoutButtons();
}
function leavePlan() {
    // With the choice cancelled, return to the home last looked at.
    const id = section.home, floor = chosen?.floor ?? Math.round(section.floor);
    const from = { ...unitSpot, cy, az, el, dist }, above = planPose(id, floor);
    // Rise over the plan first if the camera is low or close, then swing out.
    if (section.open === 1 && (el < 70 || dist < above.dist * .75)) from.via = { ...above, az };
    section.on = false;
    trip = {
        from, to: unitPose(id, floor, picker.side), previous: { id, floor, amount: 0 }, shown: null, lens: null, ease: 0, start: performance.now(),
        cut: { open: [section.open, 0], floor: [section.floor, floor], wide: [section.wide, section.wide], home: [chosen && id, id] },
        duration: reducedMotion.matches ? 0 : from.via ? 3200 : 2400,
    };
    moveToUnit(trip.start);
    showLayoutButtons();
}
// The offline file carries the exterior only.
const hasLayout = !document.getElementById('data');
const layoutButtons = document.querySelectorAll('[data-layout]');
function showLayoutButtons(message) {
    for (const b of layoutButtons) {
        b.hidden = !(chosen || section.on) || !hasLayout;
        b.disabled = section.busy;
        b.querySelector('span').textContent = message ?? (section.busy ? '載入格局中…' : section.on ? '關閉格局' : '看格局');
    }
    document.body.classList.toggle('plan-open', section.on);
    showWallButtons();
}
async function toggleLayout() {
    if (section.busy) return;
    if (section.on) return leavePlan();
    if (!chosen) return;
    if (!layout.ready || !section.compiled) {
        section.busy = true;
        showLayoutButtons();
        let failed = false;
        try {
            await layout.load();
            await prepareSection();
            section.compiled = true;
        } catch (error) {
            console.warn('格局未載入', error);
            failed = true;
        }
        section.busy = false;
        showLayoutButtons(failed ? '載入失敗，再試一次' : undefined);
        // The visitor may have moved on in the meantime.
        if (failed || !chosen || flight.active || section.on) return;
    }
    layout.adopt(sc); // Anything added to the scene since
    section.on = true;
    showLayoutButtons();
    goToPlan(chosen.id, chosen.floor, true);
}
for (const b of layoutButtons) b.onclick = toggleLayout;
// The walls of the open floor: cut at 1.7 m, or up to the ceiling with whole
// doors and windows. The second model is fetched the first time.
const wallButtons = document.querySelectorAll('[data-walls]');
function showWallButtons(message) {
    const high = section.rising ? section.rising.to === 1 : section.tall === 1;
    for (const b of wallButtons) {
        b.parentElement.hidden = !section.on;
        b.disabled = section.busy;
        b.setAttribute('aria-pressed', (b.dataset.walls === 'full') === (high || section.busy));
        if (b.dataset.walls === 'full') b.textContent = message ?? (section.on && section.busy ? '載入中…' : '完整牆高');
    }
}
function raiseWalls(ms) {
    const { from, to, start } = section.rising;
    const t = reducedMotion.matches ? 1 : T.MathUtils.clamp((ms - start) / 900, 0, 1);
    section.tall = T.MathUtils.lerp(from, to, t * t * (3 - 2 * t));
    if (t === 1) section.rising = null;
    if (trip?.cut) return; // It sets the section and draws as well
    setSection(section.open, section.floor);
    draw();
}
async function setWalls(high) {
    if (section.busy || !section.on) return;
    if (high && !layout.tallReady) {
        section.busy = true;
        showLayoutButtons();
        let failed = false;
        try {
            await layout.loadTall();
            await prepareSection();
        } catch (error) {
            console.warn('完整牆高未載入', error);
            failed = true;
        }
        section.busy = false;
        showLayoutButtons();
        if (failed) return showWallButtons('再試一次');
        if (!section.on) return;
    }
    section.rising = { from: section.tall, to: Number(high), start: performance.now() };
    showWallButtons();
}
for (const b of wallButtons) b.onclick = () => setWalls(b.dataset.walls === 'full');
// Plan metres per pixel to the right and away from the camera.
function planStep(dx, dy) {
    const unit = 2 * lens.d * Math.tan((cam.fov * Math.PI) / 360) / innerHeight;
    const a = (az * Math.PI) / 180, up = (-dy * unit) / Math.sin((el * Math.PI) / 180), right = dx * unit;
    const x = -right * Math.cos(a) - up * Math.sin(a), z = -right * Math.sin(a) + up * Math.cos(a);
    return [x * Math.sin(bearing) - z * Math.cos(bearing), -x * Math.cos(bearing) - z * Math.sin(bearing)];
}
function slidePlan([x, y]) {
    const shift = (spot) => {
        spot.x = T.MathUtils.clamp(spot.x + x, -16, 16);
        spot.y = T.MathUtils.clamp(spot.y + y, -16, 16);
    };
    shift(unitSpot);
    nudge(shift);
}
// Only the highlight goes. The camera stays where it is, or finishes its flight.
function cancelUnit() {
    if (!chosen) return;
    // An open floor stays open, with every home lit alike.
    if (section.on) layout.pick(null, null, 1);
    chosen = null;
    if (trip) trip.previous = trip.shown = null;
    marker.clear();
    picker.reset(true);
    showLayoutButtons();
    draw();
}
// Dragging or zooming during a flight bends the rest of it.
function nudge(change) {
    if (!trip) return;
    for (const pose of [trip.from, trip.from.via, trip.to]) if (pose) change(pose);
}
function orbitCamera() {
    if (focus === unitView) return orbitUnit();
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
    lens = { x: shift, y: -sy * scale - inset, fov: baseFov, d, h: cy - k + intro * 1.2, at: { x, y } };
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
    turnCompass(cam);
    updateDepthRange();
    if (r.shadowMap.needsUpdate && d < 75) frame(0);
    mirrors();
    frame(performance.now() * 0.001);
    if (section.open < .3) marker.render(cam, solar.dusk);
}
const flight = freeCamera(cam, canvas, draw, () => {
    drag.clear();
    setOrbit(false);
    picker.close();
    if (trip) moveToUnit(Infinity);
    draw();
});
function resize() {
    r.setPixelRatio(Math.min(2, devicePixelRatio));
    r.setSize(innerWidth, innerHeight);
    framing = null;
    draw();
    if (photo.active) photo.sync();
}
function illuminate(light) {
    solar = light;
    const { dusk } = light;
    document.body.classList.toggle('night', dusk > 0.5);
    document.querySelector('#time').textContent = dusk > 0.5 ? '☀　日景' : '☾　夜景';
    layout.light(light, draw);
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
    trip = chosen = null;
    section.on = false;
    setSection(0, section.floor);
    showLayoutButtons();
    marker.clear();
    picker.reset();
    showBoomButton();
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
const photoPanel = document.querySelector('#photo-panel');
const solarPanel = document.querySelector('#xs-panel');
const picker = unitPicker(goToUnit, cancelUnit, (open) => {
    if (open) {
        takeControl();
        // The lens panel shares this corner. Smaller screens have room for one.
        if (!photoPanel.hidden) document.querySelector('#photo-toggle').click();
        if (innerWidth < 1280 && !solarPanel.hidden) solarHost.querySelector('.xs-toggle').click();
    } else marker.hover(null);
    draw();
});
document.querySelector('#photo-toggle').addEventListener('click', () => {
    if (!photoPanel.hidden) picker.close();
});
solarHost.addEventListener('panelresize', () => {
    if (innerWidth < 1280 && !solarPanel.hidden) picker.close();
    draw();
});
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
    const label = hidden ? '顯示介面' : '隱藏介面';
    hideUI.setAttribute('aria-label', label);
    hideUI.title = label + ' (H)';
    hideUI.querySelector('span').textContent = label;
    if (hidden) {
        window.focus();
        hintTimer = setTimeout(() => { uiHint.hidden = true; }, 1700);
    }
    // Restore or remove the space reserved for the solar panel.
    if (!document.querySelector('#xs-panel').hidden && (innerWidth <= 630 || focus === garageView)) draw();
    else if (focus === unitView) draw();
}
hideUI.onclick = () => setUIHidden(!uiHidden);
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
function unitAt(e) {
    if (section.on) {
        const ray = new T.Raycaster();
        ray.setFromCamera({ x: (2 * e.clientX) / innerWidth - 1, y: 1 - (2 * e.clientY) / innerHeight }, cam);
        return layout.unitAt(ray.ray, Math.round(section.floor));
    }
    return marker.pick((2 * e.clientX) / innerWidth - 1, 1 - (2 * e.clientY) / innerHeight, cam);
}
// With the list open, name the unit under the mouse before it is clicked.
function point(e) {
    let hit = e && (picker.open || section.on) && !uiHidden && !trip ? unitAt(e) : null;
    if (section.on && hit?.id === chosen?.id) hit = null;
    picker.point(hit, e);
    canvas.style.cursor = hit ? 'pointer' : '';
    if (marker.hover(section.on ? null : hit)) draw();
}
canvas.addEventListener('pointermove', (e) => {
    if ((picker.open || section.on) && !drag.size && e.pointerType === 'mouse') point(e);
});
canvas.addEventListener('pointerleave', () => point(null));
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
    point(null);
    canvas.setPointerCapture(e.pointerId);
    drag.set(e.pointerId, e);
    if (flight.active) flight.down(e, drag.size);
};
canvas.addEventListener('pointerup', (e) => {
    if (boomTap?.pointerId === e.pointerId) {
        boomTap = null;
        const toggle = hitsBarrier(e);
        if (toggle) toggle();
        else if (picker.open || section.on) {
            const hit = unitAt(e);
            if (hit && !(section.on && hit.id === chosen?.id)) picker.select(hit);
        }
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
        zoom(len(last) / len(e));
        // Both fingers report in turn, so each carries half of the movement.
        if (section.on) slidePlan(planStep((last.clientX - e.clientX) / 2, (last.clientY - e.clientY) / 2));
    } else if (section.on && (e.shiftKey || e.buttons === 2)) {
        slidePlan(planStep(last.clientX - e.clientX, last.clientY - e.clientY));
    } else if (e.shiftKey || e.buttons === 2) {
        const up = (e.clientY - last.clientY) * dist * 0.0006;
        cy = clamp(cy + up, focus === motorcycleView ? -4.55 : focus === 6 ? -3.4 : 1.25, 55);
        nudge((pose) => { pose.cy += up; });
        lift = 0;
    } else {
        const turn = (e.clientX - last.clientX) * 0.32, tilt = (e.clientY - last.clientY) * 0.22;
        // Stay above the plan while it is open.
        const [low, high] = section.on ? [32, 89] : [-18, 85];
        az -= turn;
        el = clamp(el + tilt, low, high);
        nudge((pose) => {
            pose.az -= turn;
            pose.el = clamp(pose.el + tilt, low, high);
        });
    }
    drag.set(e.pointerId, e);
    draw();
};
function zoom(by) {
    const least = section.on ? 6 : focus === unitView ? 12 : focus >= 6 ? 2 : focus === 4 ? 4 : 22;
    const most = section.on ? 90 : 260; // The whole floor
    dist = clamp(dist * by, least, most);
    nudge((pose) => { pose.dist = clamp(pose.dist * by, least, most); });
}
canvas.onwheel = (e) => {
    takeControl();
    e.preventDefault();
    if (flight.active) return flight.wheel(e);
    const before = dist;
    zoom(Math.exp(e.deltaY * 0.0011));
    // Over the plan, hold the spot under the pointer.
    if (section.on && lens) {
        const k = 1 - dist / before;
        slidePlan(planStep((e.clientX - innerWidth / 2 + lens.x) * k, (e.clientY - innerHeight / 2 + lens.y) * k));
    }
    draw();
};
canvas.ondblclick = (e) => {
    if (hitsBarrier(e)) return;
    if (!flight.active) {
        // A second click on the facade still belongs to choosing a unit.
        if (!picker.open && !section.on) view(0);
    } else if (e.pointerType !== 'touch' && !e.sourceCapabilities?.firesTouchEvents) flight.approach(e);
};
window.onkeydown = (e) => {
    if (flight.active) return flight.key(e);
    if (e.key === 'Escape') {
        if (picker.open) return picker.close();
        if (section.on) return leavePlan();
        if (chosen) return cancelUnit();
        view(0);
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') takeControl();
    if (e.key === 'ArrowLeft') az -= 8;
    if (e.key === 'ArrowRight') az += 8;
    if (focus === unitView && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        return picker.step(e.key === 'ArrowUp' ? 1 : -1);
    }
    if (trip && e.key.startsWith('Arrow')) nudge((pose) => { pose.az += e.key === 'ArrowLeft' ? -8 : 8; });
    draw();
};
resize();
// The offline export embeds the same GLB and textures used by the website.
async function loadModel() {
    const loader = new GLTFLoader();
    const data = document.getElementById('data');
    const gl = data
        ? await loader.parseAsync(Uint8Array.from(atob(data.textContent), (c) => c.charCodeAt(0)).buffer, '')
        : await loader.loadAsync('./lamour-exterior.glb?v=48');
    const panes = [];
    gl.scene.traverse((o) => {
        if (!o.isMesh) return;
        const m = o.material;
        if (m.userData.boomGate) {
            const gate = (gates[m.userData.boomGate] ??= { arms: [], cabinets: [], raised: false, progress: 0, lastMotion: 0 });
            if (m.userData.boomPivot) {
                const pivot = plan(...m.userData.boomPivot);
                o.geometry.translate(-pivot.x, -pivot.y, -pivot.z);
                o.position.copy(pivot);
                gate.arms.push({ mesh: o, axis: plan(...m.userData.boomDirection, 0).cross(cam.up).normalize() });
            } else gate.cabinets.push(o);
        }
        if (m.userData.door) {
            const door = (doors[m.userData.door] ??= { leaves: [], open: false, progress: 0, lastMotion: 0 });
            const pivot = plan(...m.userData.doorPivot);
            o.geometry.translate(-pivot.x, -pivot.y, -pivot.z);
            o.position.copy(pivot);
            door.leaves.push({ mesh: o, swing: T.MathUtils.degToRad(m.userData.doorSwing), lift: m.userData.doorLift, foot: pivot.y });
            // Taps between the bars count too: a pane that is never drawn fills the leaf.
            const { x, y, z } = plan(...m.userData.doorFar).sub(pivot);
            const pane = new T.BufferGeometry().setFromPoints([[0, 0, 0], [x, 0, z], [x, y, z], [0, y, 0]].map((p) => new T.Vector3(...p)));
            pane.setIndex([0, 1, 2, 0, 2, 3]);
            panes.push([o, new T.Mesh(pane, new T.MeshBasicMaterial({ side: T.DoubleSide }))]);
        }
        if (m.userData.lamourGlow)
            lights.push([m, m.emissive.clone(), new T.Color().fromArray(m.userData.lamourGlow)]);
    });
    model = gl.scene;
    siteBounds.setFromObject(gl.scene);
    sc.add(gl.scene);
    exterior = finishExterior(gl.scene, { sky: backdrop });
    await exterior.ready;
    for (const [leaf, pane] of panes) {
        pane.visible = false;
        leaf.add(pane);
    }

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
    document.querySelector('#pick').hidden = false;
    document.querySelector('#compass').removeAttribute('hidden');
    if (embedded) window.frameElement.dispatchEvent(new Event('modelready'));
    window.ready = true;
    requestAnimationFrame(tick);
}
loadModel().catch(showModelError);
