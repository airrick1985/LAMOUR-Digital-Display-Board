import * as T from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from '../vendor/three/addons/loaders/DRACOLoader.js';
import { bearing, exists, floorLevel, units } from './units.js';

// One furnished storey, cut 1.5 m above its floor, shown on whichever floor is
// open. Built by ignore/lamour-3d/interior from the furniture plans. It has
// baked light for day and night and ignores the lights of the exterior.
const version = 'v=11';
// The offline file bundles this module without an address of its own. It has no
// layouts to load, but must still start.
const base = new URL('./interior/', import.meta.url ?? location.href);
const lift = .06; // Clear of the slabs of the exterior model
const cut = 1.5;
const storey = 3.1;
const casting = 7; // Layer of everything that can stand between the sun and a room
export const cutLevel = (floor) => floorLevel(floor) + lift + cut - .012;

// Backs of facade piers and bars that reach into a room: x0, x1, y0, y1 in plan
// metres. Nobody sees them from outdoors. From ignore/lamour-3d/interior/intrude.py.
const intruders = [
    [-14.1, -13.25, -13.94, -13.47], [-11.29, -10.78, -13.94, -13.47], [-9.97, -9.08, -13.94, -13.47], [-3.83, -3.6, -13.94, -13.47], // A7
    [-14.1, -13.25, 4.17, 4.73], // A8
    [-3.33, -2.72, 12.45, 13.78], [1.67, 2.72, 13.67, 13.78], // A1
    [8.37, 9.43, 13.67, 13.78], [13.74, 14.27, 7.87, 8.38], [13.81, 14.27, 12.43, 13.78], // A2
    [11.44, 12.35, 1.8, 1.92], [12.19, 12.35, 2.49, 2.59], // A3
];
// The shut balcony doors of the exterior model. The plan draws each one open.
// Each range is as deep as the wall, less 5 mm at both faces, for the knob and
// for the bars: smoothed edges are sampled up to a pixel outside a bar, and with
// a range that ends at the bars they stay behind as dotted lines.
const doors = [
    [1.05, 1.19, 5.402, 6.298], [9.9, 10.04, 5.402, 6.298], [9.9, 10.04, -6.023, -5.127], // A1, A2, A5
    [-8.65, -8.51, -8.198, -7.302], [-9.55, -9.41, -3.648, -2.752], // A7, A8
];
// The exterior materials leave them out of the storey under a level cut. The
// mirrors clip with upright planes and still show everything.
const a = (bearing * Math.PI) / 180, n = (v) => v.toFixed(5);
const within = (rects) => rects.map(([x0, x1, y0, y1]) => `(q.x > ${n(x0)} && q.x < ${n(x1)} && q.y > ${n(y0)} && q.y < ${n(y1)})`).join('\n            || ');
T.ShaderChunk.clipping_planes_fragment += /* glsl */ `
#if NUM_CLIPPING_PLANES > 0
{
    mat3 upright = transpose(mat3(viewMatrix));
    float below = clippingPlanes[0].w - dot(vClipPosition, clippingPlanes[0].xyz);
    if (below < 1.5 && (upright * clippingPlanes[0].xyz).y < -.9) {
        vec3 p = upright * (-vClipPosition - viewMatrix[3].xyz);
        vec2 q = vec2(p.x * ${n(Math.sin(a))} - p.z * ${n(Math.cos(a))}, -p.x * ${n(Math.cos(a))} - p.z * ${n(Math.sin(a))});
        if (${within(intruders)}) discard;
        if (below < 1.445 && (${within(doors)})) discard;
    }
}
#endif
`;

