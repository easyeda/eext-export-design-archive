'use strict';

class MergedLibraryContents {
	/**
	 * 创建合并库的索引、文档、资源集合及输出 ZIP。
	 * @param {string} [section] - 请求条目所在的索引分区。
	 * @param {Function} Zip - JSZip 构造函数。
	 * @param {number} editorMajorVersion - 当前编辑器版本首位，V3 按原生顺序先写符号再写封装。
	 */
	constructor(Zip, editorMajorVersion, section = 'devices') {
		this.section = section;
		this.manifestName = section === 'footprints' ? 'footprint2.json' : 'device2.json';
		this.editorMajorVersion = editorMajorVersion;
		this.output = new Zip();
		this.metadata = Object.create(null);
		this.documents = new Map();
		this.resources = new Map();
	}
	/**
	 * 校验请求器件存在并合并库索引的各类记录。
	 * @param {object} data - 库索引解析结果。
	 * @param {object} item - 本次请求的库条目。
	 */
	mergeMetadata(data, item) {
		if (!Object.prototype.hasOwnProperty.call(data[this.section] || {}, item.uuid)) throw new Error('库索引不包含请求的条目');
		for (const [section, entries] of Object.entries(data)) {
			if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw new Error('无法合并的库索引字段：' + section);
			this.metadata[section] ||= Object.create(null);
			for (const [id, value] of Object.entries(entries)) this.mergeIndexEntry(section, id, value);
		}
	}
	/**
	 * 按分区和 UUID 合并索引，相同 UUID 的内容冲突时停止。
	 * @param {string} section - 索引分区名称。
	 * @param {string} id - 分区内对象 UUID。
	 * @param {object} value - 完整索引记录。
	 */
	mergeIndexEntry(section, id, value) {
		const entries = this.metadata[section];
		if (Object.prototype.hasOwnProperty.call(entries, id) && JSON.stringify(entries[id]) !== JSON.stringify(value))
			throw new Error('共享库数据存在冲突：' + id);
		entries[id] = value;
	}
	/**
	 * 读取库文档头，供合并时按文档类型和 UUID 分组；保留来源版本等原始字段。
	 * @param {string} line - 含 DOCHEAD 与 JSON 内容的原始记录。
	 * @returns {object} 文档类型、UUID 与来源编辑器版本。
	 */
	readDocumentHead(line) {
		const delimiter = line.indexOf('||');
		if (delimiter < 0) throw new Error('无法识别的库文档记录');
		const record = JSON.parse(line.slice(0, delimiter));
		if (record.type !== 'DOCHEAD') return undefined;
		const head = JSON.parse(line.slice(delimiter + 2).replace(/\|\s*$/, ''));
		if (!head.docType || !head.uuid) throw new Error('库文档缺少标识');
		return head;
	}
	/**
	 * 保留同一文档连续的两段 DOCHEAD 及其原始记录，不改写字段、分隔符或版本号。
	 * @param {string} source - SDK 单器件文件中的完整 elibu 文本。
	 */
	mergeDocuments(source) {
		let current,
			content = '';
		for (const rawLine of source.match(/[^\r\n]*(?:\r\n|\n|$)/g) || []) {
			if (!rawLine) continue;
			const line = rawLine.replace(/[\r\n]+$/, '');
			const head = line.trim() ? this.readDocumentHead(line) : undefined;
			if (head && (!current || current.docType !== head.docType || current.uuid !== head.uuid)) {
				if (current) this.storeDocument(current, content);
				current = head;
				content = '';
			}
			if (!current && line.trim()) throw new Error('库文档缺少文档头');
			if (current) content += rawLine;
		}
		if (current) this.storeDocument(current, content);
	}
	/**
	 * 生成共享文档的比较文本，只排除导出时生成的文档头字段、换行和记录末尾分隔符差异。
	 * 原始文档不作修改；图元、属性、来源编辑器版本等内容仍参与比较。
	 * @param {string} source - 单个符号或封装的原始文档。
	 * @returns {string} 用于判断共享文档内容是否相同的文本。
	 */
	getDocumentComparison(source) {
		const records = [];
		for (const line of source.split(/\r?\n/)) {
			if (!line.trim()) continue;
			const delimiter = line.indexOf('||');
			const record = JSON.parse(line.slice(0, delimiter));
			const body = JSON.parse(line.slice(delimiter + 2).replace(/\|\s*$/, ''));
			if (record.type === 'DOCHEAD') {
				delete body.client;
				delete body.updateTime;
				delete body.version;
			}
			records.push(JSON.stringify([record, body]));
		}
		return records.join('\n');
	}
	/**
	 * 按类型与 UUID 去重完整文档；同一文档内容不一致时停止，避免静默丢掉符号或封装数据。
	 * @param {object} head - 库文档头。
	 * @param {string} source - 保留原始换行与记录分隔符的文档内容。
	 */
	storeDocument(head, source) {
		const key = head.docType + ':' + head.uuid;
		const prior = this.documents.get(key);
		if (prior && this.getDocumentComparison(prior.source) !== this.getDocumentComparison(source))
			throw new Error('共享库文档内容存在冲突：' + head.uuid);
		if (!prior) this.documents.set(key, { docType: head.docType, source });
	}
	/**
	 * 检查索引中的符号与封装都有文档内容，防止输出只有器件名称的空库。
	 */
	validateDocumentReferences() {
		for (const [section, type] of [
			['symbols', 'SYMBOL'],
			['footprints', 'FOOTPRINT'],
		]) {
			for (const id of Object.keys(this.metadata[section] || {})) {
				if (!this.documents.has(type + ':' + id)) throw new Error('库索引对应的文档缺失：' + type + ' ' + id);
			}
		}
	}
	/**
	 * V3 先写全部符号再写全部封装；拼接下一文档前补齐上一文档末条记录的 | 分隔符。
	 * 单文件末尾允许省略分隔符，合并后不再处于文件末尾的记录必须补齐，原始文档字段保持不变。
	 * @returns {string} 可写入 elibu 的库文档文本。
	 */
	serializeDocuments() {
		const groups = this.editorMajorVersion === 3 ? ['SYMBOL', 'FOOTPRINT', 'OTHER'] : ['ALL'];
		const parts = [];
		for (const group of groups) {
			for (const document of this.documents.values()) {
				const type = ['SYMBOL', 'FOOTPRINT'].includes(document.docType) ? document.docType : 'OTHER';
				if (group !== 'ALL' && group !== type) continue;
				parts.push(document.source);
			}
		}
		return this.joinSources(parts);
	}
	/** 保留每份库文档的原始内容，只补齐相邻来源的记录边界。 */
	joinSources(parts) {
		return parts
			.map((source, index) => {
				if (index === parts.length - 1) return source;
				const lineEnd = source.match(/(?:\r?\n)+$/)?.[0] || '';
				const content = source.slice(0, source.length - lineEnd.length);
				return content + (content.endsWith('|') ? '' : '|') + (lineEnd || '\n');
			})
			.join('');
	}
	/**
	 * 读取附加二进制资源，同名且内容不同的资源不允许覆盖。
	 * @param {string} name - 压缩包内资源路径。
	 * @param {object} entry - 可异步读取的 JSZip 条目。
	 */
	async mergeResource(name, entry) {
		const bytes = await entry.async('uint8array');
		const prior = this.resources.get(name);
		if (
			prior &&
			(prior.length !== bytes.length ||
				prior.some(
					/**
					 * 比较同名资源对应下标的字节。
					 * @param {number} value - 已有资源的字节值。
					 * @param {number} index - 字节下标。
					 * @returns {boolean} 字节是否不同。
					 */
					(value, index) => value !== bytes[index],
				))
		)
			throw new Error('同名资源内容冲突：' + name);
		if (!prior) this.resources.set(name, bytes);
	}
	/**
	 * 校验并合并一个器件包中的索引、文档和附加资源。
	 * @param {object} zip - 解压后的 JSZip 实例。
	 * @param {object} item - 当前请求的库条目。
	 */
	async append(zip, item) {
		const manifest = zip.file(this.manifestName);
		if (!manifest) throw new Error('缺少库索引 ' + this.manifestName);
		this.mergeMetadata(JSON.parse(await manifest.async('string')), item);
		const sources = [];
		for (const [name, entry] of Object.entries(zip.files)) {
			if (entry.dir || name === this.manifestName) continue;
			if (name.endsWith('.elibu')) {
				sources.push(await entry.async('string'));
			} else await this.mergeResource(name, entry);
		}
		if (!sources.length) throw new Error('缺少 .elibu 库文档');
		if (this.section === 'footprints') {
			// EDA 原生封装库依次拼接每个封装的完整源文档。FONT 等子文档的标识可在不同封装内重复。
			const source = this.joinSources(sources);
			const valid = source.split(/\r?\n/).some((line) => {
				if (!line.includes('"DOCHEAD"')) return false;
				const head = this.readDocumentHead(line);
				return head?.docType === 'FOOTPRINT' && head.uuid === item.uuid;
			});
			if (!valid) throw new Error('库索引对应的封装文档缺失：' + item.uuid);
			this.storeDocument({ docType: 'FOOTPRINT', uuid: item.uuid }, source);
		} else {
			for (const source of sources) this.mergeDocuments(source);
		}
	}
	/**
	 * 将合并后的文档、索引与资源压缩为一个 elibz2 文件。
	 * @param {number} count - 已合并的唯一器件数量。
	 * @returns {Promise<object>} 输出文件和唯一器件数。
	 */
	async pack(count) {
		const name = 'ProLib_' + count + 'pcs_merged';
		this.validateDocumentReferences();
		this.output.file(name + '.elibu', this.serializeDocuments());
		this.output.file(this.manifestName, JSON.stringify(this.metadata, null, 2));
		for (const [path, bytes] of this.resources) this.output.file(path, bytes);
		const bytes = await this.output.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
		return { file: new File([bytes], name + '.elibz2', { type: 'application/zip' }), count };
	}
}
