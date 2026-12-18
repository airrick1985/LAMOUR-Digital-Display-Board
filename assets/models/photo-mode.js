// Full-frame equivalent, fitting the 36 mm side to the longer screen edge.
const halfFilmHeight = () => 18 / Math.max(1, innerWidth / innerHeight);
const equivalent = (fov) => Math.round(halfFilmHeight() / Math.tan(fov * Math.PI / 360));

export function photoMode(canvas, camera, draw, pauseOrbit) {
    const toggle = document.querySelector('#photo-toggle');
    const panel = document.querySelector('#photo-panel');
    const range = document.querySelector('#photo-range');
    const field = document.querySelector('#photo-mm');
    const presets = panel.querySelectorAll('[data-mm]');
    const shutter = document.querySelector('#shutter');
    const status = document.querySelector('#photo-status');
    const solar = document.querySelector('.xs-solar');
    const solarPanel = document.querySelector('#xs-panel');
    const compact = matchMedia('(max-width: 800px)');
    let enabled = false;
    let focal = null;
    let messageTimer;

    function sync() {
        const mm = focal ?? equivalent(camera.fov);
        range.value = mm;
        field.value = mm;
        range.setAttribute('aria-valuetext', mm + ' mm');
        for (const button of presets) button.setAttribute('aria-pressed', String(Number(button.dataset.mm) === mm));
    }
    function setLens(mm) {
        focal = mm === null ? null : Math.max(12, Math.min(300, Math.round(mm)));
        pauseOrbit();
        draw();
        sync();
    }
    function layout() {
        // On phones the two panels share space. Keep the lens active during solar edits.
        panel.hidden = !enabled || (compact.matches && !solarPanel.hidden);
        toggle.setAttribute('aria-expanded', String(!panel.hidden));
    }
    solar.addEventListener('panelresize', layout);
    compact.addEventListener('change', layout);
    toggle.onclick = () => {
        enabled = panel.hidden;
        if (enabled && compact.matches && !solarPanel.hidden) solar.querySelector('.xs-toggle').click();
        if (!enabled) focal = null;
        else pauseOrbit();
        layout();
        draw();
        sync();
    };
    for (const button of presets) button.onclick = () => setLens(Number(button.dataset.mm));
    range.oninput = () => setLens(range.valueAsNumber);
    document.querySelector('#reset-lens').onclick = () => setLens(null);
    // Leave partial values alone while typing, then clamp on commit.
    field.oninput = () => {
        if (field.validity.valid && field.value) setLens(field.valueAsNumber);
    };
    field.onchange = () => {
        if (field.value) setLens(field.valueAsNumber);
        else sync();
    };
    field.onkeydown = (event) => {
        if (event.key === 'Enter') field.blur();
    };
    panel.addEventListener('keydown', (event) => {
        // Arrow keys adjust the focused control without rotating or walking.
        if (event.target.matches('input') && event.key.startsWith('Arrow')) event.stopPropagation();
    });

    function message(text) {
        clearTimeout(messageTimer);
        status.textContent = text;
        status.hidden = false;
        messageTimer = setTimeout(() => { status.hidden = true; }, 1600);
    }
    function capture() {
        if (shutter.disabled) return;
        shutter.disabled = true;
        const now = new Date();
        const stamp = new Date(now - now.getTimezoneOffset() * 60000).toISOString().slice(0, 23).replace(/[:.T]/g, '-');
        const filename = '富宇樂慕_' + stamp + '_' + (focal ?? equivalent(camera.fov)) + 'mm.png';
        // The preserved WebGL frame contains the scene alone, even with panels open.
        try {
            canvas.toBlob((blob) => {
                shutter.disabled = false;
                if (!blob) return message('照片儲存失敗，請再試一次');
                const link = document.createElement('a');
                link.href = URL.createObjectURL(blob);
                link.download = filename;
                link.click();
                setTimeout(() => URL.revokeObjectURL(link.href), 30000);
                message('已拍照 · PNG ' + canvas.width + ' × ' + canvas.height);
            }, 'image/png');
        } catch {
            shutter.disabled = false;
            message('照片儲存失敗，請再試一次');
        }
    }
    shutter.onclick = capture;
    return {
        get active() { return enabled; },
        capture,
        sync,
        fov(base) {
            return focal === null ? base : 360 / Math.PI * Math.atan(halfFilmHeight() / focal);
        },
    };
}
