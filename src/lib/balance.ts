/* An inverted pendulum on a driven wheel, kept upright by cascaded control loops:
   position error sets a lean, and a PID on the lean drives the wheel.
   Units are drawing units (the card art is 120 tall) and seconds. */

export const ROD = 78;
export const WHEEL = 18;
export const AXLE_Y = 92;

const G = 2600;
const MAX_ACCEL = 7800; // the motor's limit is what makes it possible to knock over
const GIVE_UP = 1.15; // rad: past this the motor cuts out, as on the real thing
const FLOOR = Math.acos(-(WHEEL - 3) / ROD); // rad: lean at which the head meets the floor
const KI = 4000;

// Gains that put all four closed-loop poles at -P
const P = 7;
const KP = G + 6 * P ** 2 * ROD + (ROD ** 2 * P ** 4) / G;
const KD = 4 * P * ROD + (4 * P ** 3 * ROD ** 2) / G;
const LEAN_X = (ROD * P ** 4) / G / KP;
const LEAN_V = (4 * P ** 3 * ROD) / G / KP;

const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

export class Balancer {
	x = 0;
	v = 0;
	lean = 0; // rad, positive to the right
	spin = 0; // rad/s
	mode: 'balance' | 'down' | 'rise' = 'balance';
	hand: { x: number; y: number } | null = null; // where a finger is pulling the head
	halfWidth = 120;
	private sum = 0;
	private lying = 0;

	get head() {
		return { x: this.x + ROD * Math.sin(this.lean), y: AXLE_Y - ROD * Math.cos(this.lean) };
	}
	get settled() {
		return (
			this.mode === 'balance' && !this.hand &&
			Math.abs(this.lean) < 0.012 && Math.abs(this.spin) < 0.05 &&
			Math.abs(this.x) < 1.5 && Math.abs(this.v) < 2
		);
	}

	poke(dir: number) {
		this.spin = clamp(this.spin + dir * 2.6, 14);
	}

	step(dt: number) {
		const sin = Math.sin(this.lean);
		const cos = Math.cos(this.lean);
		let drive = -this.v * 5; // motor off: rolling friction
		let twist = 0;

		if (this.mode === 'balance') {
			const target = -(LEAN_X * this.x + LEAN_V * this.v);
			const error = this.lean - target;
			const wanted = KP * error + KD * this.spin + KI * this.sum;
			drive = clamp(wanted, MAX_ACCEL);
			// Only integrate near upright with motor to spare, or the sum winds up mid-save
			if (drive === wanted && Math.abs(this.lean) < 0.12) this.sum += error * dt;
			else this.sum *= 1 - 4 * dt;
			if (Math.abs(this.lean) > GIVE_UP) this.mode = 'down';
		} else if (this.mode === 'down') {
			this.lying = !this.hand && Math.abs(this.spin) < 0.4 ? this.lying + dt : 0;
			if (this.lying > 0.7) this.mode = 'rise';
			if (this.hand && Math.abs(this.lean) < 0.5) this.mode = 'balance';
		} else {
			// Getting up is stagecraft: a torque at the axle no real motor here would have
			twist = -34 * this.lean - 11 * this.spin - (G * sin) / ROD;
			if (Math.abs(this.lean) < 0.25) this.mode = 'balance';
		}
		if (this.mode !== 'balance') this.sum = 0;
		if (this.mode !== 'down') this.lying = 0;

		let push = 0;
		if (this.hand) {
			const h = this.head;
			const fx = 400 * (this.hand.x - h.x) - 20 * (this.v + ROD * cos * this.spin);
			const fy = 400 * (this.hand.y - h.y) - 20 * ROD * sin * this.spin;
			twist += clamp((fx * cos + fy * sin) / ROD, 320);
			push = clamp(fx * 0.3, 5000);
		}

		const accel = drive + push;
		this.spin += ((G * sin - accel * cos) / ROD + twist - 0.25 * this.spin) * dt;
		this.spin = clamp(this.spin, 14);
		this.v += accel * dt;
		this.lean += this.spin * dt;
		this.x += this.v * dt;

		// Ends of the track
		const end = this.halfWidth - WHEEL - 4;
		if (Math.abs(this.x) > end) {
			this.x = clamp(this.x, end);
			this.v *= -0.2;
		}
		// Head against the floor, then the side walls
		if (Math.abs(this.lean) > FLOOR) {
			this.lean = clamp(this.lean, FLOOR);
			this.spin *= -0.32;
		}
		const side = Math.sign(this.lean);
		const room = this.halfWidth - 5 - side * this.x;
		if (ROD * Math.sin(Math.abs(this.lean)) > room) {
			if (Math.abs(this.lean) < Math.PI / 2) {
				this.lean = side * Math.asin(room / ROD);
				if (this.spin * side > 0) this.spin *= -0.32;
			} else {
				this.x = side * (this.halfWidth - 5 - ROD * Math.sin(Math.abs(this.lean)));
				this.v = 0;
			}
		}
	}
}
