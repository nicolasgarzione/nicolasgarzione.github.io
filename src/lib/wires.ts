/* Wireframe drawings for the project cards. Each is plotted from the maths of its
   subject (a helix, a pendulum, a surface of revolution…) into a 240 × 120 box. */

export interface Stroke {
	d: string;
	w?: number; // stroke width
	o?: number; // opacity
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
	Squint: squint,
	Smidge: smidge,
	'autonomous-race-car': corridor,
	'robot-bartender': glass,
	'self-balance-robot': pendulum,
	'rocket-league-robot': ball,
	'helical-antenna': helix,
	'kinetic-sculpture': linkage,
};
