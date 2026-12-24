import * as T from '../vendor/three/three.module.min.js';

const bindings = {
    KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right', KeyE: 'up', KeyQ: 'down',
    ArrowUp: 'forward', ArrowDown: 'back', ArrowLeft: 'left', ArrowRight: 'right',
    ShiftLeft: 'boost', ShiftRight: 'boost',
};
const clamp = T.MathUtils.clamp;
const floorMaterials = new Set([
    'Front pavers', 'Plaza pavers', 'Sidewalk pavers', 'Court pavers', 'Garden pavers', 'Dark inserts', 'Dark pavers',
    'Driveway setts', 'Driveway accents', 'Scooter bays', 'Entrance flagstone', 'Flagstones', 'Washed pebble', 'Court deck',
    'Deck planks', 'Rosette light', 'Rosette grey', 'Rosette dark', 'Granite promenade', 'Lawn', 'Gate paving', 'Play court', 'Basalt',
]);

// The orbit state is kept by the viewer, so leaving flight restores even a
// manually adjusted preset. The free camera moves in metres with Y always up.
export function freeCamera(cam, canvas, draw, changeMode) {
    const $ = (id) => document.getElementById(id);
    const start = $('free'), panel = $('flight');
    const held = new Map();
    const position = new T.Vector3(), home = new T.Vector3();
    const facing = new T.Euler(0, 0, 0, 'YXZ');
    const homeRotation = facing.clone();
    const ray = new T.Raycaster();
    const floors = [];
    const down = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0));
    let radius;
    let scene, active = false, speed = 1, prev = 0, trip, tap;
    const limit = Math.PI / 2 - .002;
    const speeds = [['慢速', .3], ['中速', 1], ['快速', 3]];

    function resetInput() {
        held.clear();
        trip = tap = null;
        prev = 0;
        panel.querySelectorAll('.held').forEach((b) => b.classList.remove('held'));
    }
    function restore() {
        resetInput();
        position.copy(home);
        facing.copy(homeRotation);
        draw();
    }
    function toggle(on) {
        resetInput();
        active = on;
        document.body.classList.toggle('flying', on);
        panel.hidden = !on;
        if (on) {
            // The main view has a shifted lens. Look along its centre ray.
            ray.setFromCamera({ x: 0, y: 0 }, cam);
            const d = ray.ray.direction;
            home.copy(cam.position);
            radius = Math.max(260, Math.hypot(home.x, home.z));
            homeRotation.set(Math.asin(clamp(d.y, -1, 1)), Math.atan2(-d.x, -d.z), 0);
            position.copy(home);
            facing.copy(homeRotation);
            cam.clearViewOffset();
            if (!$('xs-panel').hidden) document.querySelector('.xs-toggle').click();
        }
        changeMode();
        (on ? $('leave') : start).focus({ preventScroll: true });
    }
    start.onclick = () => toggle(true);
    $('leave').onclick = () => toggle(false);
    $('recenter').onclick = restore;
    $('speed').onclick = () => {
        speed = (speed + 1) % speeds.length;
        $('speed').textContent = speeds[speed][0];
    };

    // Accelerate across the site and slow automatically near the facade.
    function rate() {
        const reach = Math.max(0, Math.hypot(position.x, position.z) - 26, position.y - 60);
        return (2.6 + reach * .32) * speeds[speed][1];
    }
    function move(right, up, forward) {
        const c = Math.cos(facing.y), s = Math.sin(facing.y);
        const horizontal = forward * Math.cos(facing.x);
        position.x += right * c - horizontal * s;
        position.z -= right * s + horizontal * c;
        position.y += up + forward * Math.sin(facing.x);
    }
    function step(dt) {
        const keys = new Set(held.values());
        const axis = (a, b) => Number(keys.has(a)) - Number(keys.has(b));
        const x = axis('right', 'left'), y = axis('up', 'down'), z = axis('forward', 'back');
        if (!x && !y && !z) return false;
        const k = rate() * dt * (keys.has('boost') ? 3 : 1) / Math.hypot(x, y, z);
        move(x * k, y * k, z * k);
        return true;
    }
    function press(id, action) {
        if (held.has(id)) return;
        trip = null;
        held.set(id, action);
        // A quick click between animation frames should still move one step.
        if (action !== 'boost' && step(.045)) draw();
    }
    for (const b of panel.querySelectorAll('[data-move]')) {
        b.onpointerdown = (e) => {
            if (e.button !== 0) return;
            b.setPointerCapture(e.pointerId);
            b.classList.add('held');
            press(e.pointerId, b.dataset.move);
        };
        b.onpointerup = b.onpointercancel = b.onlostpointercapture = (e) => {
            held.delete(e.pointerId);
            b.classList.remove('held');
        };
        b.onclick = (e) => {
            if (!e.detail) {
                press('keyboard', b.dataset.move);
                held.delete('keyboard');
            }
        };
        b.oncontextmenu = (e) => e.preventDefault();
    }
    window.addEventListener('keyup', (e) => held.delete(e.code));
    window.addEventListener('blur', resetInput);
    document.addEventListener('visibilitychange', resetInput);

    function approach(e) {
        const x = e.clientX / canvas.clientWidth, y = e.clientY / canvas.clientHeight;
        ray.setFromCamera({ x: 2*x - 1, y: 1 - 2*y }, cam);
        const hit = ray.intersectObject(scene, true)[0];
        if (!hit) return;
        const d = ray.ray.direction;
        const travel = Math.max(0, hit.distance - clamp(hit.distance * .24, 1.1, 9));
        const yaw = Math.atan2(-d.x, -d.z) - facing.y;
        trip = {
            from: position.clone(), to: ray.ray.at(travel, new T.Vector3()),
            pitch: facing.x, tilt: Math.asin(clamp(d.y,-1,1)) - facing.x,
            yaw: facing.y, turn: Math.atan2(Math.sin(yaw), Math.cos(yaw)),
            start: performance.now(), duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 530,
        };
    }
    return {
        get active() { return active; },
        enable(model, ground) {
            floors.push(ground);
            scene = model;
            model.traverse((obj) => {
                if (obj.isMesh && floorMaterials.has(obj.material.name)) floors.push(obj);
            });
            start.hidden = false;
        },
        key(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                if (!e.repeat) toggle(false);
            } else if (!e.metaKey && !e.ctrlKey && !e.altKey && bindings[e.code]) {
                e.preventDefault();
                if (!e.repeat) press(e.code, bindings[e.code]);
            }
        },
        tick(ms) {
            const dt = prev ? clamp((ms - prev) / 1000, 0, .08) : 0;
            prev = ms;
            if (trip) {
                const t = trip.duration ? clamp((ms-trip.start)/trip.duration, 0, 1) : 1;
                const k = t*t*(3 - 2*t);
                position.lerpVectors(trip.from, trip.to, k);
                facing.set(trip.pitch + k * trip.tilt, trip.yaw + k * trip.turn, 0);
                if (t === 1) trip = null;
                draw();
            } else if (held.size && step(dt)) draw();
        },
        project() {
            // Stop before flying out of sight of the site. The rear garden is
            // several metres below the entrance, so follow the local paving.
            const range = Math.hypot(position.x, position.z);
            if (range > radius) {
                position.x *= radius / range;
                position.z *= radius / range;
            }
            if (position.y < 5) {
                down.ray.origin.set(position.x, 5, position.z);
                // The courtyard slab spans the basement passage. Below it,
                // follow the ramp or basement floor instead of jumping upstairs.
                const floor = down.intersectObjects(floors, false).find(({ object, point }) =>
                    object.material.name !== 'Court pavers' || point.y <= position.y + 1
                );
                if (floor) position.y = Math.max(position.y, floor.point.y + .24);
            }
            position.y = clamp(position.y, -4.48, Math.max(340, home.y));
            facing.x = clamp(facing.x, -limit, limit);
            cam.position.copy(position);
            cam.rotation.copy(facing);
            cam.aspect = innerWidth / innerHeight;
            cam.updateProjectionMatrix();
            return T.MathUtils.radToDeg(-facing.x);
        },
        down(e, count) {
            trip = null;
            if (count > 1) tap = null;
            else if (e.pointerType === 'touch') {
                const now = performance.now();
                if (tap && now - tap.time < 320 && Math.hypot(tap.x-e.clientX, tap.y-e.clientY)<25) {
                    tap = null;
                    approach(e);
                } else tap = { x: e.clientX, y: e.clientY, time: now };
            }
        },
        approach,
        drag(e, last, other) {
            trip = null;
            if (tap && Math.hypot(tap.x - e.clientX, tap.y - e.clientY) > 8) tap = null;
            const dx = e.clientX - last.clientX, dy = e.clientY - last.clientY;
            const scale = 2 * Math.tan(T.MathUtils.degToRad(cam.fov/2)) / innerHeight;
            if (other || e.shiftKey || e.buttons === 2 || e.buttons === 4) {
                const pan = scale * rate() * (other ? 1 : 2);
                move(-dx * pan, dy * pan * Math.cos(facing.x), -dy * pan * Math.sin(facing.x));
                if (other) {
                    const gap = (p) => Math.max(10, Math.hypot(other.clientX-p.clientX, other.clientY-p.clientY));
                    move(0, 0, Math.log(gap(e) / gap(last)) * rate() * 2);
                }
            } else {
                facing.y -= dx * scale * 1.9;
                facing.x -= dy * scale * 1.9;
            }
            draw();
        },
        wheel(e) {
            trip = null;
            const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1);
            move(0, 0, -clamp(pixels, -180, 180) * .0018 * rate());
            draw();
        },
    };
}
