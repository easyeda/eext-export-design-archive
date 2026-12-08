'use strict';

/** V3 只接收单个封装 UUID。同一页读取完毕后，按原生库格式生成一个文件。 */
async function exportV3FootprintPage(manager, items, settings, page, onProgress) {
	const contents = new MergedLibraryContents(JSZip, 3, 'footprints');
	for (const [index, item] of items.entries()) {
		const name = item.name || item.display_title || item.title || item.uuid;
		onProgress(t('Reading footprint ${1} of ${2} on page ${3}', index + 1, items.length, page));
		try {
			const file = await manager.getFootprintFileByFootprintUuid(item.uuid, item.libraryUuid || settings.libraryUuid, settings.format);
			if (!file?.size) throw new Error(t('EDA did not return a footprint file'));
			const zip = await JSZip.loadAsync(new Uint8Array(await file.arrayBuffer()), { checkCRC32: true });
			await contents.append(zip, item);
			if (items.length === 1) {
				contents.validateDocumentReferences();
				return file;
			}
		} catch (error) {
			throw new Error(
				t('Page ${1}, footprint ${2}: ${3}. Retry this page separately with the same page size.', page, name, error.message || error),
			);
		}
	}
	onProgress(t('Packing page ${1}', page));
	return (await contents.pack(Object.keys(contents.metadata.footprints).length)).file;
}
