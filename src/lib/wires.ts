/* Wireframe drawings for the project cards. Each is plotted from the maths of its
   subject (a helix, a pendulum, a surface of revolution…) into a 240 × 120 box. */

export interface Stroke {
	d: string;
	w?: number; // stroke width
	o?: number; // opacity
	f?: boolean; // filled in
}

type Pt = [number, number];
const { PI, sin, cos } = Math;

const line = (pts: Pt[]) => 'M' + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L');
const plot = (n: number, f: (t: number) => Pt) =>
	line(Array.from({ length: n + 1 }, (_, i) => f(i / n)));
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
	plot(48, (t) => [cx + rx * cos(t * 2 * PI), cy + ry * sin(t * 2 * PI)]);

/** Concentric rings resolving from soft and wide to one sharp point. */
const squint = (): Stroke[] => [
	...range(7).map((i) => ({
		d: ellipse(120, 60, 112 - i * 15, 54 - i * 6.2),
		w: 9 - i * 1.25,
		o: 0.14 + i * 0.13,
	})),
	{ d: ellipse(120, 60, 7, 7), w: 6 },
];

/** One looping pen stroke that thins as the ink runs out. */
export const smidgeCurve = (t: number): Pt => [
	14 + 212 * t + 20 * sin(t * 8 * PI),
	60 - 40 * cos(t * 8 * PI) * (1 - 0.55 * t),
];
const smidge = (): Stroke[] => {
	const n = 36;
	return range(n).map((i) => ({
		d: plot(6, (t) => smidgeCurve((i + t) / n)),
		w: 9 * (1 - i / n) + 0.8,
	}));
};

/** A black cat sitting next to somebody's vase. Its parts stand on 0, 0. */
export const cat = {
	body: 'M-16 0C-28 -3 -25 -22 -14 -33C-8 -39 -5 -42 -4 -50L13 -50C13 -36 13 -20 14 -3L19 -3L19 0Z',
	head: 'M-6 -55C-6 -63 0 -66 5 -66C11 -66 17 -63 17 -55C17 -48 11 -45 5 -45C0 -45 -6 -48 -6 -55Z',
	ears: 'M-6 -56L-7 -78L4 -65ZM7 -65L18 -78L17 -56Z',
	tail: 'M-17 -3C-34 0 -42 -10 -35 -22',
};
export const vase =
	'M-6 0L6 0C8 -6 14 -12 13 -20C12 -27 5 -28 5 -33L8 -37L-8 -37L-5 -33C-5 -28 -12 -27 -13 -20C-14 -12 -8 -6 -6 0Z';
