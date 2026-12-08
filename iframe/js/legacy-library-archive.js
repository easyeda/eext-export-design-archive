/**
 * @module legacy-library-archive
 * @description 复用旧版器件和封装导出的表单、库选择与逐页导出流程。
 */
'use strict';
const legacyKind = document.body.dataset.libraryKind;
const isFootprint = legacyKind === 'footprint';
document.body.insertAdjacentHTML(
	'afterbegin',
	`
<p id="browserTip" class="legacy-note"></p>
		<p id="formatTip" class="legacy-note"></p>
		<table>
			<tbody>
				<tr>
					<td align="right"><span id="libraryLabel" class="legacy-label"></span></td>
					<td>
						<select id="librarySelect" class="legacy-library">
							<option value="">---</option>
						</select>
					</td>
				</tr>
				<tr>
					<td align="right"><span id="itemsPerPageLabel" class="legacy-label"></span></td>
					<td><input type="number" class="legacy-number" value="2000" id="itemsOfPage" min="1" max="2000" /></td>
				</tr>
				<tr>
					<td align="right"><span class="legacy-label" id="exportAllSpan"></span></td>
					<td><input type="checkbox" value="yes" id="exportAll" /></td>
				</tr>
				<tr>
					<td align="right"><span id="startPageLabel" class="legacy-label"></span></td>
					<td><input type="number" class="legacy-number" value="1" id="page" min="1" /></td>
				</tr>
			</tbody>
		</table>
		<br />
		<input id="exportButton" value="" type="button" />&nbsp;
		<span id="messageBar" class="legacy-note"></span>
`,
);
const legacyElements = {};
for (const id of ['exportButton', 'messageBar', 'librarySelect', 'exportAll', 'page', 'itemsOfPage'])
	legacyElements[id] = document.getElementById(id);
const legacyLabels = {
	browserTip: 'If using in browser, allow automatic downloads after download starts.',
	formatTip: isFootprint ? 'Footprint export format info' : 'Exported .elibz files can be imported via Editor > File > Import > EasyEDA Pro.',
	libraryLabel: 'Export library:',
	itemsPerPageLabel: 'Items per export:',
	exportAllSpan: isFootprint ? 'Export all footprints:' : 'Export all devices:',
	startPageLabel: 'Start from page:',
};
for (const [id, key] of Object.entries(legacyLabels)) document.getElementById(id).textContent = t(key);
document.title = t(isFootprint ? 'Export Footprint Archive' : 'Export Device Archive');
legacyElements.exportButton.value = t('Export');
legacyElements.messageBar.textContent = t('Please set export parameters');
/**
 * 根据是否全量导出切换起始页输入可用状态。
 */
function updateLegacyPage() {
	legacyElements.page.readOnly = legacyElements.exportAll.checked;
	legacyElements.page.title = legacyElements.exportAll.checked ? t('Turn off export all to choose a start page.') : '';
}
let scopeEdited = false;
legacyElements.exportAll.onclick = () => {
	scopeEdited = true;
	updateLegacyPage();
};
document.getElementById('exportAllSpan').onclick =
	/**
	 * 点击全量导出文字时切换复选框并同步起始页状态。
	 */
	function () {
		scopeEdited = true;
		legacyElements.exportAll.checked = !legacyElements.exportAll.checked;
		updateLegacyPage();
	};
// 在库列表加载期间应用 V3 的整库默认值；用户手动选过范围时保留其选择。
const footprintDefaultsReady = isFootprint ? initializeFootprintDefaults() : Promise.resolve();
async function initializeFootprintDefaults() {
	try {
		const version = await edaObj.sys_Environment.getEditorCurrentVersion();
		if (Number.parseInt(version, 10) !== 3) return;
		if (!scopeEdited) legacyElements.exportAll.checked = true;
		updateLegacyPage();
		document.getElementById('itemsPerPageLabel').textContent = t('Footprints per read:');
		document.getElementById('browserTip').textContent = t('Export all saves the entire footprint library in one file.');
	} catch {
		// 导出时会再读取版本，通过表单已有的错误提示处理读取失败。
	}
}
/**
 * 首次点击时读取个人、工程、收藏与团队库并填充选项。
 */
