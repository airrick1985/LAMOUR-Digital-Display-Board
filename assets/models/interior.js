import * as T from '../vendor/three/three.module.min.js';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from '../vendor/three/addons/loaders/DRACOLoader.js';
import { bearing, exists, floorLevel, topFloor, units } from './units.js';

// One furnished storey, cut 1.7 m above its floor, shown on whichever floor is
// open. Built by ignore/lamour-3d/interior from the furniture plans. It has
// baked light for day and night and ignores the lights of the exterior, except
// for the outer walls that go on above it. The same storey with its walls at
// full height is a second model, `tall-*`, fetched when someone first asks for
// it. It takes the place of the first.
const version = 'v=14';
// The offline file bundles this module without an address of its own. It has no
// layouts to load, but must still start.
const base = new URL('./interior/', import.meta.url ?? location.href);
const lift = .06; // Clear of the slabs of the exterior model
const cut = 1.7; // CUT in extract.py
const storey = 3.1;
const casting = 7; // Layer of everything that can stand between the sun and a room
const full = 2.89; // TALL in shell.py, the underside of the slab above
const beams = 2.235; // BEAM in shell.py. The exterior model is then cut here, right under its beams, but for what runs past them
const standing = new Set(['Ivory ceramic', 'Aluminium', 'Bronze blades', 'Champagne bronze', 'Stone reveal', 'Honed stone', 'Rose gold entrance', 'Lobby glazing', 'Fluted spandrel']); // The last one: the two piers by the screen on the south-west
const panes = new Set(['Insulated glass', 'Interior glass', 'Lobby glazing']); // Mirrors. On the open floor clear ones take their place
const heads = 2.24; // Of every window over the floor of this model. Panes above belong to the next storey
export const cutLevel = (floor) => floorLevel(floor) + lift + cut - .012;

