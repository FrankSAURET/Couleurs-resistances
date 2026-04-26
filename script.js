// ============================================================
// Lecteur de résistances — bagues ↔ valeur, sync bidirectionnelle
// ============================================================

// Codes couleur (digit, multiplicateur, tolérance %)
const COLORS = [
	{ key: 'transparent', hex: 'transparent', name: 'Aucune', digit: null, mult: null, tol: null },
	{ key: 'black',  hex: '#1a1a1a', name: 'Noir',   digit: 0,    mult: 1,           tol: null },
	{ key: 'brown',  hex: '#7a4a1d', name: 'Marron', digit: 1,    mult: 10,          tol: 1    },
	{ key: 'red',    hex: '#fa0008', name: 'Rouge',  digit: 2,    mult: 100,         tol: 2    },
	{ key: 'orange', hex: '#ff7700', name: 'Orange', digit: 3,    mult: 1000,        tol: null },
	{ key: 'yellow', hex: '#fbff00', name: 'Jaune',  digit: 4,    mult: 10000,       tol: null },
	{ key: 'green',  hex: '#007e36', name: 'Vert',   digit: 5,    mult: 100000,      tol: 0.5  },
	{ key: 'blue',   hex: '#0066ff', name: 'Bleu',   digit: 6,    mult: 1000000,     tol: 0.25 },
	{ key: 'violet', hex: '#6d00a8', name: 'Violet', digit: 7,    mult: 10000000,    tol: 0.1  },
	{ key: 'grey',   hex: '#7d8086', name: 'Gris',   digit: 8,    mult: 100000000,   tol: 0.05 },
	{ key: 'white',  hex: '#ffffff', name: 'Blanc',  digit: 9,    mult: 1000000000,  tol: null },
	{ key: 'gold',   hex: '#c9a227', name: 'Or',     digit: null, mult: 0.1,         tol: 5    },
	{ key: 'silver', hex: '#bcbec3', name: 'Argent', digit: null, mult: 0.01,        tol: 10   },
];

const ROLE_LABELS = {
	digit: 'Chiffre',
	multiplier: 'Multiplicateur',
	tolerance: 'Tolérance',
};

// Tolérances usuelles selon le nombre de bagues
const TOLERANCE_BY_COUNT = {
	4: ['gold', 'silver', 'brown', 'red'],
	5: ['brown', 'red', 'green', 'blue', 'violet', 'grey'],
};

const state = {
	count: 4,
	bands: ['yellow', 'violet', 'red', 'gold'], // 4,7 kΩ ±5 %
};

// ------------------------------------------------------------
// Helpers
// ------------------------------------------------------------

const getColor = key => COLORS.find(c => c.key === key);

function getBandRoles(count) {
	if (count === 4) return ['digit', 'digit', 'multiplier', 'tolerance'];
	return ['digit', 'digit', 'digit', 'multiplier', 'tolerance'];
}

// Positions x dans le viewBox 0-600 ; corps utile : x=182 → x=418
function getBandPositions(count) {
	if (count === 4) return [200, 235, 270, 400];
	return [195, 225, 255, 285, 400];
}

function getValidColorsForRole(role, count) {
	if (role === 'digit')      return COLORS.filter(c => c.digit !== null);
	if (role === 'multiplier') return COLORS.filter(c => c.mult !== null);
	if (role === 'tolerance') {
		const allowed = TOLERANCE_BY_COUNT[count] ?? [];
		return COLORS.filter(c => allowed.includes(c.key));
	}
	return [];
}

// ------------------------------------------------------------
// Bagues → valeur
// ------------------------------------------------------------

function bandsToOhms() {
	const roles = getBandRoles(state.count);
	let digits = '';
	let mult = 1;
	for (let i = 0; i < state.bands.length; i++) {
		const c = getColor(state.bands[i]);
		if (roles[i] === 'digit') digits += c.digit;
		else if (roles[i] === 'multiplier') mult = c.mult;
	}
	const mant = parseInt(digits, 10);
	if (Number.isNaN(mant)) return null;
	return mant * mult;
}