async function loadLegacyLibraries() {
	const select = legacyElements.librarySelect;
	if (select.options.length > 1) return;
	select.disabled = true;
	try {
		const libraries = [];
		const personal = await edaObj.lib_LibrariesList.getPersonalLibraryUuid();
		if (personal) libraries.push({ name: t('Personal'), uuid: personal.uuid || personal });
		const project = await edaObj.lib_LibrariesList.getProjectLibraryUuid();
		if (project) libraries.push({ name: t('Project'), uuid: project });
		const favorites = await edaObj.lib_LibrariesList.getFavoriteLibraryUuid();
		if (favorites) libraries.push({ name: t('Favorites'), uuid: favorites });
		libraries.push(...(await edaObj.lib_LibrariesList.getAllLibrariesList()));
		for (const library of libraries) {
			const option = document.createElement('option');
			option.textContent = library.name;
			option.value = library.uuid;
			select.appendChild(option);
		}
	} catch (error) {
		legacyElements.messageBar.textContent = t('Export error: ${1}', error.message);
	} finally {
		select.disabled = false;
	}
}
legacyElements.librarySelect.onclick = loadLegacyLibraries;
/**
 * 通过器件或封装的正式搜索接口读取指定页。
 * @param {object} settings - 目标库和每页数量设置。
 * @param {number} page - 从一开始的页码。
 * @returns {Promise<object[]>} 当前页库记录。
 */
async function searchLegacyPage(settings, page) {
	legacyElements.messageBar.textContent = t(isFootprint ? 'Fetching footprint list' : 'Fetching device list');
	if (isFootprint) return edaObj.lib_Footprint.search('', settings.libraryUuid, undefined, settings.perPage, page);
	return edaObj.lib_Device.search('', settings.libraryUuid, undefined, 2, settings.perPage, page);
}
/**
 * 将当前页库记录交给 SDK 打包。有文件时保存，未返回文件时提示重试这一页。
 * @param {object[]} items - 当前页器件或封装。
 * @param {object} settings - 库 UUID 和输出格式。
 * @param {number} page - 用于文件命名的页码。
 */
async function saveLegacyPage(items, settings, page) {
	legacyElements.messageBar.textContent = t('Exporting page ${1}', page);
	const ids = items.map((item) => item.uuid);
	const manager = edaObj.sys_FileManager;
	const file = isFootprint
		? await manager.getFootprintFileByFootprintUuid(ids, settings.libraryUuid, settings.format)
		: await manager.getDeviceFileByDeviceUuid(ids, settings.libraryUuid, settings.format);
	if (!file) throw new Error(t('No archive was generated for page ${1}. Turn off export all to retry this page.', page));
	const name = file.name || 'ProLib' + settings.format;
	await edaObj.sys_FileSystem.saveFile(file, name.split('.')[0] + '_' + page + settings.format);
}
/**
 * 按单页或全量模式读取并保存每页，最终显示空库或完成状态。
 * @param {object} settings - 包含库、分页和格式的导出设置。
 */
async function runLegacyPages(settings) {
	let exported = false;
	for (let page = settings.all ? 1 : settings.page; ; page++) {
		const items = await searchLegacyPage(settings, page);
		if (!items.length) break;
		await saveLegacyPage(items, settings, page);
		exported = true;
		if (!settings.all || items.length < settings.perPage) break;
	}
	legacyElements.messageBar.textContent = t(exported ? 'Export completed' : isFootprint ? 'No footprints to export' : 'No devices to export');
}
/**
 * 校验旧版表单并选择导出格式，在 SDK 操作结束后恢复按钮。
 */
async function exportLegacyLibrary() {
	await footprintDefaultsReady;
	const settings = {
		libraryUuid: legacyElements.librarySelect.value,
		perPage: Number(legacyElements.itemsOfPage.value),
		page: Number(legacyElements.page.value),
		all: legacyElements.exportAll.checked,
	};
	if (
		!settings.libraryUuid ||
		settings.perPage < 1 ||
		!Number.isFinite(settings.perPage) ||
		(!settings.all && (!Number.isFinite(settings.page) || settings.page < 1))
	) {
		legacyElements.messageBar.textContent = t('No library selected');
		return;
	}
	legacyElements.exportButton.disabled = true;
	legacyElements.messageBar.textContent = t('Start exporting');
	try {
		if (edaObj.sys_Environment.isClient() && edaObj.sys_Environment.isOfflineMode()) edaObj.sys_PanelControl.openBottomPanel('library');
		const version = await edaObj.sys_Environment.getEditorCurrentVersion();
		settings.editorMajor = Number(version.split('.')[0]);
		settings.format = settings.editorMajor >= 3 ? '.elibz2' : '.elibz';
		if (isFootprint && settings.editorMajor === 3) {
			const exported = await exportV3Footprints(settings, (message) => {
				legacyElements.messageBar.textContent = message;
			});
			legacyElements.messageBar.textContent = t(exported ? 'Export completed' : 'No footprints to export');
		} else {
			await runLegacyPages(settings);
		}
	} catch (error) {
		legacyElements.messageBar.textContent = t('Export error: ${1}', error.message);
	} finally {
		legacyElements.exportButton.disabled = false;
	}
}
legacyElements.exportButton.onclick = exportLegacyLibrary;
