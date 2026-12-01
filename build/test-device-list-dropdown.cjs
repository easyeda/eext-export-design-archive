const assert = require('node:assert/strict');
const vm = require('node:vm');
const { pageSource } = require('./page-source.cjs');

class Element {
	constructor(tagName) {
		this.tagName = tagName;
		this.children = [];
		this.attributes = new Map();
		this.style = {};
	}
	append(...children) {
		this.children.push(...children);
	}
	replaceChildren() {
		this.children = [];
	}
	setAttribute(name, value) {
		this.attributes.set(name, value);
	}
	removeAttribute(name) {
		this.attributes.delete(name);
	}
	contains(node) {
		return this === node || this.children.some((child) => child.contains(node));
	}
	querySelector(tagName) {
		return this.children.find((child) => child.tagName === tagName);
	}
	getBoundingClientRect() {
		return { left: 20, bottom: 100, width: 180 };
	}
	focus() {}
}

async function testDropdowns() {
	const elements = new Map();
	const getElement = (id) => {
		if (!elements.has(id)) elements.set(id, new Element(id));
		return elements.get(id);
	};
	const listeners = new Map();
	const document = {
		getElementById: getElement,
		querySelector: getElement,
		querySelectorAll: () => [],
		createElement: (tagName) => new Element(tagName),
		addEventListener: (type, handle, capture) => listeners.set(type, { handle, capture }),
	};
	const libraries = Array.from({ length: 24 }, (_, index) => ({ uuid: `lib-${index}`, name: `Library ${index}` }));
	vm.runInNewContext(pageSource('export-device-list.html'), {
		document,
		window: { addEventListener() {}, location: { origin: 'https://example.test' } },
		fetch: async () => {
			throw new Error('offline');
		},
		setTimeout,
		innerHeight: 500,
		eda: {
			lib_LibrariesList: {
				getAllLibrariesList: async () => libraries,
				getPersonalLibraryUuid: async () => '',
				getProjectLibraryUuid: async () => '',
				getFavoriteLibraryUuid: async () => '',
			},
			lib_Device: { search: async () => [{ uuid: 'part', name: 'Resistor', otherProperty: { 'Extra field': 'value' } }] },
		},
	});
	await new Promise(setImmediate);
	const assertMenuState = (trigger, menu, isOpen, message) => {
		assert.equal(menu.hidden, !isOpen, message);
		assert.equal(trigger.attributes.get('aria-expanded'), String(isOpen));
	};
	const scroll = listeners.get('scroll');
	assert.equal(scroll.capture, true, 'Element scroll events are observed in the capture phase');
	const [libraryTrigger, libraryMenu] = getElement('library').children[0].children;
	libraryTrigger.onclick();
	scroll.handle({ target: libraryMenu });
	assertMenuState(libraryTrigger, libraryMenu, true, 'Scrolling a long library list keeps the menu open');
	libraryMenu.children.at(-1).onclick();
	assert.equal(libraryTrigger.textContent, 'Library 23');
	assertMenuState(libraryTrigger, libraryMenu, false);
	await getElement('load').onclick();
	assert.match(getElement('messageBar').textContent, /^建表完成/);

	const [field, mode] = getElement('rules').children[0].children;
	const [fieldTrigger, fieldMenu] = field.children;
	const [modeTrigger, modeMenu] = mode.children;
	assert.ok(fieldMenu.children.length > 10, 'Reading the library populates the field menu');
	fieldTrigger.onclick();
	scroll.handle({ target: fieldMenu });
	scroll.handle({ target: fieldMenu });
	assertMenuState(fieldTrigger, fieldMenu, true, 'Repeated scrolling within the field menu keeps it open');
	fieldMenu.children.at(-1).onclick();
	assert.equal(fieldTrigger.textContent, 'Extra field');
	assertMenuState(fieldTrigger, fieldMenu, false);

	fieldTrigger.onclick();
	modeTrigger.onclick();
	assertMenuState(fieldTrigger, fieldMenu, false);
	scroll.handle({ target: modeMenu });
	assertMenuState(modeTrigger, modeMenu, true);
	listeners.get('keydown').handle({ key: 'Escape' });
	assertMenuState(modeTrigger, modeMenu, false);
	fieldTrigger.onclick();
	scroll.handle({ target: document });
	assertMenuState(fieldTrigger, fieldMenu, false, 'Scrolling the page closes the fixed-position menu');
	fieldTrigger.onclick();
	listeners.get('click').handle({ target: getElement('rows') });
	assertMenuState(fieldTrigger, fieldMenu, false, 'Clicking outside closes the menu');
}

testDropdowns()
	.then(() => console.log('PASS: dropdown scroll, selection and dismissal'))
	.catch((error) => {
		console.error(error);
		process.exitCode = 1;
	});
