/* The playable project drawings. Each one rests as its still drawing. */
import { AXLE_Y, Balancer, ROD, WHEEL } from './balance';
import { MINT, RED, clamp, curve, mix, oval, segment, type Pen, type Pt, type Toy } from './toy';
import { FLOOR, HOME, NAMES, SHELF, SLOT, TAG, cat, numerals, smidgeCurve, tag, vase } from './wires';

const { PI, sin, cos, abs, hypot, sign } = Math;
const TAU = PI * 2;

/* ---------- Self-balancing robot: drag its head, or tap to shove it ---------- */
export class Balance implements Toy {
	idles = true;
	private bot = new Balancer();
	private ghosts: { x: number; lean: number; age: number }[] = [];
	private trace: number[] = [];
	private clock = 0;
	private scope = 0;
	private act: [at: number, dir: number][] = []; // shoves still to come, by countdown

	set half(h: number) {
		this.bot.halfWidth = h;
	}
	private get calm() {
		const b = this.bot;
		return b.mode === 'balance' && !b.hand && abs(b.lean) < 0.03 && abs(b.x) < 4;
	}
	get busy() {
		return this.act.length > 0 || !this.calm || !this.bot.settled;
	}
	get mood() {
		return this.bot.mode === 'down' ? RED : this.calm ? ([255, 122, 26] as const) : null;
	}
	step(dt: number) {
		const b = this.bot;
		for (const cue of this.act) if ((cue[0] -= dt) <= 0) b.poke(cue[1]);
		this.act = this.act.filter((cue) => cue[0] > 0);
		b.step(dt);
		this.scope = clamp(this.scope + (this.calm ? -0.6 : 6) * dt, 0, 1);
		for (const g of this.ghosts) g.age += dt;
		this.clock += dt;
		if (this.clock < 0.05) return;
		this.clock = 0;
		this.ghosts = this.ghosts.filter((g) => g.age < 0.45);
		if (abs(b.spin) + abs(b.v) / 60 > 0.6) this.ghosts.push({ x: b.x, lean: b.lean, age: 0 });
		// Sensor noise, so it looks alive while it waits
		if (b.settled) b.spin += (Math.random() - 0.5) * 0.2;
		this.trace.push(b.lean);
		if (this.trace.length > 61) this.trace.shift();
	}
	draw(pen: Pen) {
		const { x, lean } = this.bot;
		const h = pen.half;
		if (this.scope > 0.01 && this.trace.length > 3) {
			// Its own lean over the last three seconds, like a scope
			const n = this.trace.length;
			const p = new Path2D();
			const pt = (i: number) =>
				[h - ((n - 1 - i) / 60) * h * 2, 55 - clamp(this.trace[i]!, -1, 1) * 42] as const;
			p.moveTo(...pt(0));
			for (let i = 1; i < n - 1; i++) {
				const [a, b] = [pt(i), pt(i + 1)];
				p.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
			}
			pen.line(p, 1.1, 0.35 * this.scope, MINT);
		}
		const rod = (rx: number, l: number) =>
			segment(rx, AXLE_Y, rx + ROD * sin(l), AXLE_Y - ROD * cos(l));
		pen.line(segment(3 - h, AXLE_Y + WHEEL, h - 3, AXLE_Y + WHEEL));
		for (const g of this.ghosts) pen.line(rod(g.x, g.lean), 1.2, 0.45 * (1 - g.age / 0.5));
		pen.line(rod(x, lean), 5);
		const head = this.bot.head;
		const [c, s] = [12 * cos(lean), 12 * sin(lean)];
		pen.line(segment(head.x - c, head.y - s, head.x + c, head.y + s), 5);
		pen.line(oval(x, AXLE_Y, WHEEL, WHEEL), 2.5);
		for (let i = 0; i < 3; i++) {
			const a = x / WHEEL + (i * PI) / 3;
			const [u, v] = [WHEEL * cos(a), WHEEL * sin(a)];
			pen.line(segment(x - u, AXLE_Y - v, x + u, AXLE_Y + v), 1.2, 0.6);
		}
	}
	down(p: Pt) {
		this.act = [];
		this.bot.hand = p;
	}
	move(p: Pt) {
		this.bot.hand = p;
	}
	up(p: Pt, tap: boolean) {
		this.act = [];
		this.bot.hand = null;
		if (tap) this.bot.poke(p.x > this.bot.x ? -1 : 1);
	}
	wake() {
		// Catches one, catches another, then gets flattened and stands back up
		this.act = [[0.35, 1], [1.7, -1], [3.1, 1], [3.25, 1]];
	}
}

/* ---------- Pounce: pull the cat back and let go, or tap; the vase never wins ---------- */
export class Pouncer implements Toy {
	half = 120;
	private static G = 420;
	private x = HOME;
	private y = 0; // height of its feet above the floor
	private vx = 0;
	private vy = 0;
	private turn = 0;
	private mode: 'sit' | 'aim' | 'fly' | 'guilty' | 'back' = 'sit';
	private pull = { x: 0, y: 0 };
	private from: Pt = { x: 0, y: 0 };
	private clock = 0;
	private squash = 0;
	private broken = false;
	private fresh = 1; // the next vase settling onto the shelf
	private since = 0; // since the smash
	private bits: { x: number; y: number; vx: number; vy: number; a: number; w: number; r: number }[] = [];

