/* js/surprises.js — 驚喜盒
 * 由 js/topbar.js 結尾載入（只載一次），之後每次切頁 topbar.js 重跑時呼叫 mount()。
 * 整組功能都在這支檔案與 css/surprises.css，不改動其他頁面；要停用，刪掉 topbar.js 的「驚喜盒」那一段即可。
 *
 * 內容：
 *   1. 導覽列右側的 ✦ 按鈕（選單：房貸試算／成交慶祝／節氣氛圍開關）
 *   2. 房貸試算：本息平均攤還，含寬限期；車位價格讀 js/basic-info-data.js
 *   3. 成交慶祝：全螢幕煙火＋恭賀字卡（戶別取自 assets/models/units.js）
 *   4. 首頁節氣問候：依日期算出二十四節氣，聖誕／跨年／春節另有問候與飄雪、金箔
 *   5. 彩蛋：鍵盤輸入 lamour，或連點首頁 LOGO 五下，花瓣聚成一顆心
 *
 * 全部用 Canvas 與 Web Audio 即時產生，沒有外部圖片、音檔或網路請求。
 * 預覽其他日期：網址加 ?lmdate=2027-02-06
 */
(() => {
    if (window.LamourSurprises) return;

    const SELF = document.currentScript ? document.currentScript.src : '';
    const asset = (path) => (SELF ? new URL('../' + path, SELF).href : path);
    const SEASON_KEY = 'lamour.season';   // 'off' = 關閉節氣問候與季節氛圍

    /* ===================================================================
     * 小工具
     * =================================================================== */
    const $ = (sel, root = document) => root.querySelector(sel);
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const rand = (lo, hi) => lo + Math.random() * (hi - lo);
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

    const seasonOn = () => {
        try { return localStorage.getItem(SEASON_KEY) !== 'off'; } catch (e) { return true; }
    };
    const setSeason = (on) => {
        try { on ? localStorage.removeItem(SEASON_KEY) : localStorage.setItem(SEASON_KEY, 'off'); } catch (e) { /* ignore */ }
    };

    // 浮層放在 <html> 底下而不是 <body>：SPA 換頁會以 innerHTML 覆寫 body
    let root = null;
    function ensureRoot() {
        if (root && root.isConnected) return root;
        root = document.createElement('div');
        root.id = 'lm-root';
        document.documentElement.appendChild(root);
        return root;
    }

    // 畫布：座標一律用 CSS 像素，實際解析度另外設上限。
    // maxWidth 是畫布實際寬度的上限（像素）：4K 電視上全螢幕逐格重畫很吃效能，
    // 煙火這種本來就帶光暈的畫面用一半解析度看不出差別。
    function fitCanvas(canvas, maxWidth = Infinity) {
        const w = canvas.clientWidth || window.innerWidth;
        const h = canvas.clientHeight || window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5, maxWidth / w);
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { ctx, w, h };
    }

    function drawPetal(ctx, s) {
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.bezierCurveTo(s * 0.85, -s * 0.55, s * 0.75, s * 0.6, 0, s * 0.9);
        ctx.bezierCurveTo(-s * 0.75, s * 0.6, -s * 0.85, -s * 0.55, 0, -s);
        ctx.fill();
    }

    /* ===================================================================
     * 聲音（Web Audio 合成）。背景音樂被關掉時一律不出聲。
     * =================================================================== */
    let audioCtx = null;
    function audio() {
        const bgm = window._globalBGM;
        if (!bgm || bgm.paused || bgm.volume === 0) return null;
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try {
            // 音訊裝置出錯後 context 會被關閉，下次重新建立
            if (audioCtx && audioCtx.state === 'closed') audioCtx = null;
            if (!audioCtx) audioCtx = new AC();
            if (audioCtx.state === 'suspended') audioCtx.resume();
            return audioCtx;
        } catch (e) { return null; }
    }

    // 音效純屬點綴：任何錯誤都吞掉，不能影響畫面流程
    const quiet = (fn) => (...args) => { try { fn(...args); } catch (e) { /* ignore */ } };

    // 鐘琴：正弦波加一個八度泛音，指數衰減
    const chime = quiet((freqs, gap = 0.13, level = 0.12) => {
        const ac = audio();
        if (!ac) return;
        const t0 = ac.currentTime + 0.02;
        freqs.forEach((f, i) => {
            const t = t0 + i * gap;
            [[f, 1], [f * 2, 0.28], [f * 3.01, 0.1]].forEach(([freq, amp]) => {
                const osc = ac.createOscillator();
                const g = ac.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                g.gain.setValueAtTime(0, t);
                g.gain.linearRampToValueAtTime(level * amp, t + 0.012);
                g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
                osc.connect(g).connect(ac.destination);
                osc.start(t);
                osc.stop(t + 2.3);
            });
        });
    });

    // 煙火：低通濾過的短噪音
    const pop = quiet((level = 0.05) => {
        const ac = audio();
        if (!ac) return;
        const len = Math.floor(ac.sampleRate * 0.45);
        const buf = ac.createBuffer(1, len, ac.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
        const src = ac.createBufferSource();
        const lp = ac.createBiquadFilter();
        const g = ac.createGain();
        src.buffer = buf;
        lp.type = 'lowpass';
        lp.frequency.value = rand(500, 1100);
        g.gain.value = level;
        src.connect(lp).connect(g).connect(ac.destination);
        src.start();
    });

    /* ===================================================================
     * 日期：二十四節氣與節日
     * =================================================================== */
    function today() {
        const m = /[?&]lmdate=(\d{4})-(\d{1,2})-(\d{1,2})/.exec(location.search);
        return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : new Date();
    }

    // 太陽視黃經（度）。天文年曆的低精度公式，誤差約 0.01°（相當於 15 分鐘）
    function sunLongitude(ms) {
        const n = ms / 86400000 + 2440587.5 - 2451545.0;
        const g = (357.528 + 0.9856003 * n) * Math.PI / 180;
        const lon = 280.460 + 0.9856474 * n + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g);
        return ((lon % 360) + 360) % 360;
    }

    // 黃經每 15° 一個節氣，從春分（0°）起算
    const TERMS = [
        ['春分', '晝夜均分，春色正好'], ['清明', '氣清景明，萬物皆顯'], ['穀雨', '雨生百穀，靜待花開'],
        ['立夏', '萬物並秀，夏日初長'], ['小滿', '小得盈滿，恰是幸福'], ['芒種', '有種有收，日子有盼'],
        ['夏至', '日長之至，光滿一室'], ['小暑', '溫風徐來，綠蔭正濃'], ['大暑', '盛夏有蔭，歸家有涼'],
        ['立秋', '雲淡天高，涼風初至'], ['處暑', '暑氣漸收，秋意漸濃'], ['白露', '露凝而白，夜有微涼'],
        ['秋分', '平分秋色，月滿人圓'], ['寒露', '露氣漸寒，添衣歸家'], ['霜降', '霜葉漸紅，燈火可親'],
        ['立冬', '萬物收藏，圍爐正好'], ['小雪', '天寒欲雪，家有暖意'], ['大雪', '歲暮天寒，燈暖人安'],
        ['冬至', '日短之至，團圓正好'], ['小寒', '天寒歲暮，家暖如春'], ['大寒', '寒盡春來，靜候新歲'],
        ['立春', '東風解凍，萬象更新'], ['雨水', '春雨潤物，草木萌動'], ['驚蟄', '春雷始鳴，萬物甦醒']
    ];

    // 以臺灣時間（UTC+8）的一整天為單位：當天黃經跨過 15° 的倍數即為節氣日
    function termIndexAt(y, m, d, endOfDay) {
        const start = Date.UTC(y, m, d) - 8 * 3600000;
        return Math.floor(sunLongitude(start + (endOfDay ? 86400000 : 0)) / 15);
    }

    function solarTerm(date) {
        const y = date.getFullYear(), m = date.getMonth(), d = date.getDate();
        const index = termIndexAt(y, m, d, true);
        const isTermDay = index !== termIndexAt(y, m, d, false);
        let daysToNext = 0;
        for (let i = 1; i <= 17; i++) {
            if (termIndexAt(y, m, d + i, true) !== termIndexAt(y, m, d + i, false)) { daysToNext = i; break; }
        }
        return {
            name: TERMS[index][0],
            line: TERMS[index][1],
            isTermDay,
            next: TERMS[(index + 1) % 24][0],
            daysToNext
        };
    }

    // 農曆正月初一的國曆日期（月、日）
    const LUNAR_NEW_YEAR = {
        2027: [2, 6], 2028: [1, 26], 2029: [2, 13], 2030: [2, 3], 2031: [1, 23],
        2032: [2, 11], 2033: [1, 31], 2034: [2, 19], 2035: [2, 8], 2036: [1, 28]
    };

    // 節日：回傳 { line, effect }；effect 為 'snow'（飄雪）或 'gold'（金箔），沒有節日回傳 null
    function festival(date) {
        const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
        const cny = LUNAR_NEW_YEAR[y];
        if (cny) {
            const diff = Math.round((new Date(y, m - 1, d) - new Date(y, cny[0] - 1, cny[1])) / 86400000);
            if (diff === -1) return { line: '除夕圍爐，闔家團圓', effect: 'gold' };
            if (diff >= 0 && diff <= 4) return { line: '新春如意，喜迎新歲', effect: 'gold' };
            if (diff === 14) return { line: '元宵佳節，花好月圓', effect: 'gold' };
        }
        if (m === 12 && d === 24) return { line: 'Joyeux Noël・平安夜快樂', effect: 'snow' };
        if (m === 12 && d === 25) return { line: 'Joyeux Noël・聖誕快樂', effect: 'snow' };
        if (m === 12 && d === 31) return { line: 'Bonne Année・一起迎接新年', effect: 'gold' };
        if (m === 1 && d === 1) return { line: 'Bonne Année・新年快樂', effect: 'gold' };
        if (m === 12 && d >= 10 && d <= 26) return { line: null, effect: 'snow' };
        return null;
    }

    /* ===================================================================
     * 首頁：節氣問候與季節氛圍
     * =================================================================== */
    const WEEK = ['日', '一', '二', '三', '四', '五', '六'];

    function mountHero() {
        const hero = $('.hero');
        if (!hero) return;
        const oldChip = $('.lm-season-chip', hero);
        const oldCanvas = $('.lm-season-canvas', hero);
        if (!seasonOn()) {
            if (oldChip) oldChip.remove();
            if (oldCanvas) oldCanvas.remove();
            return;
        }

        const date = today();
        const term = solarTerm(date);
        const fest = festival(date);

        if (!oldChip) {
            const when = term.isTermDay
                ? `今日${term.name}`
                : `距${term.next}尚 ${term.daysToNext} 日`;
            const chip = document.createElement('div');
            chip.className = 'lm-season-chip';
            chip.innerHTML = `
                <span class="lm-season-seal">${term.name}</span>
                <span class="lm-season-text">
                    <span class="lm-season-date">${date.getMonth() + 1} 月 ${date.getDate()} 日　星期${WEEK[date.getDay()]}　·　${when}</span>
                    <span class="lm-season-line">${(fest && fest.line) || term.line}</span>
                </span>`;
            hero.appendChild(chip);
        }

        if (!oldCanvas && fest && fest.effect) {
            const canvas = document.createElement('canvas');
            canvas.className = 'lm-season-canvas';
            hero.appendChild(canvas);
            runSeasonCanvas(canvas, fest.effect);
        }
    }

    function runSeasonCanvas(canvas, effect) {
        let { ctx, w, h } = fitCanvas(canvas);
        const onResize = () => ({ ctx, w, h } = fitCanvas(canvas));
        window.addEventListener('resize', onResize);

        const snow = effect === 'snow';
        const GOLD = ['#f3dca8', '#d4af6e', '#fff1cf', '#e8c98a'];
        const count = snow ? 110 : 60;
        const make = (initial) => {
            const depth = Math.random();           // 0 遠、1 近
            return {
                x: rand(0, w),
                y: initial ? rand(0, h) : -20,
                r: snow ? 0.8 + depth * 2.6 : 2 + depth * 3.5,
                vy: snow ? 16 + depth * 34 : 20 + depth * 30,
                sway: rand(12, 46),
                freq: rand(0.3, 0.9),
                phase: rand(0, Math.PI * 2),
                alpha: snow ? 0.35 + depth * 0.55 : 0.5 + depth * 0.45,
                crystal: snow && depth > 0.86,       // 最近的幾片畫成六角雪花
                rot: rand(0, Math.PI * 2),
                spin: rand(-0.6, 0.6),
                color: pick(GOLD)
            };
        };
        const flakes = Array.from({ length: count }, () => make(true));

        let last = performance.now();
        function frame(now) {
            if (!canvas.isConnected) {
                window.removeEventListener('resize', onResize);
                return;
            }
            const dt = Math.min((now - last) / 1000, 0.05);
            last = now;
            const t = now / 1000;
            const wind = Math.sin(t * 0.11) * 10 + 6;
            ctx.clearRect(0, 0, w, h);

            for (let i = 0; i < flakes.length; i++) {
                const f = flakes[i];
                f.y += f.vy * dt;
                f.x += wind * dt * (0.4 + f.r * 0.25);
                f.rot += f.spin * dt;
                if (f.y > h + 20) flakes[i] = make(false);
                if (f.x > w + 30) f.x = -30;
                const x = f.x + Math.sin(t * f.freq + f.phase) * f.sway;

                if (snow) {
                    ctx.globalAlpha = f.alpha;
                    if (f.crystal) {
                        ctx.save();
                        ctx.translate(x, f.y);
                        ctx.rotate(f.rot);
                        ctx.strokeStyle = '#ffffff';
                        ctx.lineWidth = 1;
                        ctx.lineCap = 'round';
                        const s = f.r * 2.4;
                        ctx.beginPath();
                        for (let k = 0; k < 6; k++) {
                            const a = k * Math.PI / 3, c = Math.cos(a), sn = Math.sin(a);
                            ctx.moveTo(0, 0);
                            ctx.lineTo(c * s, sn * s);
                            // 每支臂上的一對小分岔
                            const bx = c * s * 0.6, by = sn * s * 0.6;
                            ctx.moveTo(bx, by);
                            ctx.lineTo(bx + Math.cos(a + 0.9) * s * 0.3, by + Math.sin(a + 0.9) * s * 0.3);
                            ctx.moveTo(bx, by);
                            ctx.lineTo(bx + Math.cos(a - 0.9) * s * 0.3, by + Math.sin(a - 0.9) * s * 0.3);
                        }
                        ctx.stroke();
                        ctx.restore();
                    } else {
                        ctx.fillStyle = '#ffffff';
                        ctx.beginPath();
                        ctx.arc(x, f.y, f.r, 0, Math.PI * 2);
                        ctx.fill();
                    }
                } else {
                    // 金箔：翻飛的小方片，翻到正面時閃一下
                    const flip = Math.sin(t * (1.2 + f.freq * 2) + f.phase);
                    ctx.save();
                    ctx.translate(x, f.y);
                    ctx.rotate(f.rot);
                    ctx.scale(1, 0.25 + Math.abs(flip) * 0.75);
                    ctx.globalAlpha = f.alpha * (0.55 + Math.max(flip, 0) * 0.45);
                    ctx.fillStyle = f.color;
                    ctx.fillRect(-f.r, -f.r * 0.7, f.r * 2, f.r * 1.4);
                    ctx.restore();
                }
            }
            ctx.globalAlpha = 1;
            requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    }

    /* ===================================================================
     * 導覽列按鈕與選單
     * =================================================================== */
    const ICON = {
        spark: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M11 3.5l1.7 5 5 1.7-5 1.7-1.7 5-1.7-5-5-1.7 5-1.7z"/><path d="M18.5 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>',
        calc: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 7.5h7M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 16h.01M12 16h.01M15.5 16h.01"/></svg>',
        burst: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg>',
        leaf: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-8 5-13 14-14 0 9-5 14-14 14z"/><path d="M5 19l8-8"/></svg>'
    };

    function mountButton() {
        const actions = $('.topbar-actions');
        if (!actions || $('.lm-gift', actions)) return;
        actions.insertAdjacentHTML('afterbegin', `
            <div class="lm-gift">
                <button class="lm-gift-btn" type="button" title="驚喜盒" aria-haspopup="true">${ICON.spark}</button>
                <div class="lm-gift-menu" role="menu">
                    <button type="button" role="menuitem" data-lm="mortgage">${ICON.calc}<span>房貸試算</span></button>
                    <button type="button" role="menuitem" data-lm="celebrate">${ICON.burst}<span>成交慶祝</span></button>
                    <button type="button" role="menuitemcheckbox" data-lm="season" aria-checked="${seasonOn()}">${ICON.leaf}<span>節氣氛圍</span><i class="lm-switch"></i></button>
                </div>
            </div>`);
    }

    function closeMenu() {
        const gift = $('.lm-gift.open');
        if (gift) gift.classList.remove('open');
    }

    // 導覽列每次切頁都會重建，所以事件掛在 document 上
    document.addEventListener('click', (e) => {
        const item = e.target.closest('.lm-gift-menu [data-lm]');
        if (item) {
            e.stopPropagation();
            const what = item.dataset.lm;
            if (what === 'season') {
                const on = !seasonOn();
                setSeason(on);
                item.setAttribute('aria-checked', String(on));
                mountHero();
                return;
            }
            closeMenu();
            if (what === 'mortgage') openMortgage();
            if (what === 'celebrate') openCelebrateSetup();
            return;
        }
        const btn = e.target.closest('.lm-gift-btn');
        if (btn) {
            e.stopPropagation();
            btn.parentElement.classList.toggle('open');
            return;
        }
        if (!e.target.closest('.lm-gift')) closeMenu();
    });

    /* ===================================================================
     * 浮層共用：開、關、Esc
     * =================================================================== */
    const openLayers = [];

    function openLayer(el, onClose) {
        ensureRoot().appendChild(el);
        openLayers.push({ el, onClose });
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('lm-show')));
    }

    function closeLayer(el) {
        const i = openLayers.findIndex((l) => l.el === el);
        if (i < 0) return;
        const [layer] = openLayers.splice(i, 1);
        el.classList.remove('lm-show');
        if (layer.onClose) layer.onClose();
        setTimeout(() => el.remove(), 450);
    }

    // 浮層開著時 Esc 只關浮層，不往下傳（topbar.js 的 Esc 會退出全螢幕）
    window.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !openLayers.length) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        closeLayer(openLayers[openLayers.length - 1].el);
    }, true);

    /* ===================================================================
     * 房貸試算
     * =================================================================== */
    const fmt = (n, digits = 0) => n.toLocaleString('zh-TW', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
    // 金額（萬元）→「3,000 萬」「1 億 2,500 萬」
    function fmtWan(v) {
        v = Math.round(v * 10) / 10;
        if (v >= 10000) {
            const yi = Math.floor(v / 10000), rest = Math.round(v - yi * 10000);
            return rest ? `${yi} 億 ${fmt(rest)} 萬` : `${yi} 億`;
        }
        return `${fmt(v, 1)} 萬`;
    }

    // 車位價格取自基本資料（單一資料來源）；讀不到就不顯示車位選項
    function loadParking() {
        const parse = () => {
            const info = window.LAMOUR_BASIC_INFO;
            if (!info) return [];
            const item = info.groups.flatMap((g) => g.items).find((it) => it.label === '車位售價');
            if (!item) return [];
            return [...item.value.matchAll(/(B\d)\s*[-－]\s*(\d+)\s*萬/g)].map((m) => ({ name: m[1], price: +m[2] }));
        };
        if (window.LAMOUR_BASIC_INFO) return Promise.resolve(parse());
        return new Promise((resolve) => {
            const s = document.createElement('script');
            s.src = asset('js/basic-info-data.js');
            s.onload = () => resolve(parse());
            s.onerror = () => resolve([]);
            document.head.appendChild(s);
        });
    }

    const MG_FIELDS = {
        price: { label: '房屋總價', unit: '萬', min: 500, max: 8000, step: 10, inc: 10 },
        ratio: { label: '貸款成數', unit: '%', min: 50, max: 85, step: 1, inc: 5 },
        rate: { label: '年利率', unit: '%', min: 1.5, max: 4.5, step: 0.01, inc: 0.05 }
    };

    function mortgage(s) {
        const total = s.price + s.parking;
        const loan = total * s.ratio / 100;
        const P = loan * 10000;
        const r = s.rate / 1200;
        const nGrace = s.grace * 12;
        const n = s.years * 12 - nGrace;
        const pay = r === 0 ? P / n : P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1);
        const payGrace = P * r;
        const interest = (payGrace * nGrace + pay * n - P) / 10000;
        return { total, loan, down: total - loan, pay, payGrace, interest };
    }

    function openMortgage() {
        if ($('.lm-mortgage')) return;
        const state = { price: 3000, parking: 0, ratio: 80, rate: 2.5, years: 30, grace: 0 };

        const sliderRow = (key) => {
            const f = MG_FIELDS[key];
            return `
            <div class="lm-row" data-key="${key}">
                <div class="lm-row-top">
                    <label>${f.label}</label>
                    <div class="lm-num">
                        <button type="button" data-dir="-1" aria-label="減少">−</button>
                        <input type="number" inputmode="decimal" min="${f.min}" max="${f.max}" step="${f.step}" value="${state[key]}">
                        <span>${f.unit}</span>
                        <button type="button" data-dir="1" aria-label="增加">＋</button>
                    </div>
                </div>
                <input type="range" class="lm-range" min="${f.min}" max="${f.max}" step="${f.step}" value="${state[key]}">
            </div>`;
        };
        const chipRow = (key, label, options) => `
            <div class="lm-row" data-key="${key}">
                <div class="lm-row-top"><label>${label}</label></div>
                <div class="lm-chips">${options.map(([v, text]) =>
                    `<button type="button" data-v="${v}"${v === state[key] ? ' class="on"' : ''}>${text}</button>`).join('')}</div>
            </div>`;

        const el = document.createElement('div');
        el.className = 'lm-overlay lm-mortgage';
        el.innerHTML = `
            <div class="lm-card" role="dialog" aria-label="房貸試算">
                <button class="lm-close" type="button" aria-label="關閉">×</button>
                <header class="lm-head"><span class="lm-eyebrow">Mortgage</span><h2>房貸試算</h2></header>
                <div class="lm-mg-body">
                    <div class="lm-mg-inputs">
                        ${sliderRow('price')}
                        <div class="lm-mg-parking"></div>
                        ${sliderRow('ratio')}
                        ${sliderRow('rate')}
                        ${chipRow('years', '貸款年限', [[20, '20 年'], [30, '30 年'], [40, '40 年']])}
                        ${chipRow('grace', '寬限期', [[0, '無'], [1, '1 年'], [2, '2 年'], [3, '3 年'], [5, '5 年']])}
                    </div>
                    <div class="lm-mg-result">
                        <div class="lm-mg-monthly">
                            <span class="lm-mg-label">每月應繳</span>
                            <div class="lm-mg-pay"><small>NT$</small><b data-out="pay"></b></div>
                            <div class="lm-mg-grace" data-out="grace"></div>
                        </div>
                        <div class="lm-mg-bar"><i class="d"></i><i class="l"></i><i class="i"></i></div>
                        <dl class="lm-mg-list">
                            <div><dt>總價<em data-out="withParking"></em></dt><dd data-out="total"></dd></div>
                            <div><dt><i class="dot d"></i>自備款</dt><dd data-out="down"></dd></div>
                            <div><dt><i class="dot l"></i>貸款金額</dt><dd data-out="loan"></dd></div>
                            <div><dt><i class="dot i"></i>利息總額</dt><dd data-out="interest"></dd></div>
                        </dl>
                    </div>
                </div>
                <p class="lm-note">＊ 以本息平均攤還試算，結果僅供參考；實際貸款成數、利率與年限依各銀行核定為準。</p>
            </div>`;

        const out = (name) => $(`[data-out="${name}"]`, el);

        function render() {
            const r = mortgage(state);
            out('pay').textContent = fmt(Math.round(r.pay));
            out('grace').innerHTML = state.grace
                ? `寬限期內（前 ${state.grace} 年）只繳利息，每月 <b>${fmt(Math.round(r.payGrace))}</b> 元`
                : `共 ${state.years * 12} 期，每期金額相同`;
            out('withParking').textContent = state.parking ? '（含車位）' : '';
            out('total').textContent = fmtWan(r.total);
            out('down').textContent = fmtWan(r.down);
            out('loan').textContent = fmtWan(r.loan);
            out('interest').textContent = fmtWan(r.interest);
            const sum = r.down + r.loan + r.interest;
            $('.lm-mg-bar .d', el).style.flexGrow = r.down / sum;
            $('.lm-mg-bar .l', el).style.flexGrow = r.loan / sum;
            $('.lm-mg-bar .i', el).style.flexGrow = r.interest / sum;

            el.querySelectorAll('.lm-row[data-key]').forEach((row) => {
                const key = row.dataset.key;
                const f = MG_FIELDS[key];
                if (f) {
                    const range = $('.lm-range', row), num = $('input[type="number"]', row);
                    range.value = state[key];
                    range.style.setProperty('--p', ((clamp(state[key], f.min, f.max) - f.min) / (f.max - f.min) * 100) + '%');
                    if (document.activeElement !== num) num.value = +state[key].toFixed(2);
                } else {
                    row.querySelectorAll('.lm-chips button').forEach((b) => b.classList.toggle('on', +b.dataset.v === state[key]));
                }
            });
        }

        el.addEventListener('input', (e) => {
            const row = e.target.closest('.lm-row[data-key]');
            if (!row || !MG_FIELDS[row.dataset.key]) return;
            const f = MG_FIELDS[row.dataset.key];
            const v = parseFloat(e.target.value);
            if (!isFinite(v)) return;
            // 手動輸入可以超過滑桿上限（例如總價破億），但不接受負數或零
            state[row.dataset.key] = e.target.type === 'range' ? v : clamp(v, f.step, row.dataset.key === 'price' ? 99999 : f.max);
            render();
        });
        el.addEventListener('change', render);

        el.addEventListener('click', (e) => {
            if (e.target === el || e.target.closest('.lm-close')) return closeLayer(el);
            const row = e.target.closest('.lm-row[data-key]');
            if (!row) return;
            const key = row.dataset.key;
            const stepBtn = e.target.closest('.lm-num button');
            if (stepBtn) {
                const f = MG_FIELDS[key];
                const next = state[key] + f.inc * +stepBtn.dataset.dir;
                state[key] = clamp(Math.round(next / f.inc) * f.inc, f.min, key === 'price' ? 99999 : f.max);
                state[key] = +state[key].toFixed(2);
                return render();
            }
            const chip = e.target.closest('.lm-chips button');
            if (chip) {
                state[key] = +chip.dataset.v;
                render();
            }
        });

        loadParking().then((list) => {
            if (!list.length || !el.isConnected) return;
            $('.lm-mg-parking', el).innerHTML = `
                <div class="lm-row" data-key="parking">
                    <div class="lm-row-top"><label>車位</label></div>
                    <div class="lm-chips">
                        <button type="button" data-v="0" class="on">不含</button>
                        ${list.map((p) => `<button type="button" data-v="${p.price}">${p.name}<small>${p.price} 萬</small></button>`).join('')}
                    </div>
                </div>`;
        });

        render();
        openLayer(el);
    }

    /* ===================================================================
     * 成交慶祝
     * =================================================================== */
    // 戶別與樓層取自外觀模型的戶別表；讀不到時用同一份內容的備援
    function loadUnits() {
        const fallback = {
            ids: ['A1', 'A2', 'A3', 'A5', 'A6', 'A7', 'A8'],
            first: 2,
            top: 15,
            exists: (id, floor) => !(id === 'A6' && floor === 2)
        };
        return import(asset('assets/models/units.js'))
            .then((m) => ({ ids: m.units.map((u) => u.id), first: m.firstFloor, top: m.topFloor, exists: m.exists }))
            .catch(() => fallback);
    }

    function openCelebrateSetup() {
        if ($('.lm-cele-setup')) return;
        const sel = { unit: null, floor: null };
        const el = document.createElement('div');
        el.className = 'lm-overlay lm-cele-setup';
        el.innerHTML = `
            <div class="lm-card" role="dialog" aria-label="成交慶祝">
                <button class="lm-close" type="button" aria-label="關閉">×</button>
                <header class="lm-head"><span class="lm-eyebrow">Félicitations</span><h2>成交慶祝</h2></header>
                <div class="lm-row"><div class="lm-row-top"><label>戶別</label><span class="lm-hint">可不選</span></div><div class="lm-chips" data-pick="unit"></div></div>
                <div class="lm-row"><div class="lm-row-top"><label>樓層</label></div><div class="lm-chips lm-chips-floor" data-pick="floor"></div></div>
                <button class="lm-go" type="button">開始慶祝</button>
            </div>`;

        let info = null;
        function render() {
            if (!info) return;
            const floors = [];
            for (let f = info.top; f >= info.first; f--) floors.push(f);
            $('[data-pick="unit"]', el).innerHTML = info.ids.map((id) =>
                `<button type="button" data-v="${id}"${sel.unit === id ? ' class="on"' : ''}>${id}</button>`).join('');
            $('[data-pick="floor"]', el).innerHTML = floors.map((f) => {
                const ok = !sel.unit || info.exists(sel.unit, f);
                return `<button type="button" data-v="${f}"${sel.floor === f ? ' class="on"' : ''}${ok ? '' : ' disabled'}>${f}F</button>`;
            }).join('');
        }

        el.addEventListener('click', (e) => {
            if (e.target === el || e.target.closest('.lm-close')) return closeLayer(el);
            const chip = e.target.closest('.lm-chips button');
            if (chip) {
                const kind = chip.parentElement.dataset.pick;
                const v = kind === 'floor' ? +chip.dataset.v : chip.dataset.v;
                sel[kind] = sel[kind] === v ? null : v;      // 再點一次取消
                if (sel.unit && sel.floor && !info.exists(sel.unit, sel.floor)) sel.floor = null;
                return render();
            }
            if (e.target.closest('.lm-go')) {
                closeLayer(el);
                celebrate(sel);
            }
        });

        loadUnits().then((u) => { info = u; render(); });
        openLayer(el);
    }

    function celebrate({ unit = null, floor = null } = {}) {
        if ($('.lm-cele-stage')) return;
        const label = [unit, floor ? `${floor}F` : null].filter(Boolean).join('<i>·</i>');
        const el = document.createElement('div');
        el.className = 'lm-overlay lm-cele-stage';
        el.innerHTML = `
            <canvas></canvas>
            <div class="lm-cele-text">
                <div class="lm-cele-script">Félicitations</div>
                <div class="lm-cele-title">恭賀成交</div>
                ${label ? `<div class="lm-cele-unit">${label}</div>` : ''}
                <div class="lm-cele-sub">歡迎成為富宇樂慕的家人</div>
            </div>
            <div class="lm-cele-hint">點一下畫面結束</div>`;

        let stop = null;
        const timer = setTimeout(() => closeLayer(el), 45000);
        openLayer(el, () => {
            clearTimeout(timer);
            // 淡出期間煙火繼續放，淡完才停
            setTimeout(() => stop && stop(), 450);
        });
        stop = runFireworks($('canvas', el));
        chime([523.25, 659.25, 783.99, 1046.5, 1318.5, 1568], 0.12, 0.11);
        // 字卡剛出現的前一秒不接受點擊，避免「開始慶祝」那一下連點就把它關掉
        setTimeout(() => el.addEventListener('click', () => closeLayer(el)), 1000);
    }

    function runFireworks(canvas) {
        let { ctx, w, h } = fitCanvas(canvas, 1920);
        const onResize = () => ({ ctx, w, h } = fitCanvas(canvas, 1920));
        window.addEventListener('resize', onResize);

        const COLORS = [[255, 232, 190], [212, 175, 110], [237, 175, 184], [247, 225, 215], [255, 250, 245], [176, 196, 177]];
        const rockets = [], sparks = [], flashes = [];
        let running = true, last = performance.now(), nextLaunch = 0;

        function launch(delay = 0) {
            const tx = w * rand(0.12, 0.88);
            rockets.push({
                x0: tx + rand(-0.06, 0.06) * w, tx,
                ty: h * rand(0.12, 0.46),
                t: -delay, dur: rand(0.9, 1.3),
                color: pick(COLORS)
            });
        }

        function explode(x, y, color) {
            const k = h / 1080;                         // 以 1080p 為基準縮放
            const ring = Math.random() < 0.22;
            const second = Math.random() < 0.4 ? pick(COLORS) : color;
            const count = ring ? 90 : Math.round(rand(110, 170));
            const power = rand(380, 640) * k;
            for (let i = 0; i < count; i++) {
                const a = ring ? (i / count) * Math.PI * 2 : rand(0, Math.PI * 2);
                const v = ring ? power * 0.8 : power * Math.sqrt(Math.random());
                const life = rand(1.6, 2.7);
                sparks.push({
                    x, y, px: x, py: y,
                    vx: Math.cos(a) * v, vy: Math.sin(a) * v,
                    life, age: 0,
                    color: i % 2 ? second : color,
                    w: rand(1.6, 3) * Math.max(k, 0.8)
                });
            }
            if (sparks.length > 2400) sparks.splice(0, sparks.length - 2400);
            flashes.push({ x, y, age: 0, r: power * 0.32, color });
            pop(0.045);
        }

        for (let i = 0; i < 5; i++) launch(i * 0.22);   // 開場連發

        function frame(now) {
            if (!running) return;
            const dt = Math.min((now - last) / 1000, 0.05);
            last = now;

            // 讓上一格淡掉一點，留下拖尾（畫布保持透明）
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
            ctx.fillRect(0, 0, w, h);
            ctx.globalCompositeOperation = 'lighter';
            ctx.lineCap = 'round';

            nextLaunch -= dt;
            if (nextLaunch <= 0) {
                launch();
                if (Math.random() < 0.3) launch(0.15);
                nextLaunch = rand(0.4, 0.9);
            }

            for (let i = rockets.length - 1; i >= 0; i--) {
                const r = rockets[i];
                r.t += dt;
                if (r.t < 0) continue;
                const p = Math.min(r.t / r.dur, 1);
                const e = 1 - Math.pow(1 - p, 2.2);       // 上升時減速
                const x = r.x0 + (r.tx - r.x0) * e;
                const y = h + (r.ty - h) * e;
                const [cr, cg, cb] = r.color;
                ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, 0.9)`;
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.moveTo(x, y + 14 * (1 - p) + 2);
                ctx.lineTo(x, y);
                ctx.stroke();
                if (p >= 1) {
                    rockets.splice(i, 1);
                    explode(r.tx, r.ty, r.color);
                }
            }

            // 爆開瞬間的閃光
            for (let i = flashes.length - 1; i >= 0; i--) {
                const f = flashes[i];
                f.age += dt;
                if (f.age > 0.22) { flashes.splice(i, 1); continue; }
                const [cr, cg, cb] = f.color;
                const glow = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r);
                glow.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${0.22 * (1 - f.age / 0.22)})`);
                glow.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
                ctx.fillStyle = glow;
                ctx.fillRect(f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
            }

            // 火花不用加色混合，重疊處才不會全部燒成白色，保留金與粉的顏色
            ctx.globalCompositeOperation = 'source-over';
            const drag = Math.exp(-1.5 * dt), gravity = 110 * (h / 1080);
            for (let i = sparks.length - 1; i >= 0; i--) {
                const s = sparks[i];
                s.age += dt;
                if (s.age >= s.life) { sparks.splice(i, 1); continue; }
                s.px = s.x; s.py = s.y;
                s.vx *= drag;
                s.vy = s.vy * drag + gravity * dt;
                s.x += s.vx * dt;
                s.y += s.vy * dt;
                const left = 1 - s.age / s.life;
                // 快熄滅時閃爍
                const twinkle = left < 0.35 ? 0.4 + Math.random() * 0.6 : 1;
                const [cr, cg, cb] = s.color;
                ctx.strokeStyle = `rgba(${cr}, ${cg}, ${cb}, ${Math.min(1, left * 1.4) * twinkle})`;
                ctx.lineWidth = s.w;
                ctx.beginPath();
                ctx.moveTo(s.px, s.py);
                ctx.lineTo(s.x, s.y);
                ctx.stroke();
            }
            ctx.globalCompositeOperation = 'source-over';
            requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);

        return () => {
            running = false;
            window.removeEventListener('resize', onResize);
        };
    }

    /* ===================================================================
     * 彩蛋：花瓣聚成一顆心
     * =================================================================== */
    function heart() {
        if ($('.lm-heart')) return;
        const el = document.createElement('div');
        el.className = 'lm-overlay lm-heart';
        el.innerHTML = '<canvas></canvas><div class="lm-heart-text"><span>L’amour</span><small>樂　慕</small></div>';
        ensureRoot().appendChild(el);
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('lm-show')));

        const canvas = $('canvas', el);
        const { ctx, w, h } = fitCanvas(canvas, 2880);
        const cx = w / 2, cy = h * 0.47;
        const scale = Math.min(w, h) * 0.0235;
        const COLORS = ['#f8d8de', '#f0c3cd', '#edafb8', '#fffaf5', '#e79aa8', '#ebcd9b'];

        // 心形曲線。直接對參數均勻取樣會在上方凹口與下方尖端擠成一團，所以改依弧長取樣
        const STEPS = 720, curve = [], arc = [0];
        for (let i = 0; i <= STEPS; i++) {
            const t = (i / STEPS) * Math.PI * 2;
            curve.push([
                16 * Math.pow(Math.sin(t), 3),
                -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))
            ]);
            if (i) arc.push(arc[i - 1] + Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]));
        }
        const onCurve = (u) => {
            const target = u * arc[STEPS];
            let i = 1;
            while (i < STEPS && arc[i] < target) i++;
            const f = (target - arc[i - 1]) / (arc[i] - arc[i - 1] || 1);
            return [curve[i - 1][0] + (curve[i][0] - curve[i - 1][0]) * f, curve[i - 1][1] + (curve[i][1] - curve[i - 1][1]) * f];
        };

        const FLY_END = 3.0, HOLD_END = 6.4, TOTAL = 9.6;
        const COUNT = 460;
        const petals = Array.from({ length: COUNT }, (_, n) => {
            const [hx, hy] = onCurve((n + Math.random()) / COUNT);
            const k = 1 - Math.pow(Math.random(), 2.2) * 0.16;     // 多數貼著輪廓，少數往內
            // 從畫面下緣與兩側飛入
            const side = Math.random();
            const sx = side < 0.6 ? rand(0, w) : (side < 0.8 ? -40 : w + 40);
            const sy = side < 0.6 ? h + rand(30, 160) : rand(h * 0.3, h);
            return {
                ox: hx * k, oy: hy * k,                             // 相對心形中心（未縮放）
                sx, sy,
                bend: rand(-0.35, 0.35),
                delay: rand(0, 1.0), dur: rand(1.5, 2.0),
                size: rand(5, 10) * Math.max(h / 1080, 0.75),
                rot: rand(0, Math.PI * 2), spin: rand(-1.6, 1.6),
                flip: rand(1.5, 4), phase: rand(0, Math.PI * 2),
                color: pick(COLORS),
                x: sx, y: sy, vx: 0, vy: 0, freed: false
            };
        });

        chime([659.25, 987.77, 1318.5], 0.2, 0.08);

        const start = performance.now();
        let last = start;
        function frame(now) {
            const t = (now - start) / 1000;
            const dt = Math.min((now - last) / 1000, 0.05);
            last = now;
            if (t > TOTAL || !el.isConnected) {
                el.remove();
                return;
            }
            if (t > HOLD_END - 0.5) el.classList.add('lm-fade');   // 放開前文字先淡出
            if (t > TOTAL - 1.2) el.classList.remove('lm-show');

            // 心跳：兩下一組
            const beatT = (t % 1.25) / 1.25;
            const beat = t > FLY_END - 0.4 && t < HOLD_END
                ? Math.max(0, Math.sin(beatT * Math.PI * 6)) * (beatT < 0.34 ? 1 : 0) * 0.045
                : 0;
            const s = scale * (1 + beat);

            ctx.clearRect(0, 0, w, h);
            for (const p of petals) {
                const tx = cx + p.ox * s, ty = cy + p.oy * s;
                if (t < HOLD_END) {
                    const q = clamp((t - p.delay) / p.dur, 0, 1);
                    const e = 1 - Math.pow(1 - q, 3);
                    // 沿一條微彎的路徑飛向定位，到位後輕輕浮動
                    const bow = Math.sin(q * Math.PI) * p.bend * w * 0.25;
                    const float = q >= 1 ? Math.sin(t * 1.3 + p.phase) * 2.2 : 0;
                    p.x = p.sx + (tx - p.sx) * e + bow;
                    p.y = p.sy + (ty - p.sy) * e + float;
                } else {
                    if (!p.freed) {
                        p.freed = true;
                        const a = Math.atan2(p.oy, p.ox) + rand(-0.5, 0.5);
                        const v = rand(60, 300) * (h / 1080);
                        p.vx = Math.cos(a) * v;
                        p.vy = Math.sin(a) * v - 60;
                    }
                    p.vx *= Math.exp(-0.9 * dt);
                    p.vy += 190 * (h / 1080) * dt;
                    p.x += p.vx * dt;
                    p.y += p.vy * dt;
                }
                p.rot += p.spin * dt;
                const fade = t < HOLD_END ? clamp((t - p.delay) * 3, 0, 1) : clamp(1 - (t - HOLD_END) / (TOTAL - HOLD_END - 0.3), 0, 1);
                ctx.save();
                ctx.translate(p.x, p.y);
                ctx.rotate(p.rot);
                ctx.scale(0.3 + Math.abs(Math.sin(t * p.flip + p.phase)) * 0.7, 1);
                ctx.globalAlpha = fade * 0.92;
                ctx.fillStyle = p.color;
                drawPetal(ctx, p.size);
                ctx.restore();
            }
            requestAnimationFrame(frame);
        }
        requestAnimationFrame(frame);
    }

    // 觸發一：鍵盤依序輸入 l a m o u r（輸入框內不算）
    let typed = '';
    document.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
        if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
        typed = (typed + e.key.toLowerCase()).slice(-6);
        if (typed === 'lamour') {
            typed = '';
            heart();
        }
    });

    // 觸發二：2.5 秒內連點首頁 LOGO 五下
    let taps = [];
    document.addEventListener('click', (e) => {
        if (!e.target.closest('.hero-logo')) return;
        const now = Date.now();
        taps = taps.filter((t) => now - t < 2500);
        taps.push(now);
        if (taps.length >= 5) {
            taps = [];
            heart();
        }
    });

    /* ===================================================================
     * 啟動
     * =================================================================== */
    function mount() {
        ensureRoot();
        mountButton();
        mountHero();
    }

    window.LamourSurprises = { mount, heart, celebrate, mortgage: openMortgage, solarTerm, festival };

    // 樣式載完才掛上按鈕，避免按鈕先以無樣式的樣子閃一下
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = asset('css/surprises.css') + '?v=1.0.0';
    let mounted = false;
    const go = () => { if (!mounted) { mounted = true; mount(); } };
    link.onload = go;
    link.onerror = go;
    setTimeout(go, 1500);
    document.head.appendChild(link);
})();