// Backs of facade piers and bars that reach into a room: x0, x1, y0, y1 in plan
// metres, and the sides that end at a wall: 1, 2, 4 and 8, added up. There
// masonry goes from inside the wall as well. Its edges would show in the wall as
// dotted lines. Nobody sees them from outdoors. From ignore/lamour-3d/interior/intrude.py.
const intruders = [
    [-14.1, -13.25, -13.94, -13.47, 5], [-11.29, -10.78, -13.94, -13.47, 5], [-9.97, -9.08, -13.94, -13.47, 4], [-3.83, -3.6, -13.94, -13.47, 2], [-6.79, -6.72, -13.94, -13.47, 4], // A7
    [-14.1, -13.25, 4.17, 4.73, 9], // A8
    [-3.33, -2.72, 12.45, 13.78, 9], [1.67, 2.72, 12.67, 13.78, 8], // A1
    [8.37, 9.43, 12.67, 13.78, 8], [13.74, 14.27, 7.87, 8.38, 2], [13.81, 14.27, 12.43, 13.78, 10], // A2
    [11.44, 12.35, 1.8, 1.92, 6], [12.19, 12.35, 2.49, 2.59, 2], // A3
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
const raised = { value: 0 }; // How much higher the exterior model is cut while the walls are up
const shy = { value: 0 }, flush = { value: 0 }; // What its beams, and the parts that stand past them, are short of that
// The lamps under the balcony ceilings reach 3 cm below that cut, and a slice of each would hang in the air
const shyer = { get value() { return shy.value && shy.value + .1; } };
// On 15F the band under the roof is up to 2 cm lower than the beams, and would leave thin plates. BEAM - .035 in shell.py
const lower = { get value() { return shy.value && shy.value + .02; } }, beamed = new Set(['Aluminium cladding', 'Graphite tile', 'Graphite wall', 'Charcoal tile', 'Charcoal upright']);
const isPane = { value: 1 }, noPane = { value: 0 };
const masonry = new Set(['Ivory ceramic', 'Aluminium cladding', 'Graphite tile', 'Graphite wall', 'Charcoal tile', 'Charcoal upright', 'Fluted spandrel', 'Honed stone', 'Stone reveal']);
const deep = { value: .09 }, sheer = { value: 0 };
const within = (rects, more) => rects.map(([x0, x1, y0, y1, sides = 0]) => {
    const edge = (v, side, sign) => n(v) + (more && sides & side ? sign + 'inWall' : '');
    return `(q.x > ${edge(x0, 1, ' - ')} && q.x < ${edge(x1, 2, ' + ')} && q.y > ${edge(y0, 4, ' - ')} && q.y < ${edge(y1, 8, ' + ')})`;
}).join('\n            || ');
// A face seen almost edge-on would be asked about places far beside it. `centroid` keeps to the part that is drawn.
for (const chunk of ['clipping_planes_pars_vertex', 'clipping_planes_pars_fragment'])
    T.ShaderChunk[chunk] = T.ShaderChunk[chunk].replace('varying vec3 vClipPosition', 'centroid varying vec3 vClipPosition');
T.ShaderChunk.clipping_planes_pars_fragment += /* glsl */ `
#if NUM_CLIPPING_PLANES > 0
    uniform float raised, drop, pane, inWall;
#endif
`;
T.ShaderChunk.clipping_planes_fragment += /* glsl */ `
#if NUM_CLIPPING_PLANES > 0
{
    mat3 upright = transpose(mat3(viewMatrix));
    float below = clippingPlanes[0].w - dot(vClipPosition, clippingPlanes[0].xyz);
    if (below < ${n(cut + .05)} + raised && (upright * clippingPlanes[0].xyz).y < -.9) {
        if (below < drop) discard;
        below -= raised; // Counted from the cut at 1.7 m
        if (pane > .5 && below < ${n(lift + cut - .012)}) discard;
        vec3 p = upright * (-vClipPosition - viewMatrix[3].xyz);
        vec2 q = vec2(p.x * ${n(Math.sin(a))} - p.z * ${n(Math.cos(a))}, -p.x * ${n(Math.cos(a))} - p.z * ${n(Math.sin(a))});
        if (below < ${n(cut)} && (${within(intruders, true)})) discard;
        if (below < ${n(cut - .055)} && (${within(doors)})) discard;
    }
}
#endif
`;

// Every material that the cut reaches needs to know how high it is. Those of the
// exterior keep their own changes to the shader.
const adopted = new WeakSet();
function adopt(scene) {
    scene.traverse((o) => {
        for (const m of [o.material ?? []].flat()) {
            if (adopted.has(m)) continue;
            adopted.add(m);
            if (m.isShaderMaterial) {
                m.uniforms.raised ??= raised;
                m.uniforms.drop ??= shy;
                m.uniforms.pane ??= noPane;
                m.uniforms.inWall ??= sheer;
                continue;
            }
            const seen = m.name === 'Smoked balustrade';
            const key = m.customProgramCacheKey() + (seen ? '-seen' : ''), inner = m.onBeforeCompile;
            m.onBeforeCompile = function (shader, renderer) {
                inner.call(this, shader, renderer);
                Object.assign(shader.uniforms, { raised, drop: standing.has(m.name) ? flush : m.name === 'Concealed lamps' ? shyer : beamed.has(m.name) ? lower : shy, pane: panes.has(m.name) ? isPane : noPane, inWall: masonry.has(m.name) ? deep : sheer });
                // Balustrades are close to mirrors. From the rooms behind them they are to be seen through.
                if (seen) shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `
#include <dithering_fragment>
#if NUM_CLIPPING_PLANES > 0
if ((transpose(mat3(viewMatrix)) * clippingPlanes[0].xyz).y < -.9 && clippingPlanes[0].w - dot(vClipPosition, clippingPlanes[0].xyz) - raised < ${n(cut + .1)}) gl_FragColor.a *= .45;
#endif`);
            };
            m.customProgramCacheKey = () => key;
        }
    });
}

