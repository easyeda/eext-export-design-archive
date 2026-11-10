const assert = require('node:assert/strict');
const JSZip = require('jszip');
const vm = require('node:vm');
const { create } = require('./page-source.cjs').loadLibrary('export-device-archive-v3.html', 'mergedDeviceArchive');
const { File } = require('node:buffer');
global.File = File;

function doc(type, uuid) {
	return JSON.stringify({ type: 'DOCHEAD' }) + '||' + JSON.stringify({ docType: type, uuid }) + '|\n' + '{"type":"META"}||{"title":"sample"}|\n';
}
async function fixture(id, corrupt = false, conflict = false) {
	const zip = new JSZip();
	zip.file('same-name.elibu', doc('SYMBOL', 'symbol-' + id) + doc('FOOTPRINT', 'shared'));
	zip.file(
		'device2.json',
		JSON.stringify({
			devices: { [id]: { uuid: id } },
			symbols: { ['symbol-' + id]: { uuid: 'symbol-' + id } },
			footprints: { shared: { uuid: 'shared', title: conflict ? 'different' : 'same' } },
			panelLibs: {},
		}),
	);
	zip.file('models/shared.bin', new Uint8Array([1, 2, 3]));
	return new File([corrupt ? new Uint8Array([1, 2]) : await zip.generateAsync({ type: 'uint8array' })], 'single.elibz2');
}
(async () => {
	const files = { a: await fixture('a'), b: await fixture('b') };
	const calls = [],
		progress = [];
	const api = {
		sys_FileManager: {
			getDeviceFileByDeviceUuid: async (ids, lib) => {
				calls.push({ ids, lib });
				return Array.isArray(ids) ? undefined : files[ids];
			},
		},
	};
	const devices = [
		{ uuid: 'a', name: 'A', libraryUuid: 'sourceA' },
		{ uuid: 'b', name: 'B', libraryUuid: 'sourceB' },
	];
	const result = await create(api, devices, 'favorites', 'elibz2', { JSZip, onProgress: (n) => progress.push(n) });
	const zip = await JSZip.loadAsync(await result.file.arrayBuffer());
	const metadata = JSON.parse(await zip.file('device2.json').async('string'));
	assert.deepEqual(Object.keys(metadata.devices), ['a', 'b']);
	assert.equal(Object.keys(metadata.footprints).length, 1);
	const source = await zip.file('ProLib_2pcs_merged.elibu').async('string');
	assert.equal(source.split('"docType":"FOOTPRINT"').length - 1, 1);
	assert.ok(source.includes('symbol-a') && source.includes('symbol-b'));
	assert.deepEqual(Array.from(await zip.file('models/shared.bin').async('uint8array')), [1, 2, 3]);
	assert.deepEqual(
		calls.slice(1).map((c) => c.lib),
		['sourceA', 'sourceB'],
	);
	assert.deepEqual(progress, [0, 1, 1, 2]);
	// The EDA API's File belongs to a different window than the export iframe.
	const originalA = files.a;
	const foreignBuffer = vm.runInNewContext('new Uint8Array(bytes).buffer', { bytes: Array.from(new Uint8Array(await originalA.arrayBuffer())) });
	assert.equal(foreignBuffer instanceof ArrayBuffer, false);
	await assert.rejects(JSZip.loadAsync(foreignBuffer), /supported JavaScript type/);
	files.a = { size: originalA.size, arrayBuffer: async () => foreignBuffer };
	const crossRealm = await create(api, devices, 'favorites', 'elibz2', { JSZip });
	const crossRealmZip = await JSZip.loadAsync(await crossRealm.file.arrayBuffer());
	assert.deepEqual(Object.keys(JSON.parse(await crossRealmZip.file('device2.json').async('string')).devices), ['a', 'b']);
	files.a = originalA;
	files.b = await fixture('b', true);
	await assert.rejects(create(api, devices, 'favorites', 'elibz2', { JSZip }), /无法合并器件 B/);
	files.b = await fixture('b', false, true);
	await assert.rejects(create(api, devices, 'favorites', 'elibz2', { JSZip }), /共享库数据存在冲突/);
	files.b = undefined;
	await assert.rejects(create(api, devices, 'favorites', 'elibz2', { JSZip }), /未返回有效的器件文件/);
	console.log(
		'PASS: V3 fallback, shared-document deduplication, same source filename, resource retention, per-library retrieval, progress, corrupt/missing files and conflicts',
	);
})().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
