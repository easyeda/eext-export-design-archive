'use strict';

/** SDK 偶尔会返回空文件，自动重读该封装一次。 */
async function readV3FootprintFile(item, settings) {
	const library = item.libraryUuid || settings.libraryUuid;
	for (let attempt = 1; ; attempt++) {
		try {
			const file = await edaObj.sys_FileManager.getFootprintFileByFootprintUuid(item.uuid, library, settings.format);
			if (!file?.size) throw new Error(t('EDA did not return a footprint file'));
			return file;
		} catch (error) {
			if (attempt === 2) throw error;
		}
	}
}

/** 分页读取 SDK 的单封装文件，完成所选范围后只保存一次。 */
async function exportV3Footprints(settings, onProgress) {
	const contents = new MergedLibraryContents(JSZip, 3, 'footprints');
	const seen = new Set();
	let singleFile;
	for (let page = settings.all ? 1 : settings.page; ; page++) {
		const items = await searchLegacyPage(settings, page);
		for (const [index, item] of items.entries()) {
			if (seen.has(item.uuid)) continue;
			onProgress(t('Reading footprint ${1} of ${2} on page ${3}', index + 1, items.length, page));
			try {
				const file = await readV3FootprintFile(item, settings);
				const zip = await JSZip.loadAsync(new Uint8Array(await file.arrayBuffer()), { checkCRC32: true });
				await contents.append(zip, item);
				seen.add(item.uuid);
				singleFile = seen.size === 1 ? file : undefined;
			} catch (error) {
				const name = item.name || item.display_title || item.title || item.uuid;
				throw new Error(
					t('Page ${1}, footprint ${2}: ${3}. Check access to this footprint and export again.', page, name, error.message || error),
				);
			}
		}
		if (!settings.all || items.length < settings.perPage) break;
	}
	if (!seen.size) return false;
	onProgress(t('Packing footprint library'));
	contents.validateDocumentReferences();
	const file = singleFile || (await contents.pack(seen.size)).file;
	const name = settings.all ? file.name : file.name.replace(/\.elibz2$/i, '') + '_' + settings.page + settings.format;
	await edaObj.sys_FileSystem.saveFile(file, name);
	return true;
}