// `brick`, `clad` and `ivory` are outer walls above the beams, at full height. The walls
// below them are in the exterior model, so they are drawn with its material: one
// light, one shadow and one colour at any hour. How wide and how high its pattern is.
// The model has the piers at the back and on the flanks in `clad` too. On the elevations they
// are tile, and only the pair in front is metal: `pier` is what stands behind `front`.
const tiles = { brick: ['Graphite wall', [2.4, 3.1]], clad: ['Aluminium cladding', [.85, .85]], pier: ['Charcoal upright', [2.4, 2.4]], ivory: ['Ivory ceramic', [2.4, 2.4]] };
const front = 7.3; // Plan metres
// The places where the exterior model differs from the walls of this one, x0, x1, y0, y1 in plan metres about `site`:
// two piers at the back are 灰白 and run past the cut, so nothing is drawn there, and one pier in a wall of `brick` is 灰黑.
const among = (rects) => (x, y) => rects.some(([x0, x1, y0, y1]) => x > x0 && x < x1 && y > y0 && y < y1);
const white = among([[-10.77, -10.24, 4.8, 5.96], [-5.79, -5.26, 4.8, 5.96]]), dark = among([[-4.12, -3.29, 9.31, 9.84]]);
const split = {
    clad: [['clad', (x, y) => y + site[1] < front], ['pier', (x, y) => y + site[1] >= front && !white(x, y)]],
    brick: [['brick', (x, y) => !dark(x, y)], ['pier', dark]],
};
const site = [15.65, 20.7]; // The pattern counts from here, in plan metres
// On their way up the walls are cut open at `top`. What shows inside them is
// drawn like the lids at the cut, so that they look solid. Once up, `top` clears
// the lids, which lie at the full height themselves.
const clear = full + .05, top = { value: clear };
const opened = /* glsl */ `
    if (vAt.y > top) discard;
    bool hollow = top < ${n(full - .001)} && !gl_FrontFacing;`;
const inside = 'vec3(.024, .027, .031)';
function tiled(source, size) {
    const m = source.clone();
    m.side = T.DoubleSide;
    m.onBeforeCompile = function (shader, renderer) {
        source.onBeforeCompile.call(source, shader, renderer);
        shader.uniforms.top = top;
        // The night light counts from the origin of the exterior model, which stands at that of the scene. The pattern
        // goes on from storey to storey.
        shader.vertexShader = 'varying vec3 vAt;\n' + shader.vertexShader
            .replace('xsPosition=position;', 'xsPosition=(modelMatrix*vec4(position,1.)).xyz;')
            .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;')
            .replace('#include <uv_vertex>', ['#include <uv_vertex>', ...['MAP', 'BUMPMAP', 'NORMALMAP', 'ROUGHNESSMAP'].map((k, i) =>
                `#ifdef USE_${k}\n${['vMapUv', 'vBumpMapUv', 'vNormalMapUv', 'vRoughnessMapUv'][i]}.y -= modelMatrix[3].y / ${n(size[1])};\n#endif`)].join('\n'));
        shader.fragmentShader = 'varying vec3 vAt;\nuniform float top;\n' + shader.fragmentShader
            .replace('#include <clipping_planes_fragment>', opened)
            .replace('#include <dithering_fragment>', `#include <dithering_fragment>\nif (hollow) gl_FragColor = linearToOutputTexel(vec4(${inside}, 1.));`);
    };
    m.customProgramCacheKey = () => `tall-${size}-` + source.customProgramCacheKey();
    adopted.add(m);
    return m;
}
function tiledWall(geometry, size, keep) {
    let g = geometry.clone();
    if (keep) {
        const p = g.getAttribute('position'), index = g.index, left = [];
        for (let i = 0; i < (index ?? p).count; i += 3) {
            const tri = [0, 1, 2].map((k) => index ? index.getX(i + k) : i + k);
            if (keep(tri.reduce((sum, k) => sum + p.getX(k), 0) / 3, -tri.reduce((sum, k) => sum + p.getZ(k), 0) / 3)) left.push(...tri);
        }
        g.setIndex(left);
    }
    if (g.index) g = g.toNonIndexed();
    g.computeVertexNormals();
    const p = g.getAttribute('position'), normal = g.getAttribute('normal'), at = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
        const along = Math.abs(normal.getX(i)) > .7 ? site[1] - p.getZ(i) : site[0] + p.getX(i);
        at.set([along / size[0], (1 - p.getY(i)) / size[1]], i * 2);
    }
    g.setAttribute('uv', new T.BufferAttribute(at, 2));
    // The model says how dark the exterior is below each wall.
    const shades = g.getAttribute('color'), tone = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) tone.fill(shades.getX(i), i * 3, i * 3 + 3);
    g.setAttribute('color', new T.BufferAttribute(tone, 3));
    g.deleteAttribute('uv1');
    return g;
}
const repeat = { asset: [1, 1], floor: [1.7, 1.7], oak: [1.3, 1.3], marble: [1.5, 1.5], tile: [1.2, 1.2], pale: [1.2, 1.2], stone: [1.2, 1.2], deck: [1.2, 1.2] };
const vertex = /* glsl */ `
attribute vec2 uv1;
attribute vec3 color;
varying vec2 vUv, vLight, vPlan;
varying vec3 vTint, vWorld, vAt;
uniform vec2 scale;
void main() {
    vAt = position;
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
varying vec3 vTint, vWorld, vAt;
uniform sampler2D map, dayLight, nightLight, homes;
uniform highp sampler2DShadow shade;
uniform mat4 toShade;
uniform vec3 sunWay;
uniform float dusk, warmth, mixed, fade, sunPower, shadeTexel, top, paneTop;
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
#ifdef TALL
    ${opened}
#endif
#ifdef PANE
    if (vAt.y < ${n(-lift)} || vAt.y > paneTop) discard;
#endif
    vec3 color = vTint;
#ifdef MAPPED
    color *= texture2D(map, vUv).rgb;
#endif
#if defined(GLASS)
    // Clear when looked through, and more of a mirror from the side.
    vec3 look = normalize(cameraPosition - vWorld), face = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
    float edge = pow(1. - abs(dot(look, face)), 3.);
    color *= mix(vec3(1.), vec3(.5, .46, .42), dusk);
    float alpha = .16 + .4 * edge;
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
#ifdef COMMON
    home = 0.; // Walls around the void of 2F, though those of the homes behind them
#endif
    float on = mix(step(picked.x, .5) + float(abs(home - picked.x) < .5), step(picked.y, .5) + float(abs(home - picked.y) < .5), mixed);
#if defined(TALL) && !defined(GLASS)
    if (hollow) color = ${inside} * mix(vec3(1.), vec3(.42, .44, .52), dusk);
#endif
    float grey = dot(color, vec3(.3, .55, .15));
    vec3 quiet = vec3(grey) * mix(.2, .15, dusk);
    color = mix(quiet, color, on);
    gl_FragColor = vec4(color, alpha * fade);
    #include <colorspace_fragment>
}`;