export const FLOOR = 114;
export const SHELF = { x: 64, y: 72, half: 30 };
export const HOME = -58;
/** Moves a drawing made of M, C and L to another place. */
const shift = (d: string, dx: number, dy: number) =>
	d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${+x + dx} ${+y + dy}`);
const pounce = (): Stroke[] => [
	{ d: line([[8, FLOOR], [232, FLOOR]]) },
	{ d: line([[120 + SHELF.x - SHELF.half, SHELF.y], [120 + SHELF.x + SHELF.half, SHELF.y]]), w: 4 },
	{ d: shift(vase, 120 + SHELF.x, SHELF.y - 2), w: 2 },
	{ d: shift(cat.tail, 120 + HOME, FLOOR), w: 5 },
	...[cat.body, cat.head, cat.ears].map((d) => ({ d: shift(d, 120 + HOME, FLOOR), f: true })),
];

/** Shop-sign numerals: seven strokes, lit as needed. Centred on x, standing on y. */
const LIT: Record<string, string> = {
	0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'gfabcd', $: 'afgcd', '?': 'abg',
};
export const numerals = (text: string, x: number, y: number, h: number): string => {
	const w = h * 0.5;
	const step = (c: string) => (c === ',' || c === '.' ? h * 0.3 : h * 0.76);
	let left = x - [...text].reduce((sum, c) => sum + step(c), -h * 0.26) / 2;
	let d = '';
	const add = (x1: number, y1: number, x2: number, y2: number) => {
		d += `M${(left + x1 * w).toFixed(1)} ${(y - y1 * h).toFixed(1)}L${(left + x2 * w).toFixed(1)} ${(y - y2 * h).toFixed(1)}`;
	};
	for (const c of text) {
		if (c === '.') add(0.1, 0, 0.1, 0.02);
		else if (c === ',') add(0.15, 0.04, 0, -0.14);
		for (const s of LIT[c] ?? '') {
			if (s === 'a') add(0, 1, 1, 1);
			if (s === 'b') add(1, 1, 1, 0.5);
			if (s === 'c') add(1, 0.5, 1, 0);
			if (s === 'd') add(0, 0, 1, 0);
			if (s === 'e') add(0, 0.5, 0, 0);
			if (s === 'f') add(0, 1, 0, 0.5);
			if (s === 'g') add(0, 0.5, 1, 0.5);
		}
		if (c === '$') add(0.5, 1.16, 0.5, -0.16);
		if (c === '?') {
			add(0.5, 0.5, 0.5, 0.28);
			add(0.5, 0, 0.5, 0.02);
		}
		left += step(c);
	}
	return d;
};
/** A price tag hanging by its corner. Drawn around its hole at 0, 0. */
export const TAG = { x: -96, y: 60 };
export const tag = 'M-14 0L6 -40L204 -40L204 40L6 40Z';
const price = (): Stroke[] => [
	{ d: shift(tag, 120 + TAG.x, TAG.y), w: 3 },
	{ d: ellipse(120 + TAG.x + 6, TAG.y, 5, 5), w: 2 },
	{ d: numerals('$???', 120 + 14, TAG.y + 19, 38), w: 5 },
];

/** Things to name, each in exactly seven strokes, vaguest first. Drawn around 0, 0. */
export const NAMES: { strokes: string[]; eyes: [number, number][] }[] = [
	{
		// An umbrella
		strokes: [
			'M0 -8L0 30', 'M0 30C0 44 -17 44 -17 31', 'M0 -42L0 -48',
			'M-50 -8C-42 -16 -25 -16 -17 -8', 'M17 -8C25 -16 42 -16 50 -8', 'M-17 -8C-9 -16 9 -16 17 -8',
			'M-50 -8C-46 -31 -24 -42 0 -42C24 -42 46 -31 50 -8',
		],
		eyes: [[-9, -26], [9, -26]],
	},
	{
		// A toaster
		strokes: [
			'M-34 40L-34 45M34 40L34 45', 'M46 2L55 2L55 12L46 12', 'M-20 -18L20 -18', 'M-46 24L46 24',
			'M-46 -4C-46 -14 -41 -18 -32 -18L32 -18C41 -18 46 -14 46 -4', 'M-46 -4L-46 40L46 40L46 -4',
			'M-19 -18L-19 -33C-28 -37 -24 -48 -14 -48L14 -48C24 -48 28 -37 19 -33L19 -18',
		],
		eyes: [[-13, 5], [13, 5]],
	},
	{
		// A ghost
		strokes: [
			'M-32 38C-27 48 -16 48 -11 38', 'M-11 38C-6 48 6 48 11 38', 'M11 38C16 48 27 48 32 38',
			'M-32 38L-32 -12', 'M32 38L32 -12', 'M-4 2C-4 9 4 9 4 2C4 -3 -4 -3 -4 2', 'M-32 -12C-32 -56 32 -56 32 -12',
		],
		eyes: [[-12, -14], [12, -14]],
	},
];
/** One slot for each clue. */
export const SLOT = { y: 112, gap: 15, w: 9 };
const nameIt = (): Stroke[] => [
	...NAMES[0]!.strokes.map((d, i) => ({ d: shift(d, 120, 52), w: 4, o: i < 3 ? 1 : 0.16 })),
	...range(7).map((i) => ({
		d: line([[120 + (i - 3) * SLOT.gap - SLOT.w / 2, SLOT.y], [120 + (i - 3) * SLOT.gap + SLOT.w / 2, SLOT.y]]),
		w: 4,
		o: i < 3 ? 1 : 0.25,
	})),
];

/** Looking down a bending corridor. */
const corridor = (): Stroke[] => {
	const frame = (z: number): Pt[] => {
		const s = 1 / (1 + z * 0.55);
		const cx = 120 + z * z * 0.85;
		return [
			[cx - 116 * s, 60 - 56 * s],
			[cx + 116 * s, 60 - 56 * s],
			[cx + 116 * s, 60 + 56 * s],
			[cx - 116 * s, 60 + 56 * s],
		];
	};
	const zs = range(10).map((i) => i * 0.85);
	return [
		...zs.map((z, i) => ({ d: line(frame(z)) + 'Z', o: 1 - i * 0.05 })),
		...range(4).map((c) => ({ d: line(zs.map((z) => frame(z)[c]!)) })),
	];
};

/** A coupe glass as a surface of revolution. */
const glass = (): Stroke[] => {
	const profile: Pt[] = [
		[50, 10], [49, 20], [44, 31], [33, 41], [17, 49], [4, 54], [3, 68], [3, 84], [4, 96], [16, 102], [34, 106],
	];
	return [
		...profile.map(([r, y]) => ({ d: ellipse(120, y, r, r * 0.17), o: 0.85 })),
		...range(12).map((i) => ({
			d: line(
				profile.map(([r, y]) => [
					120 + r * cos((i / 12) * 2 * PI),
					y + r * 0.17 * sin((i / 12) * 2 * PI),
				]),
			),
			o: 0.6,
		})),
	];
};

/** Inverted pendulum settling upright. */
const pendulum = (): Stroke[] => {
	const rod = (a: number, x: number): string =>
		line([[x, 92], [x + 78 * sin(a), 92 - 78 * cos(a)]]);
	return [
		{ d: 'M10 110H230' },
		...range(7).map((i) => ({ d: rod(0.95 - i * 0.145, 120 - (6 - i) * 11), o: 0.16 + i * 0.07 })),
		...range(3).map((i) => ({ d: rod(-0.3 + i * 0.1, 120 + (2 - i) * 9), o: 0.25 + i * 0.1 })),
		{ d: rod(0, 120), w: 5 },
		{ d: ellipse(120, 92, 18, 18), w: 2.5 },
		{ d: ellipse(120, 92, 4, 4), w: 2.5 },
		{ d: 'M108 14h24' , w: 5 },
	];
};

/** Ball on its way in: a wire sphere and the bounce behind it. */
const ball = (): Stroke[] => {
	const [cx, cy, r] = [172, 56, 44];
	return [
		{ d: 'M10 110H230' },
		{ d: ellipse(cx, cy, r, r), w: 2 },
		...range(5).map((i) => {
			const a = ((i + 1) / 6 - 0.5) * PI;
			return { d: ellipse(cx, cy + r * sin(a), r * cos(a), r * cos(a) * 0.22), o: 0.75 };
		}),
		...range(4).map((i) => ({ d: ellipse(cx, cy, r * sin(((i + 0.5) / 4) * (PI / 2)), r), o: 0.75 })),
		...range(2).map((i) => ({
			d: plot(24, (t) => [12 + i * 58 + t * 58, 108 - (40 + i * 22) * 4 * t * (1 - t)]),
			o: 0.8,
		})),
	];
};

/** The deployed antenna: a helix around its boom, on a ground plate. */
const helix = (): Stroke[] => [
	{
		d: plot(320, (t) => [34 + 188 * t + 7 * cos(t * 18 * PI), 60 + 40 * sin(t * 18 * PI)]),
		w: 2.2,
	},
	{ d: 'M30 60H232', o: 0.6 },
	{ d: ellipse(26, 60, 12, 54), w: 2.2 },
	{ d: ellipse(26, 60, 7, 32), o: 0.6 },
	...[-40, 40].map((y) => ({ d: `M34 ${60 + y}H222`, o: 0.4 })),
];

/** The path traced by one linkage riding on another. */
const linkage = (): Stroke[] =>
	range(5).map((k) => ({
		d: plot(260, (t) => {
			const a = t * 2 * PI;
			const s = 1 - k * 0.13;
			return [
				120 + s * (68 * cos(a) + 44 * cos(4 * a + k * 0.2)),
				60 + s * (34 * sin(a) - 22 * sin(4 * a + k * 0.2)),
			];
		}),
		o: 1 - k * 0.15,
	}));

export const wires: Record<string, () => Stroke[]> = {
	'Name It': nameIt,
	Price: price,
	Pounce: pounce,
	Squint: squint,
	Smidge: smidge,
	'autonomous-race-car': corridor,
	'robot-bartender': glass,
	'self-balance-robot': pendulum,
	'rocket-league-robot': ball,
	'helical-antenna': helix,
	'kinetic-sculpture': linkage,
};