function getToleranceValue() {
	// Pour 4 bagues, la tolérance est sur la bague 5 (state.bands[3])
	if (state.count === 4) {
		return getColor(state.bands[3]).tol;
	}
	const roles = getBandRoles(state.count);
	const idx = roles.indexOf('tolerance');
	return idx >= 0 ? getColor(state.bands[idx]).tol : null;
}

// ------------------------------------------------------------
// Valeur → bagues (snap sur la combinaison la plus précise)
// ------------------------------------------------------------

function ohmsToDigitsAndMult(ohms, count) {
	if (!Number.isFinite(ohms) || ohms <= 0) return null;
	const numDigits = count === 4 ? 2 : 3;
	const minMant = Math.pow(10, numDigits - 1);
	const maxMant = Math.pow(10, numDigits) - 1;
	const multipliers = COLORS.filter(c => c.mult !== null);

	let best = null, bestErr = Infinity;
	for (const mc of multipliers) {
		const mant = ohms / mc.mult;
		const rounded = Math.round(mant);
		if (rounded < minMant || rounded > maxMant) continue;
		const err = Math.abs(mant - rounded) / mant;
		if (err < bestErr - 1e-9) {
			bestErr = err;
			best = { multiplier: mc.key, mantissa: rounded };
		}
	}
	if (!best) {
		// hors plage : on serre vers la valeur extrême la plus proche
		const sorted = [...multipliers].sort((a, b) => a.mult - b.mult);
		if (ohms / sorted[0].mult > maxMant) {
			best = { multiplier: sorted[sorted.length - 1].key, mantissa: maxMant };
		} else {
			best = { multiplier: sorted[0].key, mantissa: minMant };
		}
	}

	const digits = String(best.mantissa)
		.padStart(numDigits, '0')
		.split('')
		.map(d => COLORS.find(c => c.digit === parseInt(d, 10)).key);
	return { digits, multiplier: best.multiplier };
}

// ------------------------------------------------------------
// Chargement du SVG externe
// ------------------------------------------------------------

async function loadSvg() {
	const stage = document.getElementById('resistor-stage');
	try {
		const res = await fetch('resistor.svg');
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		const text = await res.text();
		stage.innerHTML = text;
	} catch (e) {
		stage.innerHTML = `
			<p class="resistor-error">
				Impossible de charger <code>resistor.svg</code>.<br>
				Ouvre la page via un serveur local (ex. extension Live Server de VS Code) plutôt qu'en double-clic.
			</p>`;
		throw e;
	}
}

// ------------------------------------------------------------
// Rendu SVG des bagues
// ------------------------------------------------------------

// Mapping bague{N} du SVG → index dans state.bands (ou gap transparent)
// Le SVG a toujours 5 paths bague1..bague5 ; bague5 est toujours la tolérance
function getSvgBandMapping(count) {
	if (count === 4) {
		// 4 bagues : bague4 = espace, bague5 = tolérance
		return [
			{ stateIndex: 0 },         // bague1 = chiffre 1
			{ stateIndex: 1 },         // bague2 = chiffre 2
			{ stateIndex: 2 },         // bague3 = multiplicateur
			{ transparent: true },     // bague4 = gap visuel
			{ stateIndex: 3 },         // bague5 = tolérance
		];
	}
	return [
		{ stateIndex: 0 },             // bague1 = chiffre 1
		{ stateIndex: 1 },             // bague2 = chiffre 2
		{ stateIndex: 2 },             // bague3 = chiffre 3
		{ stateIndex: 3 },             // bague4 = multiplicateur
		{ stateIndex: 4 },             // bague5 = tolérance
	];
}

