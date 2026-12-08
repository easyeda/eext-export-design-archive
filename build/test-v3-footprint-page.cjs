const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const root = path.join(__dirname, '../iframe');
const html = fs.readFileSync(path.join(root, 'export-footprint-archive.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="\/iframe\/(.*?)"/g)].map(([, name]) => fs.readFileSync(path.join(root, name), 'utf8'));
const Zip = require('jszip');

async function run({ total, perPage, failedId, damagedId, transientId, withFonts = false, singlePage }) {
	const nodes = new Map();
	function field(id) {
		if (!nodes.has(id)) nodes.set(id, {});
		return nodes.get(id);
	}
	const calls = [];
	const saved = [];
	const originals = new Map();
	const document = {
		head: { append() {} },
		body: { dataset: { libraryKind: 'footprint' }, insertAdjacentHTML() {} },
		getElementById: field,
		createElement: () => ({}),
	};
	const items = Array.from({ length: total }, (_, i) => ({ uuid: 'id-' + i, name: 'FP-' + i, libraryUuid: 'team' }));
	const eda = {
		sys_Environment: { isClient: () => false, getEditorCurrentVersion: async () => '3.2.209' },
		sys_I18n: { text: (key, _a, _b, ...args) => key.replace(/\$\{(\d+)\}/g, (_, i) => args[i - 1]) },
		lib_Footprint: { search: async (_q, _lib, _type, size, page) => items.slice((page - 1) * size, page * size) },
		sys_FileManager: {
			async getFootprintFileByFootprintUuid(id, library, format) {
				assert.equal(typeof id, 'string');
				assert.equal(library, 'team');
				assert.equal(format, '.elibz2');
				calls.push(id);
				if (id === failedId || (id === transientId && !originals.has(id) && calls.filter((value) => value === id).length === 1))
					return undefined;
				const zip = new Zip();
				zip.file('footprint2.json', JSON.stringify({ devices: {}, symbols: {}, footprints: { [id]: { uuid: id } }, panelLibs: {} }));
				const docId = id === damagedId ? 'wrong' : id;
				const footprint =
					'{"type":"DOCHEAD"}||' + JSON.stringify({ docType: 'FOOTPRINT', uuid: docId }) + '|\r\n{"type":"PAD"}||' + JSON.stringify({ id });
				const font = '{"type":"DOCHEAD"}||{"docType":"FONT","uuid":"FONT"}|\r\n{"type":"GLYPH"}||' + JSON.stringify({ id });
				const source = withFonts ? footprint + '|\r\n' + font : footprint;
				originals.set(id, source);
				zip.file('single.elibu', source);
				return new File([await zip.generateAsync({ type: 'uint8array' })], 'single.elibz2');
			},
		},
		sys_FileSystem: {
			async saveFile(file, name) {
				const zip = await Zip.loadAsync(await file.arrayBuffer(), { checkCRC32: true });
				const meta = JSON.parse(await zip.file('footprint2.json').async('string'));
				const source = await zip.file(/\.elibu$/)[0].async('string');
				const ids = Object.keys(meta.footprints);
				const expectedSource = ids.map((id) => originals.get(id)).join('|\n');
				assert.equal(source, expectedSource, 'geometry, font data and interleaved source order');
				saved.push({ ids, name });
			},
		},
	};
	const context = vm.createContext({
		document,
		eda,
		File,
		Uint8Array,
		ArrayBuffer,
		TextEncoder,
		TextDecoder,
		setTimeout,
		clearTimeout,
		setImmediate,
	});
	for (const script of scripts) vm.runInContext(script, context);
	field('librarySelect').value = 'team';
	field('itemsOfPage').value = String(perPage);
	await vm.runInContext('footprintDefaultsReady', context);
	assert.equal(field('exportAll').checked, true, 'whole-library export is the V3 default');
	field('page').value = String(singlePage || 1);
	if (singlePage) {
		field('exportAll').checked = false;
		field('exportAll').onclick();
	}
	await field('exportButton').onclick();
	return { saved, calls, status: field('messageBar').textContent };
}

test('V3 exports all 2,001 footprints across two pages in one file', async () => {
	const result = await run({ total: 2001, perPage: 2000 });
	assert.equal(result.status, 'Export completed');
	assert.equal(result.calls.length, 2001);
	assert.deepEqual(
		result.saved.map((page) => page.ids.length),
		[2001],
	);
	assert.deepEqual(
		result.saved.flatMap((page) => page.ids),
		result.calls,
	);
});

test('a failed individual read identifies the page and footprint without saving an incomplete library', async () => {
	const result = await run({ total: 4, perPage: 2, failedId: 'id-3' });
	assert.match(result.status, /Page 2, footprint FP-3: EDA did not return a footprint file/);
	assert.deepEqual(result.saved, []);
});

test('a valid zip with the wrong geometry is rejected before saving', async () => {
	const result = await run({ total: 2, perPage: 2, damagedId: 'id-1' });
	assert.match(result.status, /Page 1, footprint FP-1:/);
	assert.deepEqual(result.saved, []);
});

test('each footprint retains its own FONT document across search page boundaries', async () => {
	const result = await run({ total: 4, perPage: 2, withFonts: true, transientId: 'id-1' });
	assert.equal(result.status, 'Export completed');
	assert.deepEqual(result.calls, ['id-0', 'id-1', 'id-1', 'id-2', 'id-3']);
	assert.deepEqual(
		result.saved.map((page) => page.ids),
		[['id-0', 'id-1', 'id-2', 'id-3']],
	);
});

test('explicit single-page export keeps the requested starting page', async () => {
	const result = await run({ total: 5, perPage: 2, withFonts: true, singlePage: 2 });
	assert.equal(result.status, 'Export completed');
	assert.deepEqual(result.saved, [{ ids: ['id-2', 'id-3'], name: 'ProLib_2pcs_merged_2.elibz2' }]);
});
