const assert = require('node:assert/strict'),
	fs = require('fs'),
	vm = require('vm'),
	JSZip = require('jszip');
const { File } = require('node:buffer');
const helper = require('./page-source.cjs').loadLibrary('export-device-archive-v4.html', 'mergedDeviceArchive');
const script = require('./page-source.cjs').pageWithoutLibrary('export-device-archive-v4.html', 'mergedDeviceArchive');
async function run(merge, all, failPage = false, repeated = false) {
	const els = new Map();
	const get = (id) => {
		if (!els.has(id))
			els.set(id, {
				value: '',
				checked: false,
				disabled: false,
				style: {},
				options: [{ textContent: '---' }],
				removeAttribute() {},
				classList: { toggle() {}, add() {}, remove() {} },
				appendChild() {},
				textContent: '',
				innerHTML: '',
			});
		return els.get(id);
	};
	get('libSel').value = 'project';
	get('itemsVal').value = '2';
	get('pageVal').value = '1';
	get('allCb').checked = all;
	get('mergeCb').checked = merge;
	get('folderCb').checked = true;
	const calls = [],
		saves = [];
	const devices = [
		{ uuid: 'a', name: 'A', libraryUuid: 'actual' },
		{ uuid: 'b', name: 'B', libraryUuid: 'actual' },
		{ uuid: 'c', name: 'C', libraryUuid: 'other' },
	];
	let searchCalls = 0;
	const api = {
		lib_LibrariesList: {
			getPersonalLibraryUuid: async () => null,
			getProjectLibraryUuid: async () => null,
			getFavoriteLibraryUuid: async () => null,
			getAllLibrariesList: async () => [],
		},
		lib_Classification: { getAllClassificationTree: async () => [] },
		lib_Device: {
			search: async (a, b, c, d, n, page) => {
				assert.equal(n, 100, 'V4 SDK search uses verified 100-item pages');
				if (failPage && ++searchCalls === 2) throw Error('failed page');
				return repeated ? Array.from({ length: n }, (_, i) => devices[i % 2]) : devices.slice((page - 1) * n, page * n);
			},
		},
		sys_Environment: { getEditorCurrentVersion: async () => '4.1.78' },
		sys_FileManager: {
			getDeviceFileByDeviceUuid: async (ids, lib, fmt) => {
				calls.push({ ids, lib, fmt });
				const b = Buffer.from('archive');
				b.size = b.length;
				b.name = 'merged.elibz2';
				return b;
			},
		},
		sys_FileSystem: { saveFile: async (file) => saves.push(file) },
		sys_I18n: { text: (s, a, b, ...args) => s.replace(/\$\{(\d+)\}/g, (_, i) => args[i - 1] ?? '${' + i + '}') },
	};
	const ctx = vm.createContext({
		eda: api,
		document: { getElementById: get, createElement: () => ({}) },
		JSZip,
		File,
		mergedDeviceArchive: helper,
		console: { error() {}, warn() {} },
		setTimeout(fn) {
			queueMicrotask(fn);
		},
	});
	vm.runInContext(script, ctx);
	await get('goBtn').onclick();
	assert.equal(get('goBtn').disabled, false);
	assert.equal(get('folderCb').disabled, merge);
	if (failPage || repeated) {
		assert.equal(saves.length, 0);
		assert.equal(calls.length, 0);
		return;
	}
	if (merge) {
		assert.equal(saves.length, 1);
		assert.deepEqual(Array.from(calls[0].ids), all ? ['a', 'b', 'c'] : ['a', 'b']);
		assert.equal(calls[0].lib, 'project');
		assert.equal(calls[0].fmt, 'elibz2');
		assert.equal(saves[0].name, 'merged.elibz2');
	} else {
		assert.equal(calls.length, 3);
		assert.equal(saves.length, 2);
		const zip = await JSZip.loadAsync(await saves[0].arrayBuffer());
		assert.deepEqual(Object.keys(zip.files), ['1_A.elibz2', '2_B.elibz2']);
	}
}
(async () => {
	await run(true, true);
	await run(true, false);
	await run(false, true);
	await run(true, true, true);
	await run(true, true, false, true);
	let ids;
	await helper.create(
		{
			sys_FileManager: {
				getDeviceFileByDeviceUuid: async (a) => {
					ids = a;
					return { size: 1 };
				},
			},
		},
		[{ uuid: 'a' }, { uuid: 'a' }],
		'lib',
		'elibz2',
	);
	assert.deepEqual(ids, ['a']);
	await assert.rejects(
		helper.create({ sys_FileManager: { getDeviceFileByDeviceUuid: async () => undefined } }, [{ uuid: 'a' }], 'lib', 'elibz2'),
		/合并组件未加载/,
	);
	console.log(
		'PASS: merged all pages/single page, original split ZIP, source library context, deduplication, empty archive and pagination failure',
	);
})().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