	get busy() {
		return this.mode !== 'sit' || this.broken || this.fresh < 1 || this.squash > 0.01;
	}
	get grabby() {
		return this.mode === 'aim';
	}
	private leap(vx: number, vy: number) {
		[this.vx, this.vy] = [vx, vy];
		this.mode = 'fly';
		this.clock = this.turn = 0;
	}
	private best() {
		// Just enough to arrive at the vase in half a second
		const t = 0.5;
		this.leap((SHELF.x - HOME) / t, (FLOOR - SHELF.y - 8 + (Pouncer.G * t * t) / 2) / t);
	}
	private smash() {
		this.broken = true;
		this.since = 0;
		this.vx *= 0.35;
		this.bits = Array.from({ length: 16 }, (_, i) => ({
			x: SHELF.x + 10 * cos(i * 2.4),
			y: SHELF.y - 20 + 16 * sin(i * 1.7),
			vx: 110 * cos(i * 2.4) + 50 * sign(this.vx),
			vy: -60 - 110 * abs(sin(i * 1.3)),
			a: i,
			w: 9 * sin(i * 5 + 1),
			r: 3 + (i % 3) * 2,
		}));
	}
	step(dt: number) {
		this.clock += dt;
		this.squash = Math.max(0, this.squash - dt * 4);
		if (this.mode === 'fly' || this.mode === 'back') {
			this.x += this.vx * dt;
			this.vy -= Pouncer.G * dt;
			this.y += this.vy * dt;
			if (this.mode === 'fly') {
				this.turn += dt * (this.broken ? 13 : 1.5) * sign(this.vx || 1);
				if (!this.broken && this.fresh === 1 && abs(this.x - SHELF.x) < 26 && abs(FLOOR - this.y - 14 - (SHELF.y - 18)) < 32)
					this.smash();
				if (abs(this.x) > this.half - 14) {
					this.x = clamp(this.x, 14 - this.half, this.half - 14);
					this.vx *= -0.5;
				}
			}
			if (this.y <= 0 && this.vy < 0) {
				this.y = this.turn = 0;
				this.squash = 1;
				if (this.mode === 'back') this.x = HOME;
				this.mode = this.mode === 'back' ? 'sit' : 'guilty';
				this.clock = 0;
			}
		} else if (this.mode === 'guilty' && this.clock > 0.9) {
			this.mode = 'back';
			this.vy = 150;
			this.vx = (HOME - this.x) / ((2 * this.vy) / Pouncer.G);
		}
		if (this.broken) {
			this.since += dt;
			for (const b of this.bits) {
				b.vy += Pouncer.G * dt;
				b.x += b.vx * dt;
				b.y += b.vy * dt;
				b.a += b.w * dt;
				if (b.y > FLOOR - 2) {
					b.y = FLOOR - 2;
					b.vy *= -0.3;
					b.vx *= 0.6;
					b.w *= 0.6;
				}
			}
			if (this.since > 2.6) {
				this.broken = false;
				this.bits = [];
				this.fresh = 0;
			}
		} else this.fresh = Math.min(1, this.fresh + dt * 2.5);
	}
	private speed() {
		return [this.pull.x * 4.6, this.pull.y * 4.6 + 60] as const;
	}
	draw(pen: Pen) {
		const { ctx, half, rgb } = pen;
		const at = (x: number, y: number, f: () => void, turn = 0, sx = 1, sy = 1) => {
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate(turn);
			ctx.scale(sx, sy);
			f();
			ctx.restore();
		};
		pen.line(segment(8 - half, FLOOR, half - 8, FLOOR));
		pen.line(segment(SHELF.x - SHELF.half, SHELF.y, SHELF.x + SHELF.half, SHELF.y), 4);
		if (!this.broken) {
			const drop = (1 - this.fresh) ** 2;
			at(SHELF.x, SHELF.y - 2 - 40 * drop, () => pen.line(new Path2D(vase), 2, 1 - drop));
		} else {
			const fade = clamp((2.6 - this.since) * 2, 0, 1);
			for (const b of this.bits)
				at(b.x, b.y, () => pen.line(new Path2D(`M${-b.r} ${b.r}L0 ${-b.r}L${b.r} ${b.r * 0.6}Z`), 1.4, fade), b.a);
			const up = Math.min(1, this.since * 2.5);
			ctx.font = '800 17px sans-serif';
			ctx.textAlign = 'center';
			ctx.fillStyle = `rgba(${rgb.join()},${fade})`;
			ctx.fillText('$3,800', SHELF.x, SHELF.y - 12 - 24 * up);
		}
		if (this.mode === 'aim') {
			const [vx, vy] = this.speed();
			for (let i = 1; i < 9; i++) {
				const t = i * 0.055;
				pen.fill(oval(this.x + vx * t, FLOOR - 20 - vy * t + (Pouncer.G * t * t) / 2, 2.6 - i * 0.15, 2.6 - i * 0.15), 0.9);
			}
		}
		const eyes = (x: number, y: number, r: number, look: number) => {
			for (const k of [-5, 5]) {
				pen.fill(oval(x + k, y, r, r), 1, [255, 214, 90]);
				pen.fill(oval(x + k + look, y, r * 0.42, r * 0.7), 1);
			}
		};
		if (this.mode === 'fly' || this.mode === 'back') {
			// All four legs out, and not a thought in its head
			const kick = sin(this.clock * 38) * 3;
			at(this.x, FLOOR - this.y - 16, () => {
				for (const [x, k] of [[-13, -9], [-8, -2], [11, 3], [15, 10]] as const)
					pen.line(segment(x, 3, x + k + kick * sign(k), 19), 5);
				pen.line(new Path2D('M-18 -3C-30 -6 -32 -18 -42 -17'), 5);
				pen.fill(oval(0, 0, 22, 9.5), 1);
				at(17, 43, () => {
					pen.fill(new Path2D(cat.head), 1);
					pen.fill(new Path2D(cat.ears), 1);
					eyes(6, -55, 4.4, 0);
				});
			}, this.turn, this.mode === 'back' ? -1 : 1);
			return;
		}
		const crouch = this.mode === 'aim' ? Math.min(1, hypot(this.pull.x, this.pull.y) / 60) : 0;
		const flat = this.squash * 0.3 * abs(cos(this.squash * 9)) + crouch * 0.28;
		const guilty = this.mode === 'guilty';
		at(this.x - crouch * 7, FLOOR, () => {
			pen.line(new Path2D(cat.tail), 5);
			for (const part of [cat.body, cat.head, cat.ears]) {
				pen.fill(new Path2D(part), 1);
				pen.line(new Path2D(part), 1.4);
			}
			eyes(5.5, -55, guilty ? 4.8 : 3.2, guilty ? 0 : 1);
		}, 0, 1 + flat * 0.5, 1 - flat);
	}
	down(p: Pt) {
		if (this.mode !== 'sit') return;
		this.mode = 'aim';
		this.from = p;
		this.pull = { x: 0, y: 0 };
	}
	move(p: Pt) {
		if (this.mode === 'aim') this.pull = { x: clamp(this.from.x - p.x, -40, 75), y: clamp(p.y - this.from.y, 0, 60) };
	}
	up(_: Pt, tap: boolean) {
		if (this.mode === 'aim') this.leap(...this.speed());
		else if (tap && this.mode === 'sit') this.best();
	}
	wake() {
		if (this.mode === 'sit') this.best();
	}
}

/* ---------- Price: drag to roll the price; tap to ring one up ---------- */
export class PriceTag implements Toy {
	half = 120;
	private price = 0; // 0 while the tag still says ???
	private from = 1;
	private goal = 0;
	private run = 1; // the count-up, 0 to 1
	private wait = 0;
	private angle = 0;
	private spin = 0;
	private pop = 0;
	private last: Pt | null = null;