// `scene` holds the exterior model by the time a layout loads. Outer walls take its materials, and its windows their shape.
export function interiorPlan(renderer, scene) {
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
        sunPower: { value: 0 }, shadeTexel: { value: .02 }, top, paneTop: { value: cut - .012 },
    };
    // The light of the model at full height
    const sharedTall = { ...shared, dayLight: { value: blank(200) }, nightLight: { value: blank(0) } };
    const number = (id) => units.findIndex((u) => u.id === id) + 1;
    const parts = {}, tallParts = {}, low = new T.Group(), high = new T.Group(), windows = new T.Group();
    high.visible = false;
    root.add(low, high, windows);
    let loading = null, night = null, pixels = null, ready = false;
    let loadingTall = null, nightTall = null, readyTall = false, facade = null, made = null, maps = null;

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
            corner.set(k & 1 ? 16.6 : -16.6, k & 2 ? (high.visible ? full : cut) + .1 : -.05, k & 4 ? 16.6 : -16.6).applyMatrix4(root.matrixWorld).applyMatrix4(eye.matrixWorldInverse);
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
    // Walls go on above the cut, and at full height up to the slab. Without them the sun would shine over every partition.
    function upperWalls(group, from) {
        const edges = new Map(), at = new T.Vector3();
        group.traverse((o) => {
            if (!o.isMesh || o.material.name !== 'cap') return;
            const p = o.geometry.getAttribute('position'), index = o.geometry.index;
            o.updateMatrix();
            const point = (i) => at.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(o.matrix).toArray();
            for (let i = 0; i < (index ?? p).count; i += 3) {
                const tri = [point(i), point(i + 1), point(i + 2)];
                if (tri.some((q) => q[1] < from - .2)) continue; // The floor of the void uses this class too
                tri.forEach((q, k) => {
                    const r = tri[(k + 1) % 3], name = (v) => Math.round(v[0] * 1000) + ',' + Math.round(v[2] * 1000);
                    const key = [name(q), name(r)].sort().join();
                    if (!edges.delete(key)) edges.set(key, [q, r]);
                });
            }
        });
        const points = [];
        for (const [[x0, , z0], [x1, , z1]] of edges.values()) {
            const low = from - .02, high = storey - lift;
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
    function needNightTall(draw) {
        nightTall ??= light('tall-night').then((t) => {
            sharedTall.nightLight.value = t;
            draw?.();
        }).catch((error) => {
            nightTall = null;
            console.warn('夜間室內光影未載入', error);
        });
        return nightTall;
    }
    async function geometry(name) {
        const loader = new GLTFLoader();
        const draco = new DRACOLoader();
        draco.setDecoderPath(new URL('../vendor/three/draco/', import.meta.url).href);
        loader.setDRACOLoader(draco);
        try {
            const model = await loader.loadAsync(new URL(name + '?' + version, base).href);
            model.scene.updateMatrixWorld();
            return model.scene;
        } finally {
            draco.dispose();
        }
    }
    const names = Object.keys(repeat);
    const material = (name, high, common) => made[(high ? 'tall-' : '') + (common ? 'common-' : '') + name] ??= new T.ShaderMaterial({
        name,
        uniforms: {
            ...(high ? sharedTall : shared), map: { value: maps[names.indexOf(name)] ?? null },
            scale: { value: new T.Vector2(1 / (repeat[name]?.[0] ?? 1), 1 / (repeat[name]?.[1] ?? 1)) },
        },
        defines: {
            ...(repeat[name] && { MAPPED: '' }), ...(high && { TALL: '' }), ...(common && { COMMON: '' }),
            ...({ glass: { GLASS: '' }, pane: { GLASS: '', PANE: '' }, cap: { FLAT: '' }, glow: { GLOW: '' } }[name]),
        },
        vertexShader: vertex, fragmentShader: fragment, side: T.DoubleSide, transparent: /glass|pane/.test(name), depthWrite: !/glass|pane/.test(name),
    });
    // The meshes of a model, sorted into the groups that floors switch on and off.
    function furnish(model, into, high) {
        model.traverse((o) => {
            if (!o.isMesh) return;
            let group = o;
            while (group.parent && group.parent !== model) group = group.parent;
            const own = o.material.name;
            for (const [name, keep] of (facade['Charcoal upright'] && split[own]) || [[own]]) {
                const [outer, size] = tiles[name] ?? [];
                const mesh = facade[outer]
                    ? new T.Mesh(tiledWall(o.geometry, size, keep), made[name] ??= tiled(facade[outer], size))
                    : new T.Mesh(o.geometry, material(name, high, group.name === 'void2'));
                mesh.receiveShadow = !!facade[outer];
                mesh.applyMatrix4(o.matrixWorld);
                if (!mesh.material.transparent) mesh.layers.enable(casting);
                (into[group.name] ??= new T.Group()).add(mesh);
            }
            // Draco keeps the colours normalised, the shader reads three of them.
            o.material.dispose();
        });
    }
    // Clear glass in the windows of one storey, in the shape of the mirrors that the exterior model has there.
    const glazed = {};
    function glaze(level) {
        if (glazed[level]) return glazed[level];
        const points = [], ground = floorLevel(level) + lift, at = new T.Vector3();
        for (const o of facade.panes) {
            const p = o.geometry.getAttribute('position'), index = o.geometry.index;
            for (let i = 0; i < (index ?? p).count; i += 3) {
                const tri = [0, 1, 2].map((k) => {
                    at.fromBufferAttribute(p, index ? index.getX(i + k) : i + k).applyMatrix4(o.matrixWorld);
                    return [at.x * Math.sin(a) - at.z * Math.cos(a), at.y - ground, at.x * Math.cos(a) + at.z * Math.sin(a)];
                });
                const [x, y, z] = [0, 1, 2].map((k) => (Math.min(...tri.map((q) => q[k])) + Math.max(...tri.map((q) => q[k]))) / 2);
                if (tri.every((q) => q[1] < 0) || tri.every((q) => q[1] > heads)) continue;
                // The plan draws the balcony doors open, with glass of their own.
                if (doors.some(([x0, x1, y0, y1]) => x > x0 && x < x1 && -z > y0 && -z < y1)) continue;
                points.push(...tri.flat());
            }
        }
        const g = new T.BufferGeometry(), tint = new T.Color('#dcebec'), count = points.length / 3;
        g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
        g.setAttribute('color', new T.Float32BufferAttribute(Array.from({ length: count }, () => tint.toArray()).flat(), 3));
        const mesh = new T.Mesh(g, material('pane', false));
        windows.add(mesh);
        return glazed[level] = mesh;
    }
    async function build() {
        facade = { panes: [] };
        scene.updateMatrixWorld();
        scene.traverse((o) => {
            if (!o.isMesh) return;
            facade[o.material.name] ??= o.material;
            if (panes.has(o.material.name)) facade.panes.push(o);
        });
        const [model, day, mask, ...surfaces] = await Promise.all([
            geometry('floor.glb'), light('day'), image('mask.webp'), ...names.map(surface),
            shared.dusk.value > .02 ? needNight() : null,
        ]);
        maps = surfaces;
        made = {};
        shared.dayLight.value = day;
        const homes = new T.Texture(mask);
        Object.assign(homes, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false, flipY: false, needsUpdate: true });
        shared.homes.value = homes;
        const canvas = new OffscreenCanvas(mask.width, mask.height);
        const pen = canvas.getContext('2d', { willReadFrequently: true });
        pen.drawImage(mask, 0, 0);
        pixels = pen.getImageData(0, 0, mask.width, mask.height);
        furnish(model, parts, false);
        for (const part of Object.values(parts)) part.add(upperWalls(part, cut));
        low.add(...Object.values(parts));
        ready = true;
    }
    async function buildTall() {
        const [model, day] = await Promise.all([
            geometry('tall-floor.glb'), light('tall-day'), shared.dusk.value > .02 ? needNightTall() : null,
        ]);
        sharedTall.dayLight.value = day;
        furnish(model, tallParts, true);
        for (const [name, part] of Object.entries(tallParts)) {
            part.add(upperWalls(part, full));
            part.visible = parts[name]?.visible ?? true;
        }
        high.add(...Object.values(tallParts));
        readyTall = true;
    }

    return {
        root,
        adopt,
        get ready() { return ready; },
        load() {
            loading ??= build().catch((error) => {
                loading = null;
                throw error;
            });
            return loading;
        },
        get tallReady() { return readyTall; },
        // The storey at full height, over and above load().
        loadTall() {
            loadingTall ??= buildTall().catch((error) => {
                loadingTall = null;
                throw error;
            });
            return loadingTall;
        },
        // From the cut, 0, to walls at full height, 1. Returns how much higher the exterior model is to be cut.
        raise(amount) {
            const up = readyTall && amount > 0;
            top.value = up && amount < 1 ? T.MathUtils.lerp(cut, full, amount) : clear;
            raised.value = up ? Math.min(full, top.value) - cut : 0;
            shared.paneTop.value = cut - .012 + raised.value;
            shy.value = Math.max(0, shared.paneTop.value - beams);
            if (high.visible !== up) sun.stale = true;
            high.visible = up;
            low.visible = !up;
            return raised.value;
        },
        // `floor` may be fractional while the cut slides between storeys. `there`: the cut is no longer on its way down.
        show(floor, there) {
            const level = Math.round(floor);
            root.position.y = floorLevel(floor) + lift;
            // On 2F the balconies beside a terrace are part of it.
            const on = { a6: level !== 2, void: level === 2, void2: level === 2, balcony: level !== 2, terrace2: level === 2, terrace3: level === 3, top: level === topFloor };
            for (const [name, part] of [...Object.entries(parts), ...Object.entries(tallParts)]) part.visible = on[name] ?? true;
            windows.visible = there; // Until then the mirrors are in place
            if (!ready) return;
            const mine = glaze(level);
            for (const mesh of windows.children) mesh.visible = mesh === mine;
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
            if (readyTall && dusk > .02) needNightTall(draw);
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