const repeat = { asset: [1, 1], floor: [1.7, 1.7], oak: [1.3, 1.3], marble: [1.5, 1.5], tile: [1.2, .6], stone: [1.2, 1.2], deck: [1.2, 1.2] };
const vertex = /* glsl */ `
attribute vec2 uv1;
attribute vec3 color;
varying vec2 vUv, vLight, vPlan;
varying vec3 vTint, vWorld;
uniform vec2 scale;
void main() {
    vUv = uv * scale;
    vLight = uv1;
    vTint = color;
    vPlan = position.xz / 33. + .5;
    vec4 world = modelMatrix * vec4(position, 1.);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;
// Shares of skylight and of direct sun in the brightest floor.
const SKY = '.9', SUN = '.95';
const fragment = /* glsl */ `
varying vec2 vUv, vLight, vPlan;
varying vec3 vTint, vWorld;
uniform sampler2D map, dayLight, nightLight, homes;
uniform highp sampler2DShadow shade;
uniform mat4 toShade;
uniform vec3 sunWay;
uniform float dusk, warmth, mixed, fade, sunPower, shadeTexel;
uniform vec2 picked;
// The share of direct sun that reaches this point. The shadows are drawn once
// for each position of the sun, so a frame only looks them up.
float sunlight() {
    if (sunPower < .004) return 0.;
    vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float facing = dot(n, sunWay);
    if (facing < .02) return 0.;
    float slope = min(sqrt(1. - facing * facing) / facing, 7.);
    vec3 p = vWorld + n * shadeTexel * 1.3 + sunWay * shadeTexel * (1.2 + 1.5 * slope);
    vec3 s = (toShade * vec4(p, 1.)).xyz;
    vec2 e = vec2(1.25, .45) / vec2(textureSize(shade, 0));
    float lit = texture(shade, s) * .28 + (texture(shade, s + vec3(e, 0.)) + texture(shade, s - vec3(e, 0.))
        + texture(shade, s + vec3(-e.y, e.x, 0.)) + texture(shade, s + vec3(e.y, -e.x, 0.))) * .18;
    // Low sun still reads on a floor.
    return lit * pow(facing, .7) * smoothstep(.02, .1, facing);
}
void main() {
    vec3 color = vTint;
#ifdef MAPPED
    color *= texture2D(map, vUv).rgb;
#endif
#if defined(GLASS)
    color *= mix(vec3(1.), vec3(.5, .46, .42), dusk);
    float alpha = .34;
#elif defined(FLAT)
    color *= mix(vec3(1.), vec3(.42, .44, .52), dusk);
    float alpha = 1.;
#elif defined(GLOW)
    color *= mix(vec3(1.), vec3(1.9, 1.45, .95), dusk);
    float alpha = 1.;
#else
    float d = texture2D(dayLight, vLight).r;
    float n = texture2D(nightLight, vLight).r;
    d *= d;
    n *= n;
    // Skylight fills the shadows, so they lean to blue.
    // The baked map holds skylight alone. Shadows lean to blue.
    vec3 day = mix(vec3(.93, .97, 1.06), vec3(1.03, 1.01, .98), smoothstep(.25, .9, d)) * (.07 + d * ${SKY});
    day *= mix(vec3(1.), vec3(1.04, .9, .76), warmth * .7);
    day += mix(vec3(1.06, 1., .9), vec3(1.12, .76, .5), warmth) * (sunlight() * sunPower * ${SUN});
    day = min(day, 1.) + (1. - exp(-max(day - 1., 0.) * 2.2)) * .16; // Sunlit white keeps its detail
    vec3 night = vec3(1.12, .84, .58) * (n * 1.05) + vec3(.035, .045, .075) * (.4 + d);
    color *= mix(day, night, dusk);
    float alpha = 1.;
#endif
    // Hold the neighbours back. The unit number is stored in steps of 32.
    float home = floor(texture2D(homes, vPlan).r * 255. / 32. + .5);
    float on = mix(step(picked.x, .5) + float(abs(home - picked.x) < .5), step(picked.y, .5) + float(abs(home - picked.y) < .5), mixed);
    float grey = dot(color, vec3(.3, .55, .15));
    vec3 quiet = vec3(grey) * mix(.2, .15, dusk);
    color = mix(quiet, color, on);
    gl_FragColor = vec4(color, alpha * fade);
    #include <colorspace_fragment>
}`;

export function interiorPlan(renderer) {
    const root = new T.Group();
    // Local axes are plan X, height and minus plan Y.
    root.rotation.y = Math.PI / 2 - (bearing * Math.PI) / 180;
    root.visible = false;
    const blank = (v) => {
        const t = new T.DataTexture(new Uint8Array([v, v, v, 255]), 1, 1);
        t.needsUpdate = true;
        return t;
    };
    const shared = {
        dayLight: { value: blank(200) }, nightLight: { value: blank(0) }, homes: { value: null },
        dusk: { value: 0 }, warmth: { value: 0 }, mixed: { value: 0 }, fade: { value: 1 }, picked: { value: new T.Vector2(-1, -1) },
        shade: { value: null }, toShade: { value: new T.Matrix4() }, sunWay: { value: new T.Vector3(0, 1, 0) },
        sunPower: { value: 0 }, shadeTexel: { value: .02 },
    };
    const number = (id) => units.findIndex((u) => u.id === id) + 1;
    const parts = {};
    let loading = null, night = null, pixels = null, ready = false;

    const image = (name) => new T.ImageLoader().loadAsync(new URL(name + '?' + version, base).href);
    const suffix = renderer.capabilities.maxTextureSize < 4096 || Math.min(screen.width, screen.height) < 700 ? '-s' : '';

    // ---- Direct sun. One depth picture of the tower, seen from the sun and
    // fitted to this storey, is drawn again only when the sun or the storey moves.
    const size = suffix ? 1536 : 2048;
    const depth = new T.DepthTexture(size, size);
    Object.assign(depth, { compareFunction: T.LessEqualCompare, magFilter: T.LinearFilter, minFilter: T.LinearFilter });
    const target = new T.WebGLRenderTarget(size, size, { depthTexture: depth, format: T.RedFormat, generateMipmaps: false });
    shared.shade.value = depth;
    // At night no sun is drawn. Without this the texture would not exist yet and
    // the browser refuses to draw every surface that reads it.
    renderer.initRenderTarget(target);
    const eye = new T.OrthographicCamera();
    eye.layers.set(casting);
    const caster = new T.ShaderMaterial({
        uniforms: { level: { value: 0 } },
        vertexShader: /* glsl */ `