	get busy() {
		return !!this.last || this.run < 1 || this.price > 0 || abs(this.angle) + abs(this.spin) > 0.004;
	}
	step(dt: number) {
		if (this.run < 1) {
			// Multiplies its way up, like the game's own reveal
			this.run = Math.min(1, this.run + dt / 1.1);
			this.price = this.from * (this.goal / this.from) ** (1 - (1 - this.run) ** 3);
			if (this.run === 1) {
				this.pop = 1;
				this.spin += 1.1;
				this.wait = 2.4;
			}
		} else if (!this.last && this.price && (this.wait -= dt) < 0) this.price = 0;
		this.pop = Math.max(0, this.pop - dt * 4);
		this.spin += (-90 * this.angle - 3.2 * this.spin) * dt;
		this.angle = clamp(this.angle + this.spin * dt, -0.07, 0.07);
	}
	private get text() {
		const p = this.price;
		if (!p) return '$???';
		return '$' + (p < 100 ? p.toFixed(2) : Math.round(p).toLocaleString('en-US'));
	}
	draw(pen: Pen) {
		const { ctx } = pen;
		const k = Math.min(1, pen.half / 120);
		const text = this.text;
		ctx.save();
		ctx.translate(TAG.x * k, TAG.y);
		ctx.rotate(this.angle);
		ctx.scale(k, k);
		pen.line(new Path2D(tag), 3);
		pen.line(oval(6, 0, 5, 5), 2);
		const h = Math.min(38, 226 / text.length) * (1 + this.pop * 0.12);
		pen.line(new Path2D(numerals(text, 110, h / 2, h)), Math.max(2.4, h / 7.6));
		ctx.restore();
	}
	private ring(goal: number) {
		this.from = goal > 1000 ? 1 : goal / 1000;
		this.goal = goal;
		this.run = 0;
	}
	down(p: Pt) {
		this.last = p;
		this.run = 1;
		if (!this.price) this.price = 20;
	}
	move(p: Pt) {
		if (!this.last) return;
		const dx = p.x - this.last.x;
		this.price = clamp(this.price * Math.exp(dx * 0.075), 0.01, 999_999_999);
		this.spin += dx * 0.02;
		this.last = p;
	}
	up(_: Pt, tap: boolean) {
		this.last = null;
		this.wait = 2.4;
		if (tap) this.ring(10 ** (Math.random() * 9.5 - 1));
	}
	wake() {
		this.ring(10 ** (5 + Math.random() * 3));
	}
}

/* ---------- Name It: every tap is one more clue; the seventh brings it to life ---------- */
export class Mystery implements Toy {
	half = 120;
	private static SHAPES = NAMES.map((n) => n.strokes.map((d) => new Path2D(d)));
	private which = 0;
	private shown = 3; // clues so far
	private land = 1; // the newest clue dropping in, 0 to 1
	private alive = 0; // seconds since it was finished
	private fade = 0;
	private auto = 0; // countdown to the next clue when playing by itself
	private pulled = 0;
	private last: Pt | null = null;
	private look = 0;

	get busy() {
		return !!this.last || this.land < 1 || this.alive > 0 || this.fade > 0 || this.auto > 0 || abs(this.look) > 0.01;
	}
	step(dt: number) {
		this.land = Math.min(1, this.land + dt / 0.24);
		if (!this.last) this.look = mix(this.look, 0, Math.min(1, dt * 5));
		if (this.fade > 0) {
			this.fade += dt / 0.35;
			if (this.fade < 1) return;
			// Something new to name, three clues in
			this.which = (this.which + 1) % NAMES.length;
			this.fade = this.alive = this.pulled = 0;
			this.shown = 3;
			this.land = 0;
		} else if (this.alive > 0) {
			this.alive += dt;
			if (this.alive > 4.2 && !this.last) this.fade = 0.001;
		} else if (this.auto > 0 && (this.auto -= dt) <= 0) {
			this.clue();
			this.auto = this.shown < 7 ? 0.42 : 0;
		}
	}
	private clue() {
		if (this.fade > 0 || this.shown >= 7) return;
		this.shown++;
		this.land = 0;
		if (this.shown === 7) this.alive = 0.001;
	}
	draw(pen: Pen) {
		const { ctx } = pen;
		const t = this.alive;
		const ease = 1 - (1 - this.land) ** 3;
		const seen = 1 - this.fade;
		// It hops once when it's named, then gets on with being itself
		const hop = t > 0 && t < 0.5 ? sin((t / 0.5) * PI) : 0;
		const calm = clamp((t - 0.5) * 2, 0, 1);
		const sway = sin(t * 3.2) * calm;
		ctx.save();
		ctx.translate(this.which === 2 ? sway * 9 : 0, 52 - hop * 7 - (this.which === 2 ? calm * (2 + 2 * sin(t * 4)) : 0));
		ctx.rotate(this.which === 0 ? sway * 0.1 : 0);
		ctx.scale(1 + hop * 0.06, 1 - hop * 0.04);
		Mystery.SHAPES[this.which]!.forEach((path, i) => {
			const on = i < this.shown;
			const newest = on && i === this.shown - 1;
			ctx.save();
			if (newest) ctx.translate(0, -12 * (1 - ease));
			// The toast is the last clue, and it pops
			if (this.which === 1 && i === 6 && t > 0) {
				ctx.beginPath();
				ctx.rect(-60, -90, 120, 72);
				ctx.clip();
				ctx.translate(0, 26 * (1 - clamp(t / 0.16, 0, 1)) - 7 * abs(sin(t * 6)) * Math.exp(-t * 1.6));
			}
			pen.line(path, 4, (on ? (newest ? ease : 1) : 0.14) * seen);
			ctx.restore();
		});
		if (t > 0.25) {
			const open = t % 1.9 > 1.76 ? 0.12 : 1;
			for (const [x, y] of NAMES[this.which]!.eyes) pen.fill(oval(x + this.look * 3, y, 3.4, 4.6 * open), seen);
			if (this.which !== 2) pen.line(curve(12, (k) => [(k - 0.5) * 9 + this.look * 3, (this.which ? 12 : -19) + 3 * sin(k * PI)]), 2, seen);
		}
		ctx.restore();
		// Rain, which stops at the umbrella
		if (this.which === 0 && calm > 0)
			for (let i = 0; i < 18; i++) {
				const x = (i - 8.5) * 11;
				const y = ((t * 95 + i * 47) % 118) - 8;
				if (abs(x) < 54 && y > 4 + (x * x) / 88) continue;
				pen.line(segment(x, y, x, y + 7), 1.6, 0.55 * calm * seen);
			}
		for (let i = 0; i < 7; i++) {
			const x = (i - 3) * SLOT.gap;
			const wave = t > 0 ? 4 * Math.max(0, sin(t * 9 - i * 0.7)) * Math.exp(-t * 1.4) : 0;
			pen.line(segment(x - SLOT.w / 2, SLOT.y - wave, x + SLOT.w / 2, SLOT.y - wave), 4, i < this.shown ? 1 : 0.25);
		}
	}
	down(p: Pt) {
		this.last = p;
		this.auto = 0;
	}
	move(p: Pt) {
		if (!this.last) return;
		// Dragging scratches clues out one after another, and it watches your finger
		this.pulled += hypot(p.x - this.last.x, p.y - this.last.y);
		if (this.pulled > 42) {
			this.pulled = 0;
			this.clue();
		}
		this.look = clamp(p.x / 60, -1, 1);
		this.last = p;
	}
	up(_: Pt, tap: boolean) {
		this.last = null;
		this.auto = 0;
		if (!tap) return;
		if (this.alive > 0.8) this.fade = Math.max(this.fade, 0.001);
		else this.clue();
	}
	wake() {
		if (!this.alive) this.auto = 0.3;
	}
}

