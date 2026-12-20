// Unit positions in plan metres from the tower centre: X runs north-east,
// Y runs north-west. Party walls meet the facade at the centre of a pier.
// Floor outlines for the small plan are pixels of 4-15F.webp at 1500 wide.
export const bearing = 52.25;
export const topFloor = 15;
export const firstFloor = 2;
export const storey = 3.1;
export const floorLevel = (floor) => 5.38 + storey * (floor - 2);

const heading = { NE: bearing, SE: bearing + 90, SW: bearing + 180, NW: bearing + 270 };
const sideName = { NE: '東北側', SE: '東南側', SW: '西南側', NW: '西北側' };

// The first side faces the living room. Both sides of a corner unit are
// viewed from slightly round the corner, so `turn` points towards the other.
const unit = (id, x0, x1, y0, y1, sides, label, outline) => ({
    id, x0, x1, y0, y1, label, outline,
    sides: sides.map(([key, turn]) => {
        const ends = {
            NE: [[x1, y0], [x1, y1]],
            SE: [[x0, y0], [x1, y0]],
            SW: [[x0, y1], [x0, y0]],
            NW: [[x1, y1], [x0, y1]],
        }[key];
        return { key, name: sideName[key], ends, az: heading[key] + turn };
    }),
});

export const units = [
    unit('A1', -4.16, 5.55, 4.8, 15.08, [['NW', -22], ['SW', 22]], [797, 160],
        '682,70 838,70 838,47 897,47 897,70 913,70 913,246 904,246 904,311 750,311 750,249 682,249'),
    unit('A2', 5.55, 15.27, 4.8, 15.08, [['NW', 22], ['NE', -22]], [1030, 160],
        '916,70 1143,70 1143,249 1079,249 1079,310 960,310 960,367 904,367 904,313 928,313 928,246 916,246'),
    unit('A3', 5.55, 15.27, -4.13, 4.8, [['NE', 12]], [1025, 429],
        '904,371 962,371 962,313 1092,313 1092,388 1141,388 1141,487 1092,487 1092,545 962,545 962,487 904,487'),
    unit('A5', 5.55, 15.27, -15.23, -4.13, [['SE', -22], ['NE', 22]], [1030, 698],
        '904,493 958,493 958,549 1079,549 1079,609 1143,609 1143,786 916,786 916,604 924,604 924,534 904,534'),
    unit('A6', -3.1, 5.55, -15.23, -4.6, [['SE', 10]], [799, 655],
        '687,556 900,556 900,572 911,572 911,738 840,738 840,787 740,787 740,738 687,738'),
    unit('A7', -15.43, -3.1, -15.23, -5.42, [['SE', 22], ['SW', -22]], [560, 728],
        '476,606 684,606 684,786 673,786 673,822 530,822 530,798 400,798 400,692 446,692 446,650 476,650'),
    unit('A8', -15.43, -5.1, -3.85, 5.93, [['NW', -22], ['SW', 22]], [527, 400],
        '400,308 500,308 500,280 617,280 617,308 627,308 627,543 472,543 472,486 400,486'),
];
export const plate = '660,37 1167,37 1167,829 365,829 365,277 660,277';

// The lobby void takes the place of A6 on the second floor.
export const exists = (id, floor) =>
    units.some((u) => u.id === id) && floor >= firstFloor && floor <= topFloor && !(id === 'A6' && floor === 2);

// Where the orbit camera settles. `dist` is for a full unobstructed screen.
export function unitPose(id, floor, side = 0) {
    const u = units.find((item) => item.id === id);
    const { ends: [a, b], az } = u.sides[side];
    return {
        x: (a[0] + b[0]) / 2,
        y: (a[1] + b[1]) / 2,
        cy: floorLevel(floor) + 1.5,
        az,
        // Look over the street trees at the lowest floors.
        el: 5 + 11 * Math.max(0, (5 - floor) / 3),
        dist: 33,
    };
}

// Outer limits of each home on the furniture plans, balconies included.
const rooms = {
    A1: [-3.5, 5.7, 4.5, 14.9], A2: [5, 14.5, 2.3, 14], A3: [5, 14.5, -4.5, 4.8], A5: [5, 14.5, -13.7, -2.1],
    A6: [-3.3, 5.7, -13.8, -4.5], A7: [-14.3, -3, -15.2, -6.4], A8: [-14.3, -5.3, -4.5, 6],
};
// The open floor from above, turned like the furniture plans. `wide` is the
// width of the home for its depth, which decides how far to step back.
export function planPose(id, floor) {
    const [x0, x1, y0, y1] = rooms[id];
    return {
        x: (x0 + x1) / 2, y: (y0 + y1) / 2, cy: floorLevel(floor) + .9,
        az: bearing + 90, el: 85, dist: (y1 - y0) * 2.05 + 1.9, wide: (x1 - x0) / (y1 - y0),
    };
}

