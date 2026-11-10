const assert = require('node:assert/strict'),
	JSZip = require('jszip'),
	{ File } = require('node:buffer');
const { create } = require('./page-source.cjs').loadLibrary('export-device-archive-v3.html', 'mergedDeviceArchive');
global.File = File;
function document(type, id, version = '3.2.199', body = 'sample') {
	const head = JSON.stringify({ type: 'DOCHEAD' }) + '||' + JSON.stringify({ docType: type, uuid: id, editVersion: version }) + '|\r\n';
	return (
		head +
		'{"type":"META","id":"META"}||' +
		JSON.stringify({ title: body }) +
		'|\r\n' +
		head +
		'{"type":"CANVAS","id":"CANVAS"}||{"originX":0,"originY":0}'
	);
}
async function fixture(id, { version = '3.2.199', sharedBody = 'shared', missing = false, footprint = 'shared' } = {}) {
	const zip = new JSZip();
	zip.file('single.elibu', document('SYMBOL', 's-' + id, version) + '|\n' + (missing ? '' : document('FOOTPRINT', footprint, version, sharedBody)));
	zip.file(
		'device2.json',
		JSON.stringify({
			devices: { [id]: { uuid: id, attributes: { Symbol: 's-' + id, Footprint: footprint } } },
			symbols: { ['s-' + id]: { uuid: 's-' + id } },
			footprints: { [footprint]: { uuid: footprint } },
			panelLibs: {},
		}),
	);
	return new File([await zip.generateAsync({ type: 'uint8array' })], 'single.elibz2');
}
(async () => {
	const files = { a: await fixture('a'), b: await fixture('b') },
		calls = [];
	const api = {
		sys_FileManager: {
			async getDeviceFileByDeviceUuid(id, lib, fmt) {
				assert.equal(typeof id, 'string', 'V3 must not call broken UUID-array export');
				calls.push({ id, lib, fmt });
				return files[id];
			},
		},
	};
	const devices = [
			{ uuid: 'a', libraryUuid: 'lib-a' },
			{ uuid: 'b', libraryUuid: 'lib-b' },
		],
		options = { JSZip, editorMajorVersion: 3 };
	const merged = await create(api, devices, 'fallback', 'elibz2', options),
		zip = await JSZip.loadAsync(await merged.file.arrayBuffer());
	const source = await zip.file('ProLib_2pcs_merged.elibu').async('string');
	assert.equal(
		source,
		document('SYMBOL', 's-a') + '|\n' + document('SYMBOL', 's-b') + '|\n' + document('FOOTPRINT', 'shared', '3.2.199', 'shared'),
	);
	assert.deepEqual(
		calls.map((c) => c.lib),
		['lib-a', 'lib-b'],
	);
	assert.equal(calls.length, 2);

	const sharedA = files.a;
	files.a = await fixture('a', { footprint: 'footprint-a' });
	files.b = await fixture('b', { footprint: 'footprint-b' });
	const separate = await create(api, devices, 'fallback', 'elibz2', options);
	const separateZip = await JSZip.loadAsync(await separate.file.arrayBuffer());
	const separateSource = await separateZip.file('ProLib_2pcs_merged.elibu').async('string');
	const records = separateSource
		.split(/\|\r?\n/)
		.filter(Boolean)
		.map((record) => {
			const delimiter = record.indexOf('||');
			return { header: JSON.parse(record.slice(0, delimiter)), body: JSON.parse(record.slice(delimiter + 2).replace(/\|$/, '')) };
		});
	assert.equal(records.length, 16, 'Each document boundary must retain a record separator');
	assert.equal(records.filter((record) => record.header.type === 'DOCHEAD').length, 8);
	assert.ok(separateSource.includes(document('FOOTPRINT', 'footprint-a', '3.2.199', 'shared') + '|\n'));
	files.a = sharedA;
	files.b = await fixture('b', { version: '4.1.42.ac62ce93', footprint: 'footprint-v4' });
	const mixed = await create(api, devices, 'fallback', 'elibz2', options);
	const mixedZip = await JSZip.loadAsync(await mixed.file.arrayBuffer());
	const mixedSource = await mixedZip.file('ProLib_2pcs_merged.elibu').async('string');
	assert.ok(mixedSource.includes(document('SYMBOL', 's-b', '4.1.42.ac62ce93')));
	assert.ok(mixedSource.includes(document('FOOTPRINT', 'footprint-v4', '4.1.42.ac62ce93', 'shared')));
	const changingZip = await JSZip.loadAsync(await (await fixture('b')).arrayBuffer());
	const changingSource = (await changingZip.file('single.elibu').async('string')).replace(/("editVersion":"3.2.199")/g, '$1,"client":"new-client","updateTime":12345,"version":"12345"');
	changingZip.file('single.elibu', changingSource.replace(/\r\n/g, '\n') + '|\n');
	files.b = new File([await changingZip.generateAsync({ type: 'uint8array' })], 'changed.elibz2');
	const repeated = await create(api, devices, 'fallback', 'elibz2', options);
	const repeatedZip = await JSZip.loadAsync(await repeated.file.arrayBuffer());
	const repeatedSource = await repeatedZip.file('ProLib_2pcs_merged.elibu').async('string');
	assert.equal((repeatedSource.match(/"docType":"FOOTPRINT"/g) || []).length, 2, 'Shared footprint retains its two headers exactly once');
	assert.ok(repeatedSource.includes(document('FOOTPRINT', 'shared', '3.2.199', 'shared')), 'Keep first shared document unchanged');
	assert.ok(repeatedSource.includes('"client":"new-client"'), 'Keep original metadata of unique documents');
	files.b = await fixture('b', { version: '4.1.42.ac62ce93' });
	await assert.rejects(create(api, devices, 'fallback', 'elibz2', options), /共享库文档内容存在冲突/);
	files.b = await fixture('b', { sharedBody: 'different' });
	await assert.rejects(create(api, devices, 'fallback', 'elibz2', options), /共享库文档内容存在冲突/);
	files.b = await fixture('b', { missing: true });
	const missingOnly = [devices[1]];
	await assert.rejects(create(api, missingOnly, 'fallback', 'elibz2', options), /库索引对应的文档缺失/);
	console.log(
		'PASS: V3 single-UUID SDK calls, native symbol-before-footprint order, exact dual-header/CRLF/record preservation, shared-document deduplication across export metadata and delimiter differences, editVersion preserved without blocking export, document conflicts and missing references',
	);
})().catch((error) => {
	console.error(error);
	process.exitCode = 1;
});