/* ---------- Squint: rub the blur into an eye; tap and it blinks ---------- */
export class Eye implements Toy {
	half = 120;
	private focus = 0;
	private look = { x: 0, y: 0 };
	private aim = { x: 0, y: 0 };
	private lid = 1;
	private blink = 0;
	private linger = 0;
	private last: Pt | null = null;
	private auto = 0;

	get busy() {
		return this.focus > 0 || this.blink > 0 || this.auto > 0 || !!this.last;
	}
	step(dt: number) {
		if (this.auto > 0) {
			this.auto = Math.max(0, this.auto - dt);
			this.focus = Math.min(1, this.focus + dt * 1.4);
			this.aim = { x: 22 * sin(this.auto * 2.4), y: 0 };
			this.linger = 1;
		}
		if (!this.last && this.auto <= 0) {
			this.linger -= dt;
			if (this.linger < 0) this.focus = Math.max(0, this.focus - dt * 0.7);
			if (this.linger < 0.6) this.aim = { x: 0, y: 0 };
		}
		this.blink = Math.max(0, this.blink - dt);
		this.lid = this.blink > 0 ? abs(cos((this.blink / 0.32) * PI)) : 1;
		this.look.x += (this.aim.x - this.look.x) * Math.min(1, dt * 14);
		this.look.y += (this.aim.y - this.look.y) * Math.min(1, dt * 14);
	}
	draw(pen: Pen) {
		const f = this.focus * this.focus * (3 - 2 * this.focus);
		const k = Math.min(1, pen.half / 120);
		const lid = (rx: number, ry: number) =>
			curve(72, (t) => {
				const s = sin(t * TAU);
				return [rx * cos(t * TAU), 60 + ry * this.lid * s * Math.pow(abs(s) + 1e-6, 0.55 * f)];
			});
		for (let i = 0; i < 3; i++)
			pen.line(
				lid((112 - i * 15) * k, mix(54 - i * 6.2, 52 - i * 7, f)),
				mix(9 - i * 1.25, i === 1 ? 4 : 1.6, f),
				mix(0.14 + i * 0.13, i === 1 ? 1 : 0.45, f),
			);
		// Everything inside stays behind the lids
		pen.ctx.save();
		if (f > 0.02 || this.lid < 1) pen.ctx.clip(lid(97 * k, mix(60, 45, f)));
		const [lx, ly] = [this.look.x * f, 60 + this.look.y * f];
		const open = mix(this.lid, 1, f);
		for (let i = 3; i < 7; i++) {
			const r = 34 - (i - 3) * 6;
			pen.line(
				oval(lx, ly, mix(112 - i * 15, r, f), mix(54 - i * 6.2, r, f) * open),
				mix(9 - i * 1.25, i === 3 ? 3 : 1.3, f),
				mix(0.14 + i * 0.13, 1, f),
			);
		}
		if (f > 0.05)
			for (let i = 0; i < 28; i++) {
				const a = (i / 28) * TAU;
				const out = i % 2 ? 31 : 26;
				pen.line(
					segment(lx + 15 * cos(a), ly + 15 * sin(a), lx + out * cos(a), ly + out * sin(a)),
					1.5,
					f,
				);
			}
		pen.line(oval(lx, ly, 7, 7 * open), 6);
		pen.fill(oval(lx, ly, 9, 9), f);
		pen.ctx.restore();
	}
	down(p: Pt) {
		this.last = p;
		this.auto = 0;
	}
	move(p: Pt) {
		if (this.last) this.focus = Math.min(1, this.focus + hypot(p.x - this.last.x, p.y - this.last.y) / 330);
		this.last = p;
		const r = Math.max(1, hypot(p.x / 34, (p.y - 60) / 13));
		this.aim = { x: p.x / r, y: (p.y - 60) / r };
	}
	up(_: Pt, tap: boolean) {
		this.last = null;
		this.linger = 1.8;
		if (tap) this.blink = 0.32;
	}
	wake() {
		this.auto = 2.6;
	}
}

/* ---------- Smidge: draw until the ink runs out ---------- */
export class Ink implements Toy {
	half = 120;
	private static TANK = 420;
	private strokes: { x: number; y: number; w: number }[][] = [];
	private used = 0;
	private drawing = false;
	private wait = 0;
	private fade = 0;
	private shown = 1; // how much of the resting scribble is drawn

	get busy() {
		return this.drawing || this.strokes.length > 0 || this.shown < 1;
	}
	get grabby() {
		return this.strokes.length > 0;
	}
	step(dt: number) {
		if (this.drawing) return;
		if (this.strokes.length) {
			this.wait -= dt;
			if (this.wait < 0) this.fade += dt / 0.5;
			if (this.fade >= 1) this.clear();
		} else if (this.shown < 1) this.shown = Math.min(1, this.shown + dt / 1.1);
	}
	private clear() {
		this.strokes = [];
		this.used = this.fade = this.shown = 0;
	}
	draw(pen: Pen) {
		const k = Math.min(1, pen.half / 120);
		const n = 90;
		if (!this.strokes.length)
			for (let i = 0; i < n * this.shown; i++) {
				const [a, b] = [smidgeCurve(i / n), smidgeCurve((i + 1) / n)];
				pen.line(segment((a[0] - 120) * k, a[1], (b[0] - 120) * k, b[1]), 9 * (1 - i / n) + 0.8);
			}
		for (const s of this.strokes)
			for (let i = 1; i < s.length; i++)
				pen.line(segment(s[i - 1]!.x, s[i - 1]!.y, s[i]!.x, s[i]!.y), s[i]!.w * (1 - this.fade));
	}
	down(p: Pt) {
		if (this.fade > 0 || !this.strokes.length) this.clear();
		this.drawing = true;
		this.strokes.push([]);
		this.move(p);
	}
	move(p: Pt) {
		const s = this.strokes.at(-1);
		if (!s) return;
		const prev = s.at(-1);
		const d = prev ? hypot(p.x - prev.x, p.y - prev.y) : 0;
		if (prev && d < 1.2) return;
		if (this.used >= Ink.TANK) return;
		this.used += d;
		s.push({ ...p, w: 9 * Math.max(0, 1 - this.used / Ink.TANK) + 0.8 });
	}
	up(_: Pt, tap: boolean) {
		this.drawing = false;
		this.wait = this.used >= Ink.TANK ? 1.2 : 2.2;
		if (tap && !this.strokes.length) this.shown = 0;
	}
	wake() {
		this.shown = 0;
	}
}