function renderSvgBands() {
	const svg = document.getElementById('resistor-stage')?.querySelector('svg');
	if (!svg) return;
	const mapping = getSvgBandMapping(state.count);

	for (let i = 0; i < 5; i++) {
		const path = svg.querySelector(`#bague${i + 1}`);
		if (!path) continue;
		const m = mapping[i];

		// On retire le style Inkscape (fill via dégradé) pour appliquer une couleur unie
		path.removeAttribute('style');

		if (m.transparent) {
			path.setAttribute('fill', 'transparent');
			path.setAttribute('pointer-events', 'none');
			path.style.cursor = 'default';
			path.onclick = null;
		} else {
			const c = getColor(state.bands[m.stateIndex]);
			path.setAttribute('fill', c.hex);
			path.setAttribute('pointer-events', 'auto');
			path.style.cursor = 'pointer';
			path.onclick = () => openPicker(m.stateIndex, path);
		}
	}
}

// ------------------------------------------------------------
// Rendu des contrôles (swatches sous le SVG)
// ------------------------------------------------------------

function bandValueText(c, role) {
	if (role === 'digit')      return String(c.digit);
	if (role === 'multiplier') return `× ${formatMultiplier(c.mult)}`;
	if (role === 'tolerance')  return `± ${c.tol}%`;
	return '';
}

function renderControls() {
	const roles = getBandRoles(state.count);
	const container = document.getElementById('bands-controls');
	container.innerHTML = '';

	for (let i = 0; i < state.bands.length; i++) {
		const c = getColor(state.bands[i]);
		const wrap = document.createElement('div');
		wrap.className = 'band-control';

		const role = document.createElement('div');
		role.className = 'band-role';
		role.textContent = ROLE_LABELS[roles[i]];

		const value = document.createElement('div');
		value.className = 'band-value';
		value.textContent = bandValueText(c, roles[i]);

		const swatch = document.createElement('button');
		swatch.type = 'button';
		swatch.className = 'band-swatch';
		swatch.style.background = c.hex;
		swatch.setAttribute('aria-label', `Bague ${i + 1} — ${c.name}`);
		swatch.addEventListener('click', e => openPicker(i, e.currentTarget));

		const name = document.createElement('div');
		name.className = 'band-name';
		name.textContent = c.name;

		wrap.appendChild(role);
		wrap.appendChild(value);
		wrap.appendChild(swatch);
		wrap.appendChild(name);
		container.appendChild(wrap);
	}
}

// ------------------------------------------------------------
// Color picker (popover)
// ------------------------------------------------------------

function colorMeta(c, role) {
	if (role === 'digit')      return `Chiffre : ${c.digit}`;
	if (role === 'multiplier') return `× ${formatMultiplier(c.mult)}`;
	if (role === 'tolerance')  return `± ${c.tol} %`;
	return '';
}

function formatMultiplier(m) {
	if (m >= 1) return m.toLocaleString('fr-FR');
	return m.toString();
}

function openPicker(index, anchorEl) {
	const role = getBandRoles(state.count)[index];
	const list = document.getElementById('color-picker-list');
	list.innerHTML = '';

	document.getElementById('color-picker-title').textContent =
		`Bague ${index + 1} — ${ROLE_LABELS[role]}`;

	getValidColorsForRole(role, state.count).forEach(c => {
		const li = document.createElement('li');
		li.className = 'color-picker-item';
		if (c.key === state.bands[index]) li.classList.add('selected');
		li.innerHTML = `
			<span class="color-picker-swatch" style="background:${c.hex}"></span>
			<span class="color-picker-text">
				<span class="color-picker-name">${c.name}</span>
				<span class="color-picker-meta">${colorMeta(c, role)}</span>
			</span>`;
		li.addEventListener('click', () => {
			state.bands[index] = c.key;
			closePicker();
			onBandsChanged();
		});
		list.appendChild(li);
	});

	const picker = document.getElementById('color-picker');
	const backdrop = document.getElementById('color-picker-backdrop');
	picker.hidden = false;
	backdrop.hidden = false;

	const rect = anchorEl.getBoundingClientRect();
	const pw = picker.offsetWidth;
	const ph = picker.offsetHeight;
	const margin = 12;
	let top = rect.bottom + 8;
	if (top + ph > window.innerHeight - margin) top = Math.max(margin, rect.top - ph - 8);
	let left = rect.left + rect.width / 2 - pw / 2;
	left = Math.max(margin, Math.min(left, window.innerWidth - pw - margin));
	picker.style.top = `${top}px`;
	picker.style.left = `${left}px`;
}