const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
const direction = (az) => {
    const r = ((az - bearing) * Math.PI) / 180;
    return [Math.cos(r), -Math.sin(r)];
};
// Some close-ups look away from the tower, with the camera against the wall.
// Circle the subject to its far side first. Backing away would hit the tower.
export function detour({ x, y, cy, az, el, dist }) {
    const half = 17, inside = (v) => Math.abs(v) < half;
    if (inside(x) && inside(y)) return null;
    const [dx, dy] = direction(az);
    let enter = 0, leave = Infinity;
    for (const [p, d] of [[x, dx], [y, dy]]) {
        if (Math.abs(d) < 1e-6) {
            if (!inside(p)) return null;
            continue;
        }
        const a = (-half - p) / d, b = (half - p) / d;
        enter = Math.max(enter, Math.min(a, b));
        leave = Math.min(leave, Math.max(a, b));
    }
    if (enter >= leave) return null;
    const limit = (v) => Math.min(half, Math.max(-half, v));
    const away = bearing - (Math.atan2(y - limit(y), x - limit(x)) * 180) / Math.PI;
    return { x, y, cy, az: away, el: Math.max(el, 12), dist: Math.max(dist, 14) };
}
const shortTurn = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;
function sweep(from, to, t) {
    const pose = { az: from.az + shortTurn(from.az, to.az) * t };
    for (const key of ['x', 'y', 'cy', 'el', 'dist']) pose[key] = from[key] + (to[key] - from[key]) * t;
    return pose;
}
// Orbit between two poses, taking the short way round. The orbit centre cuts
// through the tower, so back away first, then keep clear of the walls.
export function blendPose(from, to, k) {
    if (from.via) {
        const half = 0.4;
        if (k < half) return sweep(from, from.via, smooth(0, half, k));
        return blendPose(from.via, to, smooth(half, 1, k));
    }
    // A close-up starts beside the wall. Pull straight back before turning.
    const near = Math.min(1, Math.max(0, (30 - from.dist) / 12));
    const travel = k + (smooth(.2, 1, k) - k) * near;
    const mix = (key, t = travel) => from[key] + (to[key] - from[key]) * t;
    const turn = shortTurn(from.az, to.az);
    const pose = { x: mix('x'), y: mix('y'), cy: mix('cy'), el: mix('el'), az: from.az + turn * travel };
    const level = Math.cos((pose.el * Math.PI) / 180);
    const [dx, dy] = direction(pose.az);
    // Distance to leave a circle round the tower. Orbit centres beyond it are
    // taken on its rim, which keeps the result continuous as the view turns.
    const radius = 27, reach = Math.min(1, radius / Math.hypot(pose.x, pose.y));
    const along = (pose.x * dx + pose.y * dy) * reach;
    const depth = radius ** 2 - (pose.x ** 2 + pose.y ** 2) * reach ** 2;
    const clear = Math.max(0, Math.sqrt(along ** 2 + Math.max(0, depth)) - along) / level;
    const guard = smooth(0, .22, k) * (1 - smooth(.82, 1, k));
    const distance = mix('dist', k);
    pose.dist = distance + Math.max(0, clear - distance) * guard;
    return pose;
}

// Between the facade and the open floor, or across it. Level moves keep their
// height, with a small step back on the way so both homes stay in the picture.
export function blendPlan(from, to, k) {
    if (from.via) {
        const half = .36;
        return k < half ? sweep(from, from.via, smooth(0, half, k)) : sweep(from.via, to, smooth(half, 1, k));
    }
    const pose = sweep(from, to, k);
    pose.dist += Math.sin(Math.PI * k) * Math.hypot(to.x - from.x, to.y - from.y) * .3;
    return pose;
}

// Visitors can turn a close-up until the tower stands between the camera and
// its subject. No flight from there is clean, so the viewer cuts instead.
const tower = [[-15.45, 15.3, -15.25, 5.95], [-4.2, 15.3, 5.95, 15.1]]; // x0, x1, y0, y1
export function blocked(from, to) {
    for (let i = 1; i < 120; i++) {
        const p = blendPose(from, to, i / 120);
        const [dx, dy] = direction(p.az), e = (p.el * Math.PI) / 180;
        const x = p.x + dx * p.dist * Math.cos(e), y = p.y + dy * p.dist * Math.cos(e);
        if (p.cy + p.dist * Math.sin(e) > 57.8 + 0.6) continue;
        if (tower.some(([x0, x1, y0, y1]) => x > x0 - 0.6 && x < x1 + 0.6 && y > y0 - 0.6 && y < y1 + 0.6)) return true;
    }
    return false;
}