/* ---------- Race car: hold to drive, steer with your finger ---------- */
export class Corridor implements Toy {
	half = 120;
	private static GAP = 0.85;
	private dist = 0;
	private speed = 0;
	private bend = 1;
	private nextBend = 1;
	private until = 0;
	private lateral = 0;
	private steer = 0;
	private finger: Pt | null = null;
	private coast = 0;
	private hit = 0;

	get busy() {
		return !!this.finger || this.coast > 0 || this.speed > 0 || this.hit > 0;
	}
	get mood() {
		return this.hit > 0.35 ? RED : null;
	}
	step(dt: number) {
		this.coast = Math.max(0, this.coast - dt);
		this.hit = Math.max(0, this.hit - dt);
		const going = !!this.finger || this.coast > 0;
		const { GAP } = Corridor;

		if (going) {
			this.speed += (4.6 - this.speed) * dt * 1.6;
			this.until -= dt;
			if (this.until < 0) {
				this.until = 0.8 + Math.random() * 1.1;
				this.nextBend = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 1.5);
			}
		} else {
			// Roll to a stop exactly on a frame, which is the still drawing again
			const left = GAP - (this.dist % GAP);
			this.speed = Math.max(0.25, this.speed - dt * 4);
			this.nextBend = 1;
			if (this.speed <= 0.25 && left < 0.02) {
				this.dist = this.speed = 0;
				this.lateral = this.steer = 0;
				this.bend = 1;
			}
		}
		const pull = this.bend * 26;
		const want = this.finger ? clamp(this.finger.x / 55, -1, 1) : clamp((pull - this.lateral * 3) / 75, -1, 1);
		this.steer += (want - this.steer) * Math.min(1, dt * 12);
		this.lateral += ((this.steer * 75 - pull) * this.speed * dt) / 3.4;
		if (abs(this.lateral) > 74) {
			this.lateral = 60 * sign(this.lateral);
			this.speed *= 0.35;
			this.hit = 0.6;
		}
		this.bend += (this.nextBend - this.bend) * Math.min(1, dt * 2.2);
		this.dist += this.speed * dt;
	}
	draw(pen: Pen) {
		const { GAP } = Corridor;
		const off = this.dist % GAP;
		const shake = this.hit > 0.3 ? (Math.random() - 0.5) * 7 : 0;
		const frames: [number, number, number, number][] = [];
		for (let i = 0; i < 11; i++) {
			const z = i * GAP - off;
			const s = 1 / (1 + z * 0.55);
			frames.push([this.bend * z * z * 0.85 - this.lateral * s + shake, 116 * s, 56 * s, i]);
		}
		pen.ctx.save();
		pen.ctx.beginPath();
		pen.ctx.rect(-pen.half, -4, pen.half * 2, 128);
		pen.ctx.clip();
		for (const [cx, w, h, i] of frames) {
			const p = new Path2D();
			p.rect(cx - w, 60 - h, w * 2, h * 2);
			pen.line(p, 1.4, i === 0 ? 1 - off / GAP : i === 10 ? off / GAP : 1 - i * 0.05);
		}
		for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
			const p = new Path2D();
			for (const [cx, w, h] of frames.slice(0, 10)) p.lineTo(cx + sx * w, 60 + sy * h);
			pen.line(p);
		}
		const show = Math.min(1, this.speed / 2);
		if (show > 0.05) {
			// The car, from behind
			const c = pen.ctx;
			c.translate(shake, 98);
			c.rotate(this.steer * 0.12);
			const body = new Path2D('M-20 6L-17-3L-9-5L-6-13H6L9-5L17-3L20 6Z');
			pen.fill(body, show, [16, 7, 4]);
			pen.line(body, 2.4, show);
			for (const x of [-21, 21]) {
				const w = new Path2D();
				w.rect(x - 4, -2, 8, 13);
				pen.fill(w, show);
			}
		}
		pen.ctx.restore();
	}
	down(p: Pt) {
		this.finger = p;
	}
	move(p: Pt) {
		this.finger = p;
	}
	up(_: Pt, tap: boolean) {
		this.finger = null;
		this.coast = tap ? 3 : 1;
	}
	wake() {
		this.coast = 3.5;
	}
}

/* ---------- Bartender: swipe the glass, slosh the drink ---------- */
export class Glass implements Toy {
	half = 120;
	private static PROFILE = [
		[50, 10], [49, 20], [44, 31], [33, 41], [17, 49], [4, 54], [3, 68], [3, 84], [4, 96], [16, 102], [34, 106],
	] as const;
	private x = 0;
	private v = 0;
	private tilt = 0; // slope of the liquid
	private tiltV = 0;
	private chop = 0; // the next wave up, for a livelier surface
	private chopV = 0;
	private level = 27;
	private grab: number | null = null;
	private finger = 0;
	private drops: { x: number; y: number; vx: number; vy: number }[] = [];

