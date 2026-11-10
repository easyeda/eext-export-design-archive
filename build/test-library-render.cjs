const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = require('./page-source.cjs').pageSource('export-device-archive-v3.html');
const code = html.slice(html.indexOf('async function loadLibs()'), html.indexOf('// ========== Load classifications'));
async function run(count, fail = false) {
	const options = [{ textContent: '---' }],
		batches = [],
		yields = [];
	const libSel = {
		options,
		disabled: false,
		appendChild(fragment) {
			batches.push(fragment.items.length);
			options.push(...fragment.items);
		},
	};
	const context = {
		libSel,
		t: (s) => s,
		console: { error() {} },
		document: {
			createElement() {
				return {};
			},
			createDocumentFragment() {
				return {
					items: [],
					appendChild(o) {
						this.items.push(o);
					},
				};
			},
		},
		setTimeout(fn) {
			assert.equal(libSel.disabled, true);
			yields.push(options.length);
			setTimeout(fn, 0);
		},
		E: {
			lib_LibrariesList: {
				async getPersonalLibraryUuid() {
					return null;
				},
				async getProjectLibraryUuid() {
					return null;
				},
				async getFavoriteLibraryUuid() {
					return null;
				},
				async getAllLibrariesList() {
					if (fail) throw new Error('test');
					return Array.from({ length: count }, (_, i) => ({ uuid: 'id-' + i, name: '<Library ' + i + '>' }));
				},
			},
		},
	};
	await vm.runInNewContext(code + ';loadLibs()', context);
	assert.equal(libSel.disabled, false);
	assert.equal(options[0].textContent, '---');
	assert.equal(options.length, (fail ? 0 : count) + 1);
	if (count && !fail) {
		assert.equal(yields[0], 1);
		assert.ok(batches.every((n) => n <= 50));
		assert.equal(yields.length, Math.ceil(count / 50));
		for (let i = 0; i < count; i++) {
			assert.equal(options[i + 1].value, 'id-' + i);
			assert.equal(options[i + 1].textContent, '<Library ' + i + '>');
		}
	}
}
(async () => {
	await run(10000);
	await run(51);
	await run(0);
	await run(0, true);
	console.log('PASS: 10,000 library options yield between batches, preserve order/text, recover after empty/error responses');
})().catch((e) => {
	console.error(e);
	process.exitCode = 1;
});
