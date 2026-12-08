const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const root = path.join(__dirname, '../iframe');
const html = fs.readFileSync(path.join(root, 'export-footprint-archive.html'), 'utf8');
const scripts = [...html.matchAll(/<script src="\/iframe\/(.*?)"/g)].map(([, name]) => fs.readFileSync(path.join(root, name), 'utf8'));
const Zip = require('jszip');

async function run({ total, perPage, failedId, damagedId }) {
	const nodes = new Map();
	function field(id) {
		if (!nodes.has(id)) nodes.set(id, {});
		return nodes.get(id);
	}
	const calls = [];
	const saved = [];
	const document = { head: { append() {} }, body: { dataset: { libraryKind: 'footprint' }, insertAdjacentHTML() {} }, getElementById: field, createElement: () => ({}) };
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
				if (id === failedId) return undefined;
				const zip = new Zip();
				zip.file('footprint2.json', JSON.stringify({ devices: {}, symbols: {}, footprints: { [id]: { uuid: id } }, panelLibs: {} }));
				const docId = id === damagedId ? 'wrong' : id;
				zip.file('single.elibu', '{"type":"DOCHEAD"}||' + JSON.stringify({docType:'FOOTPRINT', uuid:docId}) + '|\r\n{"type":"PAD"}||' + JSON.stringify({id}));
				return new File([await zip.generateAsync({ type: 'uint8array' })], 'single.elibz2');
			},
		},
		sys_FileSystem: { async saveFile(file, name) {
			const zip = await Zip.loadAsync(await file.arrayBuffer(), { checkCRC32: true });
			const meta = JSON.parse(await zip.file('footprint2.json').async('string'));
			const source = await zip.file(/\.elibu$/)[0].async('string');
			const ids = Object.keys(meta.footprints);
			const heads = source.split(/\r?\n/).filter(line => line.startsWith('{"type":"DOCHEAD"}')).map(line => JSON.parse(line.split('||')[1].replace(/\|$/, '')).uuid);
			assert.deepEqual(heads, ids);
			saved.push({ ids, name });
		}},
	};
	const context = vm.createContext({ document, eda, File, Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, setTimeout, clearTimeout, setImmediate });
	for (const script of scripts) vm.runInContext(script, context);
	field('librarySelect').value = 'team';
	field('itemsOfPage').value = String(perPage);
	field('page').value = '1';
	field('exportAll').checked = true;
	await field('exportButton').onclick();
	return { saved, calls, status: field('messageBar').textContent };
}

test('V3 exports 2,000 distinct footprints and a final singleton in two page files', async () => {
	const result = await run({ total: 2001, perPage: 2000 });
	assert.equal(result.status, 'Export completed');
	assert.equal(result.calls.length, 2001);
	assert.deepEqual(result.saved.map(page => page.ids.length), [2000, 1]);
	assert.deepEqual(result.saved.flatMap(page => page.ids), result.calls);
});

test('a failed individual read identifies the page and footprint and preserves completed pages', async () => {
	const result = await run({ total: 4, perPage: 2, failedId: 'id-3' });
	assert.match(result.status, /Page 2, footprint FP-3: EDA did not return a footprint file/);
	assert.deepEqual(result.saved.map(page => page.ids), [['id-0', 'id-1']]);
});

test('a valid zip with the wrong geometry is rejected before saving', async () => {
	const result = await run({ total: 2, perPage: 2, damagedId: 'id-1' });
	assert.match(result.status, /Page 1, footprint FP-1:/);
	assert.deepEqual(result.saved, []);
});