	get busy() {
		return (
			this.grab !== null || this.drops.length > 0 || this.level > 27.05 ||
			abs(this.x) + abs(this.v) / 20 + abs(this.tilt) * 60 + abs(this.tiltV) * 4 + abs(this.chop) * 4 > 0.6
		);
	}
	step(dt: number) {
		const goal = this.grab === null ? 0 : clamp(this.finger - this.grab, -this.half + 54, this.half - 54);
		const a = clamp(220 * (goal - this.x) - 26 * this.v, -9000, 9000);
		this.v += a * dt;
		this.x += this.v * dt;
		this.tiltV += (-120 * this.tilt - 2.2 * this.tiltV + a * 0.028) * dt;
		this.tilt = clamp(this.tilt + this.tiltV * dt, -0.75, 0.75);
		this.chopV += (-420 * this.chop - 4 * this.chopV + a * 0.18 * sin(this.tilt * 9 + 1)) * dt;
		this.chop = clamp(this.chop + this.chopV * dt, -5, 5);
		// Over the rim: some of it leaves
		const rim = this.level - abs(this.tilt) * 46;
		if (rim < 8 && this.level < 37 && Math.random() < dt * 90) {
			const s = -sign(this.tilt);
			this.drops.push({
				x: this.x + s * 48, y: 8,
				vx: s * (25 + Math.random() * 60) + this.v * 0.3, vy: -50 - Math.random() * 90,
			});
			this.level += 0.35;
		}
		for (const d of this.drops) {
			d.vy += 420 * dt;
			d.x += d.vx * dt;
			d.y += d.vy * dt;
		}
		this.drops = this.drops.filter((d) => d.y < 124);
		if (this.grab === null) this.level = Math.max(27, this.level - dt * 2.4);
	}
	draw(pen: Pen) {
		const { PROFILE } = Glass;
		const c = pen.ctx;
		for (const d of this.drops) pen.line(segment(d.x, d.y, d.x - d.vx * 0.02, d.y - d.vy * 0.02), 2.4, 1, MINT);
		c.save();
		c.translate(this.x, 0);
		c.translate(0, 106);
		c.rotate(clamp(-this.v / 2600, -0.16, 0.16));
		c.translate(0, -106);

		// The surface leans only as far as the rim allows; any more is what spills
		const lean = (this.level - 11) / 50;
		const tilt = lean * Math.tanh(this.tilt / lean);
		const surface = (x: number) => Math.max(10, this.level + x * tilt + this.chop * 0.6 * sin(x / 13));
		// Depth of the bowl's wall at a given radius
		const wall = (r: number) => {
			for (let i = 1; i < 6; i++) {
				const [[r0, y0], [r1, y1]] = [PROFILE[i - 1]!, PROFILE[i]!];
				if (r >= r1) return mix(y1, y0, clamp((r - r1) / (r0 - r1), 0, 1));
			}
			return 54;
		};
		// Where the surface meets the glass, looking out from the centre at angle a
		const reach = (a: number) => {
			let [lo, hi] = [0, 50];
			for (let i = 0; i < 12; i++) {
				const r = (lo + hi) / 2;
				if (wall(r) > surface(r * cos(a))) lo = r;
				else hi = r;
			}
			return lo;
		};
		const shore = (t: number) => {
			const a = t * TAU;
			const r = reach(a);
			return [r * cos(a), surface(r * cos(a)) + r * 0.17 * sin(a)] as const;
		};
		// Liquid: the near shore, then down one wall of the bowl and up the other
		const [xr, xl] = [reach(0), -reach(PI)];
		const body = curve(32, (t) => shore(t / 2));
		for (let i = 0; i <= 32; i++) {
			const x = mix(xl, xr, i / 32);
			body.lineTo(x, wall(abs(x)));
		}
		pen.fill(body, 0.4);
		pen.fill(curve(64, shore), 0.22);
		pen.line(curve(64, shore), 2.2);

		for (const [r, y] of PROFILE) pen.line(oval(0, y, r, r * 0.17), 1.3, 0.75);
		for (let i = 0; i < 12; i++) {
			const p = new Path2D();
			for (const [r, y] of PROFILE) p.lineTo(r * cos((i / 12) * TAU), y + r * 0.17 * sin((i / 12) * TAU));
			pen.line(p, 1.2, 0.5);
		}
		c.restore();
	}
	down(p: Pt) {
		this.grab = p.x - this.x;
		this.finger = p.x;
	}
	move(p: Pt) {
		this.finger = p.x;
	}
	up(p: Pt, tap: boolean) {
		this.grab = null;
		if (tap) this.v += (p.x > this.x ? -1 : 1) * 420;
	}
	wake() {
		this.v = 520;
	}
}

/* ---------- Soccer robot: throw the ball anywhere, it brings it home ---------- */
export class Striker implements Toy {
	half = 120;
	private static R = 19;
	private static FLOOR = 110;
	private static NET = { w: 50, h: 54 };
	private ball: { x: number; y: number; vx: number; vy: number; roll: number } | null = null;
	private car: { x: number; v: number } | null = null;
	private hand: Pt | null = null;
	private scored = 1; // seconds since the last goal, up to 1
	private stuck = 0;
	private home = true;