function closePicker() {
	document.getElementById('color-picker').hidden = true;
	document.getElementById('color-picker-backdrop').hidden = true;
}

// ------------------------------------------------------------
// Sync UI sans déclencher la boucle
// ------------------------------------------------------------

let suppressInputEvents = false;

function pickBestUnit(ohms) {
	if (ohms >= 1e9) return 1e9;
	if (ohms >= 1e6) return 1e6;
	if (ohms >= 1e3) return 1e3;
	return 1;
}

function formatNumber(n) {
	if (!Number.isFinite(n)) return '';
	// Limite à 4 décimales, supprime les zéros inutiles
	let s = n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
	// Sépare partie entière et décimale
	let [entier, decimale] = s.split('.');
	// Ajoute espace insécable tous les 3 chiffres
	entier = entier.replace(/\B(?=(\d{3})+(?!\d))/g, '\u202f');
	let out = entier;
	if (decimale) out += ',' + decimale;
	return out;
}

function updateValueFields(ohms) {
	suppressInputEvents = true;
	const unitSelect = document.getElementById('unit-select');
	const valueInput = document.getElementById('value-input');
	const unit = pickBestUnit(ohms);
	unitSelect.value = String(unit);
	valueInput.value = formatNumber(ohms / unit);
	suppressInputEvents = false;
}

function updateToleranceField() {
	const tol = getToleranceValue();
	const sel = document.getElementById('tolerance-select');
	if (tol !== null) sel.value = String(tol);
}

function updateReadout() {
	const ohms = bandsToOhms();
	const tol = getToleranceValue();
	let text = '—';
	if (Number.isFinite(ohms)) {
		const unit = pickBestUnit(ohms);
		const symbol = unit === 1 ? 'Ω' : unit === 1e3 ? 'kΩ' : unit === 1e6 ? 'MΩ' : 'GΩ';
		text = `${formatNumber(ohms / unit)} ${symbol}`;
		if (tol !== null) text += `  ±${tol}%`;
	}
	document.getElementById('readout-value').textContent = text;
}

// ------------------------------------------------------------
// Pipelines de mise à jour
// ------------------------------------------------------------

function onBandsChanged() {
	renderSvgBands();
	renderControls();
	const ohms = bandsToOhms();
	if (Number.isFinite(ohms)) updateValueFields(ohms);
	updateToleranceField();
	updateReadout();
}

// Parse une valeur saisie en format FR ("4 700,5") ou EN ("4700.5")
function parseLocalizedNumber(s) {
	if (typeof s !== 'string') return NaN;
	const cleaned = s.replace(/[\s  ]/g, '').replace(',', '.');
	return parseFloat(cleaned);
}

function onValueChanged() {
	if (suppressInputEvents) return;
	const valueInput = document.getElementById('value-input');
	const unitSelect = document.getElementById('unit-select');
	const raw = parseLocalizedNumber(valueInput.value);
	const unit = parseFloat(unitSelect.value);
	if (!Number.isFinite(raw) || raw <= 0) {
		updateReadout();
		return;
	}
	const ohms = raw * unit;
	const result = ohmsToDigitsAndMult(ohms, state.count);
	if (!result) return;

	const roles = getBandRoles(state.count);
	const newBands = [...state.bands];
	let dIdx = 0;
	for (let i = 0; i < roles.length; i++) {
		if (roles[i] === 'digit') newBands[i] = result.digits[dIdx++];
		else if (roles[i] === 'multiplier') newBands[i] = result.multiplier;
	}
	state.bands = newBands;
	renderSvgBands();
	renderControls();
	updateReadout();
}

