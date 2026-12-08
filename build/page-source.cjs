const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
function pageSource(page) {
	const html = fs.readFileSync(path.join(__dirname, '../iframe', page), 'utf8');
	return [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]).join('\n');
}
function libraryRange(source, name) {
	const ast = ts.createSourceFile('page.js', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
	const block = ast.statements.find((node) => ts.isBlock(node) && node.getText(ast).includes(name));
	if (!block) throw new Error('Missing inline library: ' + name);
	return { start: block.getStart(ast), end: block.end };
}
function librarySource(page, name) {
	const source = pageSource(page),
		range = libraryRange(source, name);
	return source.slice(range.start, range.end);
}
function loadLibrary(page, name) {
	const module = { exports: {} };
	const html = fs.readFileSync(path.join(__dirname, '../iframe', page), 'utf8');
	const shared = html.includes('src="/iframe/js/merged-library-contents.js"')
		? fs.readFileSync(path.join(__dirname, '../iframe/js/merged-library-contents.js'), 'utf8')
		: '';
	new Function('module', shared + '\n' + librarySource(page, name))(module);
	return module.exports;
}
function pageWithoutLibrary(page, name) {
	const source = pageSource(page),
		range = libraryRange(source, name);
	return source.slice(0, range.start) + source.slice(range.end);
}
module.exports = { pageSource, librarySource, loadLibrary, pageWithoutLibrary };