varying vec3 vWorld;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`,
        fragmentShader: /* glsl */ `
varying vec3 vWorld;
uniform float level;
void main() {
    float h = vWorld.y - level;
    if (h > -.3 && h < ${n(storey)}) {
        vec2 q = vec2(vWorld.x * ${n(Math.sin(a))} - vWorld.z * ${n(Math.cos(a))}, -vWorld.x * ${n(Math.cos(a))} - vWorld.z * ${n(Math.sin(a))});
        // The plan draws the balcony doors open, so the shut ones of the tower let the sun in here.
        if (${within(intruders)}
            || ${within(doors)}) discard;
    }
    gl_FragColor = vec4(1.);
}`,
        side: T.DoubleSide,
    });
    const sun = { stale: true, at: null, seen: '' };
    const corner = new T.Vector3(), centre = new T.Vector3(), turn = new T.Matrix4();
    // Opaque parts of the tower block the sun. Its panes are drawn as mirrors, so they go by name. Leaves on cards let it through too.
    const blocks = (o) => o.isMesh && o.castShadow && !o.isInstancedMesh && !o.isSkinnedMesh
        && [o.material].flat().every((m) => m.visible && !m.transparent && !m.alphaTest && !/glass|glazing|balustrade/i.test(m.name));
    function mark(o) {
        if (o === root) return;
        if (blocks(o)) o.layers.enable(casting);
        else if (o.isMesh) o.layers.disable(casting);
        for (const child of o.children) mark(child);
    }
    function shade(scene) {
        if (!ready || !root.visible || shared.sunPower.value < .004) return;
        const seen = Object.entries(parts).map(([name, part]) => name + Number(part.visible)).join();
        if (!sun.stale && sun.at === root.position.y && sun.seen === seen) return;
        Object.assign(sun, { stale: false, at: root.position.y, seen });
        mark(scene);
        root.updateMatrixWorld();
        const way = shared.sunWay.value;
        centre.set(0, cut / 2, 0).applyMatrix4(root.matrixWorld);
        eye.position.copy(centre).addScaledVector(way, 260);
        eye.up.set(0, way.y > .999 ? 0 : 1, way.y > .999 ? -1 : 0);
        eye.lookAt(centre);
        eye.updateMatrixWorld();
        const lo = new T.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
        for (let k = 0; k < 8; k++) {
            corner.set(k & 1 ? 16.6 : -16.6, k & 2 ? cut + .1 : -.05, k & 4 ? 16.6 : -16.6).applyMatrix4(root.matrixWorld).applyMatrix4(eye.matrixWorldInverse);
            lo.min(corner);
            hi.max(corner);
        }
        Object.assign(eye, { left: lo.x - .1, right: hi.x + .1, bottom: lo.y - .1, top: hi.y + .1, near: 1, far: 3 - lo.z });
        eye.updateProjectionMatrix();
        shared.toShade.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
        shared.shadeTexel.value = Math.max(eye.right - eye.left, eye.top - eye.bottom) / size;
        caster.uniforms.level.value = root.position.y - lift;
        const before = { target: renderer.getRenderTarget(), wait: renderer.shadowMap.needsUpdate, planes: renderer.clippingPlanes, material: scene.overrideMaterial };
        renderer.shadowMap.needsUpdate = false;
        renderer.clippingPlanes = [];
        scene.overrideMaterial = caster;
        renderer.setRenderTarget(target);
        renderer.clear();
        renderer.render(scene, eye);
        renderer.setRenderTarget(before.target);
        scene.overrideMaterial = before.material;
        renderer.clippingPlanes = before.planes;
        renderer.shadowMap.needsUpdate = before.wait;
    }
    // Walls go on above the cut. Without them the sun would shine over every partition.
    function upperWalls(group) {
        const edges = new Map(), at = new T.Vector3();
        group.traverse((o) => {
            if (!o.isMesh || o.material.name !== 'cap') return;
            const p = o.geometry.getAttribute('position'), index = o.geometry.index;
            o.updateMatrix();
            const point = (i) => at.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(o.matrix).toArray();
            for (let i = 0; i < (index ?? p).count; i += 3) {
                const tri = [point(i), point(i + 1), point(i + 2)];
                if (tri.some((q) => q[1] < cut - .2)) continue; // The floor of the void uses this class too
                tri.forEach((q, k) => {
                    const r = tri[(k + 1) % 3], name = (v) => Math.round(v[0] * 1000) + ',' + Math.round(v[2] * 1000);
                    const key = [name(q), name(r)].sort().join();
                    if (!edges.delete(key)) edges.set(key, [q, r]);
                });
            }
        });
        const points = [];
        for (const [[x0, , z0], [x1, , z1]] of edges.values()) {
            const low = cut - .02, high = storey - lift;
            points.push(x0, low, z0, x1, low, z1, x1, high, z1, x0, low, z0, x1, high, z1, x0, high, z0);
        }
        const geometry = new T.BufferGeometry();
        geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3));
        const mesh = new T.Mesh(geometry, caster);
        mesh.layers.set(casting);
        return mesh;
    }
    async function light(name) {
        const t = new T.Texture(await image(`${name}${suffix}.webp`));
        Object.assign(t, { format: T.RedFormat, flipY: false, anisotropy: 4, needsUpdate: true });
        renderer.initTexture(t);
        return t;
    }
    async function surface(name) {
        const t = new T.Texture(await image(name + '.webp'));
        Object.assign(t, { colorSpace: T.SRGBColorSpace, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, flipY: false, needsUpdate: true });
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        renderer.initTexture(t);
        return t;
    }
    function needNight(draw) {
        night ??= light('night').then((t) => {
            shared.nightLight.value = t;
            draw?.();
        }).catch((error) => {
            night = null;
            console.warn('夜間室內光影未載入', error);
        });
        return night;
    }
    async function build() {
        const loader = new GLTFLoader();
        const draco = new DRACOLoader();
        draco.setDecoderPath(new URL('../vendor/three/draco/', import.meta.url).href);
        loader.setDRACOLoader(draco);
        const names = Object.keys(repeat);
        try {
            const [model, day, mask, ...maps] = await Promise.all([
                loader.loadAsync(new URL('floor.glb?' + version, base).href), light('day'), image('mask.webp'), ...names.map(surface),
                shared.dusk.value > .02 ? needNight() : null,
            ]);
            shared.dayLight.value = day;
            const homes = new T.Texture(mask);
            Object.assign(homes, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false, flipY: false, needsUpdate: true });
            shared.homes.value = homes;
            const canvas = new OffscreenCanvas(mask.width, mask.height);
            const pen = canvas.getContext('2d', { willReadFrequently: true });
            pen.drawImage(mask, 0, 0);
            pixels = pen.getImageData(0, 0, mask.width, mask.height);

            const made = {};
            const material = (name) => made[name] ??= new T.ShaderMaterial({
                name,
                uniforms: {
                    ...shared, map: { value: maps[names.indexOf(name)] ?? null },
                    scale: { value: new T.Vector2(1 / (repeat[name]?.[0] ?? 1), 1 / (repeat[name]?.[1] ?? 1)) },
                },
                defines: { ...(repeat[name] && { MAPPED: '' }), ...({ glass: { GLASS: '' }, cap: { FLAT: '' }, glow: { GLOW: '' } }[name]) },
                vertexShader: vertex, fragmentShader: fragment, side: T.DoubleSide, transparent: name === 'glass', depthWrite: name !== 'glass',
            });
            model.scene.updateMatrixWorld();
            model.scene.traverse((o) => {
                if (!o.isMesh) return;
                let group = o;
                while (group.parent && group.parent !== model.scene) group = group.parent;
                const mesh = new T.Mesh(o.geometry, material(o.material.name));
                mesh.applyMatrix4(o.matrixWorld);
                if (!mesh.material.transparent) mesh.layers.enable(casting);
                (parts[group.name] ??= new T.Group()).add(mesh);
                // Draco keeps the colours normalised, the shader reads three of them.
                o.material.dispose();
            });
            for (const part of Object.values(parts)) part.add(upperWalls(part));
            root.add(...Object.values(parts));
            ready = true;
        } finally {
            draco.dispose();
        }
    }

    return {
        root,
        get ready() { return ready; },
        load() {
            loading ??= build().catch((error) => {
                loading = null;
                throw error;
            });
            return loading;
        },
        // `floor` may be fractional while the cut slides between storeys.
        show(floor) {
            const level = Math.round(floor);
            root.position.y = floorLevel(floor) + lift;
            // On 2F the balconies beside a terrace are part of it.
            const on = { a6: level !== 2, void: level === 2, balcony: level !== 2, terrace2: level === 2, terrace3: level === 3 };
            for (const [name, part] of Object.entries(parts)) part.visible = on[name] ?? true;
        },
        // Cross-fade the emphasis from one home to the next. Null lights the whole floor.
        pick(from, to, amount) {
            shared.picked.value.set(number(from), number(to));
            shared.mixed.value = amount;
        },
        light({ dusk, warmth, east = 0, north = 0, up = 1, strength = 0 }, draw) {
            shared.dusk.value = dusk;
            shared.warmth.value = warmth;
            const way = corner.set(east, up, -north).normalize();
            const power = up > 0 ? Math.min(1, strength / 3.05) : 0;
            if (!way.equals(shared.sunWay.value) || (power > 0) !== (shared.sunPower.value > 0)) sun.stale = true;
            shared.sunWay.value.copy(way);
            shared.sunPower.value = power;
            if (ready && dusk > .02) needNight(draw);
        },
        // Call before a frame is drawn. `scene` holds the plan and the tower around it.
        shade,
        // The unit under the pointer, read off the floor.
        unitAt(ray, floor) {
            if (!pixels) return null;
            const plane = new T.Plane(new T.Vector3(0, 1, 0), -(floorLevel(floor) + .5));
            const p = ray.intersectPlane(plane, new T.Vector3());
            if (!p) return null;
            root.updateMatrixWorld();
            root.worldToLocal(p);
            const x = Math.floor((p.x / 33 + .5) * pixels.width), y = Math.floor((p.z / 33 + .5) * pixels.height);
            if (x < 0 || y < 0 || x >= pixels.width || y >= pixels.height) return null;
            const u = units[Math.round(pixels.data[(y * pixels.width + x) * 4] / 32) - 1];
            return u && exists(u.id, floor) ? { id: u.id, floor } : null;
        },
    };
}
