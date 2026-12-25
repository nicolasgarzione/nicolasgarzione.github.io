/* Shared engine for the playable project drawings. It owns the canvas, the clock and
   the pointer, so each toy only has to say how it moves and what it looks like.
   Coordinates: x runs from -half to half, y from 0 (top) to 120. */

export interface Pt {
	x: number;
	y: number;
}
export type Rgb = readonly [number, number, number];

export const ORANGE: Rgb = [255, 122, 26];
export const MINT: Rgb = [92, 255, 176];
export const RED: Rgb = [255, 58, 30];
const INK: Rgb = [26, 10, 2];

export interface Pen {
	ctx: CanvasRenderingContext2D;
	half: number;
	/** Current main colour: orange at rest, mint in play. */
	rgb: Rgb;
	line(path: Path2D, width?: number, alpha?: number, rgb?: Rgb): void;
	fill(path: Path2D, alpha: number, rgb?: Rgb): void;
}

export interface Toy {
	/** True while there is anything left to animate. */
	readonly busy: boolean;
	/** Keeps moving slightly even at rest. */
	readonly idles?: boolean;
	/** Overrides the colour, e.g. red on a crash. */
	readonly mood?: Rgb | null;
	/** Wants vertical drags too, for as long as this is true. */
	readonly grabby?: boolean;
	half: number;
	step(dt: number): void;
	draw(pen: Pen): void;
	down(p: Pt): void;
	move(p: Pt): void;
	up(p: Pt, tap: boolean): void;
	/** Do something by yourself: the reward for a full sync. */
	wake(): void;
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Smooth path through f(0…1). */
export const curve = (n: number, f: (t: number) => readonly [number, number]) => {
	const p = new Path2D();
	for (let i = 0; i <= n; i++) p.lineTo(...f(i / n));
	return p;
};
export const segment = (x1: number, y1: number, x2: number, y2: number) => {
	const p = new Path2D();
	p.moveTo(x1, y1);
	p.lineTo(x2, y2);
	return p;
};
export const oval = (x: number, y: number, rx: number, ry: number) => {
	const p = new Path2D();
	p.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
	return p;
};

const STEP = 1 / 240;

export function mount(canvas: HTMLCanvasElement, toy: Toy) {
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	const dark = canvas.dataset.ink === 'dark';
	const still = matchMedia('(prefers-reduced-motion: reduce)');
	const rgb: [number, number, number] = [...(dark ? INK : ORANGE)];
	let scale = 1;
	let top = 0;
	let last = 0;
	let owed = 0;
	let visible = false;
	let inView = false;
	let synced = false;
	let frame = 0;
	let held: { id: number; x: number; y: number; at: number; moved: boolean } | null = null;

	const css = (c: Rgb, a: number) => `rgba(${c.map(Math.round).join()},${a})`;
	const pen: Pen = {
		ctx,
		half: 120,
		rgb,
		line(path, width = 1.4, alpha = 1, color = rgb) {
			if (!dark) {
				// Bloom, without the cost of an animated blur
				for (const [extra, a] of [[9, 0.06], [4, 0.14]] as const) {
					ctx.lineWidth = width + extra;
					ctx.strokeStyle = css(color, a * alpha);
					ctx.stroke(path);
				}
			}
			ctx.lineWidth = width;
			ctx.strokeStyle = css(color, alpha);
			ctx.stroke(path);
		},
		fill(path, alpha, color = rgb) {
			ctx.fillStyle = css(color, alpha);
			ctx.fill(path);
		},
	};

	const draw = () => {
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, top * scale);
		ctx.lineCap = ctx.lineJoin = 'round';
		toy.draw(pen);
	};

	const loop = (ms: number) => {
		const dt = Math.min((ms - last) / 1000, 0.05);
		last = ms;
		for (owed += dt; owed >= STEP; owed -= STEP) toy.step(STEP);

		let shift = 0;
		if (!dark) {
			const goal = toy.mood ?? (toy.busy ? MINT : ORANGE);
			goal.forEach((v, i) => {
				shift += Math.abs(v - rgb[i]!);
				rgb[i] = mix(rgb[i]!, v, Math.min(1, dt * 8));
			});
		}
		canvas.style.touchAction = toy.grabby ? 'none' : '';
		draw();
		const more = toy.busy || shift > 2 || (toy.idles && !still.matches);
		frame = visible && more ? requestAnimationFrame(loop) : 0;
	};
	const start = () => {
		if (frame || !visible) return;
		last = performance.now();
		frame = requestAnimationFrame(loop);
	};

	new ResizeObserver(() => {
		const dpr = Math.min(devicePixelRatio || 1, 2);
		canvas.width = canvas.clientWidth * dpr;
		canvas.height = canvas.clientHeight * dpr;
		scale = Math.min(canvas.height / 120, canvas.width / 240) || 1;
		top = (canvas.height / scale - 120) / 2;
		toy.half = pen.half = canvas.width / scale / 2;
		draw();
	}).observe(canvas);

	const wake = () => {
		// An idler is never quite at rest, so only a hand on it counts as busy
		if (still.matches || held || (toy.busy && !toy.idles)) return;
		toy.wake();
		start();
	};
	new IntersectionObserver(
		([entry]) => {
			const ratio = entry?.isIntersecting ? entry.intersectionRatio : 0;
			visible = ratio > 0;
			if (visible && (toy.busy || (toy.idles && !still.matches))) start();
			// Perform once it is properly in view, and again if they come back
			const now = ratio >= 0.75;
			if (now && !inView && synced) wake();
			inView = now;
		},
		{ threshold: [0, 0.01, 0.75, 1] },
	).observe(canvas);
	addEventListener('sync', () => {
		synced = true;
		if (inView) wake();
	});

	const at = (e: PointerEvent): Pt => {
		const r = canvas.getBoundingClientRect();
		const k = canvas.width / r.width / scale;
		return { x: (e.clientX - r.left - r.width / 2) * k, y: (e.clientY - r.top) * k - top };
	};
	canvas.addEventListener('pointerdown', (e) => {
		if (held || e.button) return;
		visible = true;
		held = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, moved: false };
		canvas.setPointerCapture(e.pointerId);
	});
	canvas.addEventListener('pointermove', (e) => {
		if (e.pointerId !== held?.id) return;
		if (!held.moved) {
			if (Math.hypot(e.clientX - held.x, e.clientY - held.y) < 5) return;
			held.moved = true;
			toy.down(at(e));
		} else toy.move(at(e));
		start();
	});
	const end = (e: PointerEvent) => {
		if (e.pointerId !== held?.id) return;
		const tap = !held.moved && e.type === 'pointerup' && e.timeStamp - held.at < 400;
		if (held.moved || tap) toy.up(at(e), tap);
		held = null;
		start();
	};
	canvas.addEventListener('pointerup', end);
	canvas.addEventListener('pointercancel', end);
	canvas.classList.add('on');
}