	private get goalX() {
		return -this.half + 4 + Striker.NET.w;
	}
	private get rest() {
		return { x: this.goalX - 23, y: Striker.FLOOR - Striker.R };
	}
	private get b() {
		return (this.ball ??= { ...this.rest, vx: 0, vy: 0, roll: 0.4 });
	}
	private get c() {
		return (this.car ??= { x: 44, v: 0 });
	}
	get busy() {
		return !this.home || !!this.hand || this.scored < 1;
	}
	step(dt: number) {
		const { R, FLOOR, NET } = Striker;
		const { b, c } = this;
		this.scored = Math.min(1, this.scored + dt);
		const roof = FLOOR - NET.h;
		const front = this.goalX;

		if (this.hand) {
			b.vx += (260 * (this.hand.x - b.x) - 26 * b.vx) * dt;
			b.vy += (260 * (this.hand.y - b.y) - 26 * b.vy) * dt;
		} else if (!this.home) {
			b.vy += 620 * dt;
			if (b.y >= FLOOR - R - 0.5) b.vx *= 1 - 0.7 * dt;
		}
		b.vx = clamp(b.vx, -900, 900);
		b.vy = clamp(b.vy, -700, 900);
		if (!this.home) {
			b.x += b.vx * dt;
			b.y += b.vy * dt;
		}
		b.roll += (b.vx / R) * dt;
		if (b.y > FLOOR - R) {
			b.y = FLOOR - R;
			b.vy = abs(b.vy) < 40 ? 0 : -abs(b.vy) * 0.68;
		}
		if (b.y < R - 40) {
			b.y = R - 40;
			b.vy = abs(b.vy) * 0.5;
		}
		const side = this.half - R - 2;
		if (abs(b.x) > side) {
			b.x = side * sign(b.x);
			b.vx = -sign(b.x) * abs(b.vx) * 0.75;
		}
		if (!this.home && !this.hand && b.x - 8 < front) {
			if (b.y - R > roof - 14 && b.vx <= 0) {
				// In
				this.home = true;
				this.scored = 0;
				b.vx = b.vy = 0;
			} else if (b.y + R > roof && b.y < roof + R) {
				// On the roof of the net: roll off the front
				b.y = Math.min(b.y, roof - R);
				b.vy = -abs(b.vy) * 0.5;
				b.vx = Math.max(b.vx, 0) + 70;
			} else if (b.vy === 0) b.vx += 200 * dt;
		}
		if (this.home) {
			b.x += (this.rest.x - b.x) * Math.min(1, dt * 9);
			b.y += (this.rest.y - b.y) * Math.min(1, dt * 14);
		}

		// The robot: get behind the ball, then drive it at the goal
		let goal = 44;
		let pace = 170;
		if (!this.home) {
			const behind = c.x > b.x + 22;
			goal = this.hand ? clamp(b.x + 46, front + 30, this.half - 24) : behind ? b.x - 60 : b.x + 52;
			goal = Math.min(goal, this.half - 20);
			pace = this.hand ? 200 : 290;
		}
		const want = clamp((goal - c.x) * 6, -pace, pace);
		c.v += (want - c.v) * Math.min(1, dt * 7);
		c.x = clamp(c.x + c.v * dt, front + 22, this.half - 20);

		if (!this.home && !this.hand) {
			const touch = c.v < -30 && c.x > b.x && c.x - b.x < R + 20 && b.y > FLOOR - R - 26;
			if (touch) {
				b.vx = Math.min(b.vx, c.v * 1.25 - 30);
				if (b.vy >= 0) b.vy = -50;
				c.v *= 0.6;
			}
			// Pinned against the far wall with no room to get behind it
			this.stuck = abs(b.vx) < 25 && b.vy === 0 ? this.stuck + dt : 0;
			if (this.stuck > 0.9) {
				b.vx = b.x > 0 ? -190 : 60;
				b.vy = -170;
				this.stuck = 0;
			}
		}
	}
	draw(pen: Pen) {
		const { R, FLOOR, NET } = Striker;
		const { b, c } = this;
		const h = pen.half;
		pen.line(segment(3 - h, FLOOR, h - 3, FLOOR));

		// Net
		const [l, r, t] = [-h + 4, this.goalX, FLOOR - NET.h];
		for (let i = 1; i < 6; i++) {
			const x = mix(l, r, i / 6);
			pen.line(segment(x, t, x, FLOOR), 1, 0.3);
			const y = mix(t, FLOOR, i / 6);
			pen.line(segment(l, y, r, y), 1, 0.3);
		}
		pen.line(new Path2D(`M${l} ${FLOOR}V${t}H${r}V${FLOOR}`), 3);

		// Ball: latitude and longitude, rolling
		pen.fill(oval(b.x, b.y, R, R), 0.9, [16, 7, 4]);
		pen.line(oval(b.x, b.y, R, R), 2);
		pen.ctx.save();
		pen.ctx.translate(b.x, b.y);
		pen.ctx.rotate(b.roll);
		for (let i = 0; i < 3; i++) pen.line(oval(0, 0, R * sin(((i + 0.5) / 3) * (PI / 2)), R), 1.1, 0.75);
		for (const lat of [-0.9, -0.45, 0, 0.45, 0.9])
			pen.line(segment(-R * cos(lat), R * sin(lat), R * cos(lat), R * sin(lat)), 1.1, 0.75);
		pen.ctx.restore();

		// Robot
		pen.ctx.save();
		pen.ctx.translate(c.x, FLOOR);
		pen.ctx.scale(1, 1);
		pen.ctx.rotate(clamp(c.v / 2600, -0.1, 0.1));
		const body = new Path2D('M-22-7L-20-15L-6-17L-1-26H13L19-15V-7Z');
		pen.fill(body, 1, [16, 7, 4]);
		pen.line(body, 2.4);
		pen.line(segment(7, -26, 11, -36), 1.4);
		for (const x of [-12, 11]) {
			pen.fill(oval(x, -6, 6, 6), 1, [16, 7, 4]);
			pen.line(oval(x, -6, 6, 6), 2);
			const a = c.x / 6;
			pen.line(segment(x - 5 * cos(a), -6 - 5 * sin(a), x + 5 * cos(a), -6 + 5 * sin(a)), 1.2);
		}
		pen.ctx.restore();

		if (this.scored < 1)
			for (const lag of [0, 0.18]) {
				const s = this.scored - lag;
				if (s > 0) pen.line(oval(this.rest.x, this.rest.y, R + s * 190, R + s * 190), 2, 1 - this.scored);
			}
	}
	private throwBall(vx: number, vy: number) {
		this.home = false;
		this.stuck = 0;
		Object.assign(this.b, { vx, vy });
	}
	down(p: Pt) {
		this.home = false;
		this.stuck = 0;
		this.hand = p;
	}
	move(p: Pt) {
		this.hand = p;
	}
	up(_: Pt, tap: boolean) {
		this.hand = null;
		if (tap) this.throwBall(330, -330);
	}
	wake() {
		this.throwBall(330, -330);
	}
}

/* ---------- Antenna: pull the coil out, let it spring back ---------- */
export class Helix implements Toy {
	half = 120;
	private static N = 26;
	private static LEN = 184;
	private x = Array.from({ length: Helix.N }, () => 0); // offsets from rest
	private y = Array.from({ length: Helix.N }, () => 0);
	private vx = Array.from({ length: Helix.N }, () => 0);
	private vy = Array.from({ length: Helix.N }, () => 0);
	private hand: Pt | null = null;
	private grabbed = { x: 0, y: 0 };
	private pulse = 2; // seconds since it last transmitted