function onToleranceChanged() {
	if (suppressInputEvents) return;
	const tolVal = parseFloat(document.getElementById('tolerance-select').value);
	const valid = getValidColorsForRole('tolerance', state.count);
	const match = valid.find(c => c.tol === tolVal);
	if (!match) return;
	const roles = getBandRoles(state.count);
	const idx = roles.indexOf('tolerance');
	if (idx < 0) return;
	state.bands[idx] = match.key;
	renderSvgBands();
	renderControls();
	updateReadout();
}

function onCountChanged(newCount) {
	const ohms = bandsToOhms() ?? 4700;
	const oldTol = getToleranceValue();
	state.count = newCount;

	populateToleranceSelect(newCount);

	const validTols = getValidColorsForRole('tolerance', newCount);
	let newTol = oldTol;
	if (!validTols.find(c => c.tol === newTol)) newTol = newCount === 4 ? 5 : 1;

	const result = ohmsToDigitsAndMult(ohms, newCount) ?? ohmsToDigitsAndMult(4700, newCount);
	const roles = getBandRoles(newCount);
	const newBands = [];
	let dIdx = 0;
	for (let i = 0; i < roles.length; i++) {
		if (roles[i] === 'digit') newBands.push(result.digits[dIdx++]);
		else if (roles[i] === 'multiplier') newBands.push(result.multiplier);
		else if (roles[i] === 'tolerance') {
			const match = COLORS.find(c => c.tol === newTol);
			newBands.push(match.key);
		}
	}
	state.bands = newBands;
	onBandsChanged();
}

// ------------------------------------------------------------
// Init UI
// ------------------------------------------------------------

function populateToleranceSelect(count) {
	const sel = document.getElementById('tolerance-select');
	const previous = parseFloat(sel.value);
	sel.innerHTML = '';
	getValidColorsForRole('tolerance', count)
		.sort((a, b) => a.tol - b.tol)
		.forEach(c => {
			const opt = document.createElement('option');
			opt.value = String(c.tol);
			opt.textContent = `±${c.tol}% (${c.name})`;
			sel.appendChild(opt);
		});
	const opts = [...sel.options].map(o => parseFloat(o.value));
	if (opts.includes(previous)) sel.value = String(previous);
	else if (count === 4 && opts.includes(5)) sel.value = '5';
	else if (opts.includes(1)) sel.value = '1';
	else if (opts.length) sel.value = sel.options[0].value;
}

function bindEvents() {
	document.querySelectorAll('.band-count-btn').forEach(btn => {
		btn.addEventListener('click', () => {
			document.querySelectorAll('.band-count-btn').forEach(b => b.classList.remove('active'));
			btn.classList.add('active');
			onCountChanged(parseInt(btn.dataset.count, 10));
		});
	});

	document.getElementById('value-input').addEventListener('input', onValueChanged);
	document.getElementById('unit-select').addEventListener('change', onValueChanged);
	document.getElementById('tolerance-select').addEventListener('change', onToleranceChanged);

	document.getElementById('color-picker-close').addEventListener('click', closePicker);
	document.getElementById('color-picker-backdrop').addEventListener('click', closePicker);
	document.addEventListener('keydown', e => {
		if (e.key === 'Escape') closePicker();
	});
}

async function init() {
	populateToleranceSelect(state.count);
	bindEvents();
	try {
		await loadSvg();
		onBandsChanged();
	} catch (_) {
		// erreur déjà affichée dans le stage
		renderControls();
		updateReadout();
	}
}

document.addEventListener('DOMContentLoaded', init);