	private get base() {
		return -Math.min(this.half, 130) + 20;
	}
	private get len() {
		return Math.min(Helix.LEN, this.half * 2 - 44);
	}
	get busy() {
		let e = 0;
		for (let i = 0; i < Helix.N; i++) e += abs(this.x[i]!) + abs(this.y[i]!) + (abs(this.vx[i]!) + abs(this.vy[i]!)) / 20;
		return !!this.hand || this.pulse < 1.6 || e > 2;
	}
	step(dt: number) {
		const { N } = Helix;
		this.pulse = Math.min(2, this.pulse + dt);
		const { x, y, vx, vy } = this;
		for (let i = 1; i < N; i++) {
			const nx = i < N - 1 ? x[i + 1]! : x[i]!;
			const ny = i < N - 1 ? y[i + 1]! : y[i]!;
			vx[i]! += (5200 * (x[i - 1]! + nx - 2 * x[i]!) - 1.9 * vx[i]!) * dt;
			vy[i]! += (3000 * (y[i - 1]! + ny - 2 * y[i]!) - 26 * y[i]! - 2.4 * vy[i]!) * dt;
		}
		if (this.hand) {
			const e = N - 1;
			const tx = clamp(this.hand.x - this.grabbed.x, 26 - this.len, this.half - 6 - this.base - this.len);
			const ty = clamp(this.hand.y - this.grabbed.y, -46, 46);
			vx[e] = (tx - x[e]!) * 26;
			vy[e] = (ty - y[e]!) * 26;
		}
		for (let i = 1; i < N; i++) {
			x[i]! += vx[i]! * dt;
			y[i]! += vy[i]! * dt;
		}
	}
	/** Point on the boom, t from 0 (base) to 1 (tip). */
	private at(t: number) {
		const f = clamp(t, 0, 1) * (Helix.N - 1);
		const i = Math.min(Helix.N - 2, Math.floor(f));
		return {
			x: this.base + t * this.len + mix(this.x[i]!, this.x[i + 1]!, f - i),
			y: 60 + mix(this.y[i]!, this.y[i + 1]!, f - i),
		};
	}
	draw(pen: Pen) {
		const tip = this.at(1);
		const boom = curve(40, (t) => {
			const p = this.at(t);
			return [p.x, p.y];
		});
		pen.line(boom, 1.4, 0.6);
		for (const s of [-40, 40])
			pen.line(
				curve(40, (t) => {
					const p = this.at(t);
					return [p.x, p.y + s];
				}),
				1.2,
				0.35,
			);
		pen.line(
			curve(340, (t) => {
				const p = this.at(t);
				return [p.x + 7 * cos(t * 18 * PI), p.y + 40 * sin(t * 18 * PI)];
			}),
			2.2,
		);
		pen.line(oval(this.base - 6, 60, 12, 54), 2.2);
		pen.line(oval(this.base - 6, 60, 7, 32), 1.4, 0.6);
		for (const lag of [0, 0.25, 0.5]) {
			const s = this.pulse - lag;
			if (s <= 0 || s > 1) continue;
			const p = new Path2D();
			p.ellipse(tip.x - 40, tip.y, 46 + s * 130, 46 + s * 130, 0, -0.75, 0.75);
			pen.line(p, 2, 1 - s);
		}
	}
	down(p: Pt) {
		const tip = this.at(1);
		this.hand = p;
		// Hold it by wherever you touched, as if that were the tip
		this.grabbed = { x: p.x - (tip.x - this.base - this.len), y: p.y - (tip.y - 60) };
	}
	move(p: Pt) {
		this.hand = p;
	}
	up(_: Pt, tap: boolean) {
		this.hand = null;
		this.pulse = 0;
		if (tap) this.stow();
	}
	private stow() {
		// Folded flat against the plate, then released
		for (let i = 0; i < Helix.N; i++) {
			this.x[i] = (-(this.len - 30) * i) / (Helix.N - 1);
			this.vx[i] = 0;
		}
	}
	wake() {
		this.stow();
		this.pulse = 0;
	}
}

/* ---------- Kinetic sculpture: turn the crank, it draws a new figure ---------- */
export class Linkage implements Toy {
	half = 120;
	// Turns ratio and arm lengths for each figure
	private static FIGURES = [
		[-4, 0.6, 0.4], [6, 0.72, 0.28], [-2, 0.6, 0.4], [-7, 0.72, 0.28], [3, 0.62, 0.38], [-3, 0.64, 0.36], [-5.5, 0.68, 0.32],
	] as const;
	private which = 0;
	private angle = TAU;
	private from = 0;
	private spin = 0;
	private last: Pt | null = null;
	private arms = 0; // how visible the mechanism is

	get busy() {
		return !!this.last || abs(this.spin) > 0 || this.arms > 0;
	}
	private get span() {
		return Number.isInteger(Linkage.FIGURES[this.which]![0]) ? TAU : TAU * 2;
	}
	private get drawn() {
		return abs(this.angle - this.from);
	}
	step(dt: number) {
		if (!this.last) {
			// Coast until the figure closes, then wind down
			this.spin *= 1 - (this.drawn < this.span ? 0.15 : 2.6) * dt;
			if (this.drawn < this.span && abs(this.spin) < 2.4) this.spin = 2.4 * (sign(this.spin) || 1);
			if (abs(this.spin) < 0.12) this.spin = 0;
		}
		this.angle += this.spin * dt;
		const show = this.last || this.spin ? 1 : 0;
		this.arms = clamp(this.arms + (show ? 4 : -1.6) * dt, 0, 1);
	}
	private point(a: number, s = 1, slip = 0) {
		const [n, r1, r2] = Linkage.FIGURES[this.which]!;
		const w = Math.min(108, this.half - 8);
		const elbow = [w * r1 * s * cos(a), 60 + 55 * r1 * s * sin(a)] as const;
		const b = n * a + slip;
		return { elbow, pen: [elbow[0] + w * r2 * s * cos(b), elbow[1] + 55 * r2 * s * sin(b)] as const };
	}
	draw(pen: Pen) {
		const length = Math.min(this.drawn, this.span);
		const dir = sign(this.angle - this.from) || 1;
		const n = Math.max(2, Math.ceil(length * 42));
		for (let k = 0; k < 5; k++)
			pen.line(
				curve(n, (t) => this.point(this.angle - dir * length * t, 1 - k * 0.11, k * 0.16).pen),
				k ? 1.2 : 2,
				1 - k * 0.17,
			);
		if (this.arms > 0) {
			const { elbow, pen: end } = this.point(this.angle);
			pen.line(segment(0, 60, ...elbow), 4, this.arms);
			pen.line(segment(...elbow, ...end), 4, this.arms);
			for (const [x, y] of [[0, 60], elbow, end] as const) pen.line(oval(x, y, 3.5, 3.5), 2.5, this.arms);
		}
	}
	private next(dir: number) {
		this.which = (this.which + 1) % Linkage.FIGURES.length;
		this.angle = this.angle % TAU;
		this.from = this.angle;
		this.spin = dir * 4;
	}
	down(p: Pt) {
		if (this.drawn >= this.span) this.next(1);
		this.last = p;
	}
	move(p: Pt) {
		if (!this.last) return;
		// Signed turn about the centre, softened so crossing the middle isn't a jolt
		const [ax, ay, bx, by] = [this.last.x, (this.last.y - 60) * 1.8, p.x, (p.y - 60) * 1.8];
		const turn = (ax * by - ay * bx) / (Math.max(30, hypot(ax, ay)) * Math.max(30, hypot(bx, by)));
		this.spin = clamp(mix(this.spin, turn * 60, 0.25), -11, 11);
		this.last = p;
	}
	up(_: Pt, tap: boolean) {
		this.last = null;
		if (tap) this.next(1);
	}
	wake() {
		this.next(1);
	}
}

export const toys: Record<string, new () => Toy> = {
	'Name It': Mystery,
	Price: PriceTag,
	Pounce: Pouncer,
	Squint: Eye,
	Smidge: Ink,
	'autonomous-race-car': Corridor,
	'robot-bartender': Glass,
	'self-balance-robot': Balance,
	'rocket-league-robot': Striker,
	'helical-antenna': Helix,
	'kinetic-sculpture': Linkage,
};
